import { useEffect, useRef, useState } from "react";
import { meetingApi } from "../services/meetingApi";
import type { MeetingAnswer } from "../../shared/meeting";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";

function isBusy409(error: unknown): boolean {
  return error instanceof Error && (/\b409\b/.test(error.message) || /busy/i.test(error.message));
}

function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export default function MeetingQuestions({ sessionId }: { sessionId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<MeetingAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [waitingForNote, setWaitingForNote] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    generation.current++;
    controller.current?.abort();
    setQuestion(""); setAnswer(null); setError(""); setBusy(false); setWaitingForNote(false);
    return () => { generation.current++; controller.current?.abort(); };
  }, [sessionId]);
  const ask = async () => {
    const current = generation.current;
    const activeController = new AbortController();
    controller.current = activeController;
    setBusy(true); setWaitingForNote(false); setError(""); setAnswer(null);
    const startedAt = Date.now();
    let delayMs = 1000;
    try {
      for (;;) {
        try {
          const result = await meetingApi.ask(sessionId, question, activeController.signal);
          if (current === generation.current) setAnswer(result);
          break;
        } catch (e) {
          if (activeController.signal.aborted || current !== generation.current) return;
          if (isBusy409(e) && Date.now() - startedAt + delayMs <= 15000) {
            setWaitingForNote(true);
            try { await waitWithAbort(delayMs, activeController.signal); }
            catch { return; }
            delayMs = Math.min(delayMs + 500, 2500);
            continue;
          }
          throw e;
        }
      }
    } catch (e) { if (current === generation.current) setError((e as Error).message); }
    finally { if (current === generation.current) { setBusy(false); setWaitingForNote(false); } }
  };
  return <Card className="p-4 space-y-3"><h3 className="font-semibold">Hỏi đáp transcript · local</h3>
    <p className="text-xs">Chỉ dùng final của phiên này, không dùng note hay interim. Tập nguồn tìm kiếm có giới hạn; STT và câu trả lời có thể sai. Kiểm tra nguồn, nhất là tên, số và thời hạn. Có thể hỏi đáp trong lúc đang ghi âm.</p>
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); if (!busy && question.trim()) void ask(); }}>
      <label className="block text-sm" htmlFor="meeting-question">Câu hỏi về phiên họp</label>
      <textarea id="meeting-question" className="w-full rounded border p-2 bg-transparent" value={question} maxLength={1000} onChange={e => setQuestion(e.target.value)} disabled={busy} />
      <Button size="sm" type="submit" disabled={busy || !question.trim()}>{busy ? "Đang tìm câu trả lời…" : "Hỏi transcript"}</Button>
    </form>
    {busy && <p role="status" className="text-xs">{waitingForNote ? "Đang chờ tác vụ tóm tắt hoàn tất..." : "Đang xử lý local, có thể mất tới 120 giây. Không có cloud fallback."}</p>}
    {error && <p role="alert">{error} · Có thể local LLM đang bận hoặc output không hợp lệ; thử lại sau.</p>}
    {answer && <section className="space-y-2" aria-label="Câu trả lời"><p className="text-xs">Watermark final seq {answer.watermark_seq} · Chỉ tập nguồn truy xuất · Không lưu lịch sử hỏi đáp</p>
      {answer.insufficient_evidence && <p className="text-sm font-semibold">Chưa đủ bằng chứng</p>}
      <p className="text-sm whitespace-pre-wrap">{answer.answer}</p>
      {answer.sources.map(s => <details key={s.id}><summary className="cursor-pointer text-xs">Nguồn [{s.start_ms}–{s.end_ms} ms]</summary><p className="text-sm whitespace-pre-wrap">{s.text_raw}</p></details>)}
    </section>}
  </Card>;
}
