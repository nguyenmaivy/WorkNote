import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Download, Globe, Loader2, Mic, RefreshCw, Square, Trash2, MessageSquare, Upload, X, Settings, FileText, Brain, Clock3 } from "lucide-react";
import { Button } from "./ui/Button";
import MeetingSmartNote from "./MeetingSmartNote";
import MeetingQuestions from "./MeetingQuestions";
import MindMapViewer from "./MindMapViewer";
import type { MindMapNode } from "../types";
import { meetingApi, type MeetingDevice, type MeetingEvent, type MeetingLanguage, type MeetingSession, type MeetingSource } from "../services/meetingApi";

const LANGUAGE_OPTIONS: { value: MeetingLanguage; label: string }[] = [
  { value: "auto", label: "Tự động (Đa ngôn ngữ)" },
  { value: "vi", label: "Tiếng Việt (vi)" },
  { value: "en", label: "Tiếng Anh (en)" },
  { value: "ja", label: "Tiếng Nhật (ja)" },
  { value: "zh", label: "Tiếng Trung (zh)" },
  { value: "ko", label: "Tiếng Hàn (ko)" },
  { value: "fr", label: "Tiếng Pháp (fr)" },
  { value: "de", label: "Tiếng Đức (de)" },
  { value: "es", label: "Tiếng Tây Ban Nha (es)" },
];

export default function MeetingWorkspace() {
  const [sessions, setSessions] = useState<MeetingSession[]>([]);
  const [active, setActive] = useState<MeetingSession | null>(null);
  const [events, setEvents] = useState<MeetingEvent[]>([]);
  const [source, setSource] = useState<MeetingSource>("mic");
  const [webUrl, setWebUrl] = useState("");
  const [webMode, setWebMode] = useState<"auto" | "asr" | "captions">("auto");
  const [webEngine, setWebEngine] = useState<"sherpa" | "whisper" | "funasr">("whisper");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [fileEngine, setFileEngine] = useState<"sherpa" | "whisper" | "funasr">("whisper");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mindMapData, setMindMapData] = useState<MindMapNode | null>(null);
  const [mindMapLoading, setMindMapLoading] = useState(false);
  const [devices, setDevices] = useState<MeetingDevice[]>([]);
  const [device, setDevice] = useState("");
  const [finalEngine, setFinalEngine] = useState<"sherpa" | "whisper" | "funasr">("sherpa");
  const [language, setLanguage] = useState<MeetingLanguage>("auto");
  const [vocabulary, setVocabulary] = useState("");
  const [consent, setConsent] = useState(false);
  const [meter, setMeter] = useState(0);
  const [caption, setCaption] = useState<{ start_ms: number; end_ms: number; text_raw: string } | null>(null);
  const finalizedEnd = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const ws = useRef<WebSocket | null>(null);
  const requestId = useRef(0);
  const generation = useRef(0);
  const activeId = useRef<string | null>(null);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [copilotTab, setCopilotTab] = useState<"note" | "mindmap" | "qa">("note");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  useEffect(() => {
    if (!active || active.status !== "recording") { setElapsedSeconds(0); return; }
    setElapsedSeconds(0);
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [active?.id, active?.status]);
  const elapsed = `${String(Math.floor(elapsedSeconds / 3600)).padStart(2, "0")}:${String(Math.floor(elapsedSeconds / 60) % 60).padStart(2, "0")}:${String(elapsedSeconds % 60).padStart(2, "0")}`;
  const formatTime = (milliseconds: number) => `${String(Math.floor(milliseconds / 60000)).padStart(2, "0")}:${String(Math.floor(milliseconds / 1000) % 60).padStart(2, "0")}`;

  const loadSessions = useCallback(async () => {
    const id = ++requestId.current;
    try { const result = await meetingApi.sessions(); if (id === requestId.current) setSessions(result); }
    catch (e) { if (id === requestId.current) setError((e as Error).message); }
  }, []);
  useEffect(() => { void loadSessions(); return () => { requestId.current++; generation.current++; activeId.current = null; ws.current?.close(); }; }, [loadSessions]);
  useEffect(() => {
    let alive = true;
    setDevices([]); setDevice("");
    if (source === "web" || source === "file") return;
    meetingApi.devices(source).then((items) => { if (alive) setDevices(items); }).catch((e) => { if (alive) setError((e as Error).message); });
    return () => { alive = false; };
  }, [source]);

  const merge = useCallback((incoming: MeetingEvent[]) => {
    const sorted = incoming.filter((event) => Number.isFinite(event.seq)).sort((a, b) => a.seq - b.seq);
    seq.current = Math.max(seq.current, ...sorted.map((event) => event.seq), 0);
    setEvents((previous) => {
      const bySeq = new Map(previous.map((event) => [event.seq, event]));
      for (const event of sorted) bySeq.set(event.seq, event);
      return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
    });
  }, []);
  const hydrate = useCallback(async (session: MeetingSession) => {
    const currentGeneration = ++generation.current;
    setCaption(null); finalizedEnd.current = 0; setMindMapData(null);
    activeId.current = session.id; setActive(session); setEvents([]); seq.current = 0; setError(""); ws.current?.close(); ws.current = null;
    try {
      let after = 0;
      const history: MeetingEvent[] = [];
      for (; ;) {
        const page = await meetingApi.events(session.id, after);
        if (generation.current !== currentGeneration) return;
        history.push(...page.events);
        if (!page.events.length || page.next_seq <= after) break;
        after = page.next_seq;
        if (page.events.length < 100) break;
      }
      const fresh = await meetingApi.session(session.id);
      if (generation.current !== currentGeneration) return;
      finalizedEnd.current = Math.max(0, ...history.filter(e => e.type === "transcript.final").map(e => ((e as any).payload || e).segment?.end_ms || 0));
      setActive(fresh); setEvents(history); seq.current = Math.max(0, ...history.map((event) => event.seq));
      if (["stopped", "complete", "failed", "error"].includes(fresh.status)) return;
      const socket = await meetingApi.socket();
      if (generation.current !== currentGeneration) { socket.close(); return; }
      ws.current = socket;
      socket.onmessage = (message) => {
        try {
          const frame = JSON.parse(message.data);
          if (generation.current !== currentGeneration) return;
          if (frame.type === "meter" || (frame.type === "event" && frame.event?.type === "meter")) setMeter(Math.max(0, Math.min(1, frame.level ?? frame.event.level ?? 0)));
          else if (frame.type === "transcript.partial" && frame.segment?.start_ms >= finalizedEnd.current) setCaption(frame.segment);
          else if (frame.type === "event" && frame.event) {
            const event = frame.event;
            merge([event]);
            if (event.type === "transcript.final") {
              const segment = (event.payload || event).segment;
              finalizedEnd.current = Math.max(finalizedEnd.current, segment.end_ms || 0);
              setCaption(current => current && current.start_ms >= segment.end_ms ? current : null);
            }
            if (event.type === "gap" || event.type === "error" || event.type === "status" && (event.payload || event).status === "stopped") setCaption(null);
            if (event.type === "status" || event.type === "error") {
              const status = event.type === "error" ? "error" : (event.payload || event).status;
              setActive((current) => current?.id === session.id ? { ...current, status } : current);
              setSessions((items) => items.map((item) => item.id === session.id ? { ...item, status } : item));
            }
          }
        } catch { setError("Invalid meeting stream message"); }
      };
      socket.send(JSON.stringify({ type: "subscribe", session_id: session.id, after_seq: seq.current }));
      socket.onclose = () => { if (generation.current === currentGeneration && activeId.current === session.id) setError("Meeting connection closed. Reconnect to load any missed transcript events."); };
    } catch (e) { if (activeId.current === session.id) setError((e as Error).message); }
  }, [merge]);
  const start = async () => {
    setBusy(true); setError("");
    try {
      const session = await meetingApi.start({
        source,
        ...(device ? { device } : {}),
        final_engine: finalEngine,
        ...(finalEngine !== "sherpa" && language !== "auto" ? { language } : {}),
        ...(finalEngine === "whisper" ? { vocabulary } : {}),
        consent: true,
      });
      setSessions((items) => [session, ...items.filter((item) => item.id !== session.id)]);
      await hydrate(session);
    }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const stop = async () => {
    if (!active) return; setBusy(true);
    try { const stopped = await meetingApi.stop(active.id); ws.current?.close(); await hydrate(stopped); setActive(stopped); setSessions((items) => items.map((s) => s.id === stopped.id ? stopped : s)); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const exportMarkdown = async () => {
    if (!active) return;
    try {
      const blob = await meetingApi.exportUrl(active.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeTitle = (active.title || "meeting").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim() || "meeting";
      a.href = url;
      a.download = `${safeTitle}.md`;
      a.click();
      URL.revokeObjectURL(url);
    }
    catch (e) { setError((e as Error).message); }
  };
  const remove = async () => {
    if (!active || !window.confirm("Delete this stopped meeting and its transcript? This cannot be undone.")) return;
    try { await meetingApi.remove(active.id); ws.current?.close(); setActive(null); setEvents([]); await loadSessions(); }
    catch (e) { setError((e as Error).message); }
  };
  const importWeb = async () => {
    if (!webUrl.trim()) return;
    setBusy(true); setError("");
    try {
      const session = await meetingApi.importWeb({
        url: webUrl.trim(),
        ...(webMode !== "auto" ? { mode: webMode } : {}),
        ...(webMode !== "captions" && webEngine !== "whisper" ? { final_engine: webEngine } : {}),
        ...(webMode !== "captions" && webEngine !== "sherpa" && language !== "auto" ? { language } : {}),
        ...(webMode !== "captions" && webEngine === "whisper" && vocabulary.trim() ? { vocabulary } : {}),
      });
      setSessions((items) => [session, ...items.filter((item) => item.id !== session.id)]);
      setWebUrl("");
      await hydrate(session);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const importAudio = async () => {
    if (!audioFile || !consent) return;
    setBusy(true); setError("");
    try {
      const session = await meetingApi.importAudio({
        file: audioFile,
        final_engine: fileEngine,
        ...(fileEngine !== "sherpa" && language !== "auto" ? { language } : {}),
        ...(fileEngine === "whisper" && vocabulary.trim() ? { vocabulary } : {}),
        consent: true,
      });
      setSessions((items) => [session, ...items.filter((item) => item.id !== session.id)]);
      setAudioFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await hydrate(session);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const createMindMap = async () => {
    if (!active) return;
    if (mindMapData) { setCopilotTab("mindmap"); setIsCopilotOpen(true); return; }
    const finals = events
      .filter((e) => e.type === "transcript.final")
      .map((e) => ((e as any).payload || e).segment?.text_raw || "")
      .filter(Boolean);
    if (!finals.length) { setError("Chưa có nội dung phiên âm để tạo sơ đồ tư duy."); return; }
    setMindMapLoading(true); setError("");
    try {
      const res = await fetch("/api/mindmaps/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "library",
          title: active.title || "Sơ đồ tư duy cuộc họp",
          documents: [{ id: active.id, title: active.title || "Cuộc họp", content: finals.join("\n") }],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo sơ đồ tư duy");
      setMindMapData(data.mindmap);
      setCopilotTab("mindmap");
      setIsCopilotOpen(true);
    } catch (e) { setError((e as Error).message); }
    finally { setMindMapLoading(false); }
  };
  const running = active && !["stopped", "complete", "failed", "error"].includes(active.status);
  const hasFinals = events.some((e) => e.type === "transcript.final" && Boolean(((e as any).payload || e).segment?.text_raw?.trim()));

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-slate-50 font-sans text-slate-900">
      {/* Meeting history */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex xl:w-64">
        <div className="flex items-center gap-2 border-b border-slate-200 p-4">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white">
            <Mic size={18} />
          </div>
          <h3 className="font-bold tracking-tight text-slate-800">Lịch sử cuộc họp</h3>
        </div>
        <div role="region" aria-label="Danh sách sessions" tabIndex={0} className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2 focus-visible:outline-none">
          {sessions.map((session) => (
            <button key={session.id} onClick={() => void hydrate(session)} className={`group relative block w-full rounded-xl p-3 text-left transition-all duration-200 ${active?.id === session.id ? "bg-white shadow-sm ring-1 ring-slate-200 text-indigo-600" : "hover:bg-slate-100 text-slate-600"}`}>
              {active?.id === session.id && <div className="absolute left-0 top-3 bottom-3 w-1 bg-indigo-600 rounded-r-full" />}
              <span className="block truncate font-medium">{session.title || session.id}</span>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider opacity-60">{({ mic: "Micrô", system: "Âm thanh hệ thống", web: "Web", file: "Tệp ghi âm" } as const)[session.source]}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${session.status === "recording" ? "bg-red-100 text-red-600" : "bg-slate-100 text-slate-500"}`}>{session.status}</span>
              </div>
            </button>
          ))}
          {!sessions.length && <p className="p-4 text-center text-sm text-slate-400">Chưa có cuộc họp nào.</p>}
        </div>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1">
      {/* Main Area - Center */}
      <section className={`relative flex min-w-0 flex-col overflow-hidden bg-gradient-to-b from-white to-slate-50 transition-[flex] duration-300 ${isCopilotOpen ? "sm:flex-[65_0_0%]" : "flex-1"}`}>
        {/* Control Header */}
        <div className="z-10 space-y-4 border-b border-slate-200 bg-white/90 p-4 backdrop-blur-md sm:p-5">
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Cuộc họp của bạn</h2>
              <p className="text-sm text-slate-500">Âm thanh được xử lý trên thiết bị của bạn.</p>
            </div>
            <div className="flex items-center gap-3">
            {running && <div className="flex items-center gap-2 rounded-full bg-red-50 px-2 py-1.5 text-xs font-semibold text-red-700 sm:px-3 sm:py-2 sm:text-sm"><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />Đang ghi <Clock3 size={15} />{elapsed}</div>}
            <Button
              onClick={() => setIsCopilotOpen(!isCopilotOpen)}
              variant={isCopilotOpen ? "secondary" : "primary"}
              className="transition-all duration-300 whitespace-nowrap"
              icon={<MessageSquare size={18} />}
            >
              {isCopilotOpen ? "Ẩn trợ lý" : "Trợ lý AI"}
            </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:gap-4 sm:p-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="meeting-source" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Nguồn âm thanh</label>
              <select id="meeting-source" value={source} disabled={!!running} onChange={(e) => setSource(e.target.value as MeetingSource)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-indigo-500 transition-all outline-none">
                <option value="mic">Micrô</option>
                <option value="system">Âm thanh hệ thống</option>
                <option value="web">Liên kết Web / YouTube</option>
                <option value="file">Tệp ghi âm</option>
              </select>
            </div>

            {source === "web" ? (
              <div className="flex min-w-0 flex-1 flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1.5 flex-1 min-w-[200px]">
                  <label className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Đường dẫn YouTube</label>
                  <input type="url" value={webUrl} disabled={busy || !!running} onChange={(e) => setWebUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." className="block rounded-lg border-slate-200 bg-white p-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="meeting-web-mode" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Chế độ</label>
                  <select id="meeting-web-mode" aria-label="Chế độ YouTube" value={webMode} disabled={busy || !!running} onChange={(e) => setWebMode(e.target.value as typeof webMode)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option value="auto">Tự động (Phụ đề / ASR)</option>
                    <option value="asr">Nhận dạng giọng nói (ASR)</option>
                    <option value="captions">Chỉ phụ đề YouTube</option>
                  </select>
                </div>
                {webMode !== "captions" && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="meeting-web-engine" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Nhận dạng</label>
                    <select id="meeting-web-engine" aria-label="Nhận dạng YouTube" value={webEngine} disabled={busy || !!running} onChange={(e) => setWebEngine(e.target.value as typeof webEngine)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none">
                      <option value="whisper">Whisper (Đa ngôn ngữ)</option>
                      <option value="sherpa">Sherpa (Vi)</option>
                      <option value="funasr">FunASR (Đa ngôn ngữ)</option>
                    </select>
                  </div>
                )}
                {webMode !== "captions" && webEngine !== "sherpa" && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="meeting-web-language" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Ngôn ngữ</label>
                    <select id="meeting-web-language" aria-label="Ngôn ngữ" value={language} disabled={busy || !!running} onChange={(e) => setLanguage(e.target.value as MeetingLanguage)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none">
                      {LANGUAGE_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                    </select>
                  </div>
                )}
                {running ? (
                  <Button onClick={stop} disabled={busy} icon={<Square size={16} />} className="bg-red-600 px-6 text-white shadow-lg shadow-red-100 hover:bg-red-700">Dừng ghi</Button>
                ) : (
                  <Button onClick={importWeb} disabled={!webUrl.trim() || busy} icon={<Download size={16} />} className="bg-indigo-600 px-4 text-white hover:bg-indigo-700">
                    {busy ? "Đang nhập..." : "Nhập transcript"}
                  </Button>
                )}
              </div>
            ) : source === "file" ? (
              <div className="flex min-w-0 flex-1 flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1.5 flex-1 min-w-[200px]">
                  <label htmlFor="meeting-audio-file" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Tệp âm thanh / video</label>
                  <input
                    id="meeting-audio-file"
                    ref={fileInputRef}
                    type="file"
                    accept=".wav,.mp3,.m4a,.webm,.mp4,.ogg,audio/*,video/*"
                    disabled={busy || !!running}
                    onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                    className="block w-full rounded-lg border border-slate-200 bg-white p-1.5 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-indigo-600 hover:file:bg-indigo-100"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="meeting-file-engine" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Nhận dạng</label>
                  <select id="meeting-file-engine" aria-label="Nhận dạng tệp ghi âm" value={fileEngine} disabled={busy || !!running} onChange={(e) => setFileEngine(e.target.value as typeof fileEngine)} className="block rounded-lg border-slate-200 bg-white p-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option value="whisper">Whisper (Đa ngôn ngữ)</option>
                    <option value="sherpa">Sherpa (Vi)</option>
                    <option value="funasr">FunASR (Đa ngôn ngữ)</option>
                  </select>
                </div>
                {fileEngine !== "sherpa" && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="meeting-file-language" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Ngôn ngữ</label>
                    <select id="meeting-file-language" aria-label="Ngôn ngữ" value={language} disabled={busy || !!running} onChange={(e) => setLanguage(e.target.value as MeetingLanguage)} className="block rounded-lg border-slate-200 bg-white p-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none">
                      {LANGUAGE_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                    </select>
                  </div>
                )}
                {fileEngine === "whisper" && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="meeting-file-vocab" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Từ khóa</label>
                    <input id="meeting-file-vocab" aria-label="Tên riêng và từ khóa" value={vocabulary} maxLength={1000} disabled={busy || !!running} onChange={(e) => setVocabulary(e.target.value)} placeholder="Tên riêng, từ khóa..." className="block w-40 rounded-lg border-slate-200 bg-white p-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </div>
                )}
                {!running && (
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 group">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <span className="group-hover:text-slate-900 transition-colors">Tôi đồng ý ghi âm</span>
                  </label>
                )}
                {running ? (
                  <Button onClick={stop} disabled={busy} icon={<Square size={16} />} className="bg-red-600 px-6 text-white shadow-lg shadow-red-100 hover:bg-red-700">Dừng ghi</Button>
                ) : (
                  <Button onClick={importAudio} disabled={!audioFile || !consent || busy} icon={<Upload size={16} />} className="bg-indigo-600 px-4 text-white hover:bg-indigo-700">
                    {busy ? "Đang xử lý..." : "Tải file ghi âm"}
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="meeting-device" className="ml-1 text-xs font-bold uppercase tracking-wider text-slate-500">Thiết bị</label>
                  <select id="meeting-device" value={device} disabled={!!running || !devices.length} onChange={(e) => setDevice(e.target.value)} className="block rounded-lg border-slate-200 bg-white p-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option value="">Thiết bị mặc định</option>
                    {devices.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </div>
                {!running && (
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 group">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <span className="group-hover:text-slate-900 transition-colors">Tôi đồng ý ghi âm</span>
                  </label>
                )}
                {running ? (
                  <Button onClick={stop} disabled={busy} icon={<Square size={16} />} className="bg-red-600 px-6 text-white shadow-lg shadow-red-100 hover:bg-red-700">Dừng ghi</Button>
                ) : (
                  <Button onClick={start} disabled={!consent || busy} icon={<Mic size={16} />} className="bg-indigo-600 px-6 text-white shadow-lg shadow-indigo-100 hover:bg-indigo-700">Bắt đầu ghi</Button>
                )}
              </>
            )}
          </div>
          {source !== "web" && source !== "file" && (
            <div className="flex flex-wrap items-center gap-3 px-1">
              <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
                <Settings size={14} className="text-slate-400" />
                <label htmlFor="meeting-engine" className="text-xs font-medium text-slate-500">Nhận dạng:</label>
                <select id="meeting-engine" value={finalEngine} disabled={!!running} onChange={e => setFinalEngine(e.target.value as typeof finalEngine)} className="cursor-pointer border-none bg-transparent p-0 text-xs font-bold text-indigo-600 focus:ring-0">
                  <option value="sherpa">Sherpa (Vi)</option>
                  <option value="whisper">Whisper (Đa ngôn ngữ)</option>
                  <option value="funasr">FunASR (Đa ngôn ngữ)</option>
                </select>
              </div>
              {finalEngine !== "sherpa" && (
                <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
                  <Globe size={14} className="text-slate-400" />
                  <label htmlFor="meeting-language" className="text-xs font-medium text-slate-500">Ngôn ngữ:</label>
                  <select id="meeting-language" aria-label="Ngôn ngữ" value={language} disabled={!!running} onChange={(e) => setLanguage(e.target.value as MeetingLanguage)} className="cursor-pointer border-none bg-transparent p-0 text-xs font-bold text-indigo-600 focus:ring-0">
                    {LANGUAGE_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </div>
              )}
              {finalEngine === "whisper" && (
                <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
                  <FileText size={14} className="text-slate-400" />
                  <input aria-label="Tên riêng và từ khóa" value={vocabulary} maxLength={1000} disabled={!!running} onChange={e => setVocabulary(e.target.value)} placeholder="Tên riêng, từ khóa..." className="text-xs bg-transparent border-none p-0 focus:ring-0 w-32 outline-none" />
                </div>
              )}
              {running && (
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500 bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-green-500" />
                  Âm lượng <meter aria-label="Mức âm thanh" min={0} max={1} value={meter} className="h-2 w-12" />
                </div>
              )}
            </div>
          )}
          {source === "system" && (
            <p className="px-1 text-xs text-slate-500">
              Mẹo Google Meet: Chọn thiết bị đầu ra <span className="font-semibold text-slate-700">[Loopback]</span> đang phát âm thanh cuộc họp để ghi tiếng người tham gia khác; nên dùng Whisper hoặc FunASR cho họp tiếng Anh hoặc song ngữ.
            </p>
          )}
        </div>

        {/* Live Captions Overlay */}
        {running && (
          <section aria-label="Live captions" className="absolute bottom-12 left-1/2 -translate-x-1/2 z-20 w-full max-w-4xl px-6 pointer-events-none">
            <div className="rounded-2xl bg-slate-900/90 p-6 text-center text-white shadow-2xl backdrop-blur-md border border-white/10 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <p className="mb-2 text-[10px] uppercase tracking-widest font-bold text-indigo-300 opacity-80">Live Transcription</p>
              <p role="status" aria-live="polite" className="min-h-8 text-2xl leading-relaxed font-medium text-slate-100">{caption?.text_raw || "Listening..."}</p>
            </div>
          </section>
        )}

        {/* Transcript Main Area */}
        <div className="relative flex min-h-0 flex-1 flex-col space-y-4 overflow-hidden p-3 sm:p-5 lg:p-6">
          {error && <p role="alert" className="mb-3 flex gap-2 text-sm text-red-600 bg-red-50 p-3 rounded-lg border border-red-100"><AlertCircle size={16} />{error}</p>}

          <div className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-4 leading-relaxed shadow-sm sm:rounded-3xl sm:p-6">
            <div className="mb-6 flex justify-between items-center border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center text-slate-500">
                  <FileText size={20} />
                </div>
                <h3 className="text-lg font-bold text-slate-800">{active?.title || "Bản ghi cuộc họp"}</h3>
              </div>
              {active && (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void hydrate(active)} icon={<RefreshCw size={14} />} className="rounded-lg">Kết nối lại</Button>
                  {!running && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => void createMindMap()} disabled={mindMapLoading || (!mindMapData && !hasFinals)} icon={mindMapLoading ? <Loader2 size={14} className="animate-spin" /> : <Brain size={14} />} className="rounded-lg">
                        {mindMapData ? "Xem sơ đồ" : "Sơ đồ tư duy"}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void exportMarkdown()} icon={<Download size={14} />} className="rounded-lg">Xuất bản</Button>
                      <Button size="sm" variant="destructive" onClick={() => void remove()} icon={<Trash2 size={14} />} className="rounded-lg">Xóa</Button>
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-4">
              {events.map((event) => {
                const payload = (event as any).payload || event;
                if (event.type === "transcript.final") return (
                  <article key={event.seq} className="group relative flex gap-3 rounded-xl border border-slate-100 px-3 py-3 transition-colors hover:border-indigo-200 hover:bg-indigo-50/30 sm:gap-4">
                    <time className="shrink-0 pt-0.5 font-mono text-xs font-medium text-indigo-500">{formatTime(payload.segment?.start_ms || 0)}</time>
                    <p className="min-w-0 text-sm leading-6 text-slate-700">{payload.segment?.text_raw || payload.text_raw}</p>
                  </article>
                );
                if (event.type === "gap") return <p key={event.seq} className="rounded-lg bg-amber-50 py-2 text-center text-xs italic text-amber-700">Khoảng trống âm thanh: {payload.reason || "không có dữ liệu"}</p>;
                if (event.type === "error") return <p key={event.seq} role="alert" className="rounded-lg border border-red-100 bg-red-50 p-2 py-2 text-sm text-red-600">{payload.message}</p>;
                if (event.type === "status") return <p key={event.seq} className="py-1 text-center text-xs italic text-slate-400">Trạng thái: {payload.status}</p>;
                return null;
              })}
              {!events.length && (
                <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
                  <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center text-slate-300 mb-2">
                    <Mic size={32} />
                  </div>
                  <p className="max-w-xs text-sm text-slate-400">Chọn cuộc họp hoặc bắt đầu ghi để xem nội dung tại đây.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* AI Copilot Panel - Right */}
      <aside className={`${isCopilotOpen ? "fixed inset-0 z-40 flex w-full sm:relative sm:inset-auto sm:z-auto sm:w-[35%]" : "hidden"} min-h-0 shrink-0 flex-col border-l border-slate-200 bg-white shadow-xl sm:shadow-none sm:relative sm:inset-auto sm:z-auto`}>
        {isCopilotOpen && (
          <div className="flex h-full min-h-0 flex-col overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-white/50">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 bg-indigo-600 rounded-lg flex items-center justify-center text-white shadow-indigo-200 shadow-md">
                  <MessageSquare size={14} />
                </div>
                <h3 className="font-bold tracking-tight text-slate-800">Trợ lý cuộc họp</h3>
              </div>
              <Button size="sm" variant="ghost" aria-label="Đóng trợ lý" onClick={() => setIsCopilotOpen(false)} icon={<X size={14} />} className="rounded-full" />
            </div>

            <div role="tablist" aria-label="Công cụ trợ lý cuộc họp" className="flex gap-1 border-b border-slate-200 bg-slate-50 p-2">
              {(["note", "mindmap", "qa"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={copilotTab === tab}
                  onClick={() => setCopilotTab(tab)}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all duration-200 ${copilotTab === tab ? "bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"}`}
                >
                  {tab === "note" ? "Tóm tắt" : tab === "mindmap" ? "Sơ đồ tư duy" : "Hỏi đáp"}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-5">
              {active && (
                <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                  {copilotTab === "note" && <MeetingSmartNote sessionId={active.id} events={events} />}
                  {copilotTab === "mindmap" && (
                    <div className="h-[min(65vh,640px)] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                      {mindMapData ? (
                        <MindMapViewer compact initialData={mindMapData} onUpdate={setMindMapData} />
                      ) : (
                        <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                          <Brain size={40} className="text-slate-300" />
                          <p className="text-sm text-slate-500">
                            {running
                              ? "Kết thúc cuộc họp để tạo sơ đồ tư duy từ nội dung đã ghi."
                              : hasFinals
                                ? "Tạo sơ đồ tư duy trực quan từ các đoạn transcript của cuộc họp này."
                                : "Chưa có nội dung phiên âm để tạo sơ đồ tư duy."}
                          </p>
                          {!running && hasFinals && (
                            <Button
                              size="sm"
                              onClick={() => void createMindMap()}
                              disabled={mindMapLoading}
                              icon={mindMapLoading ? <Loader2 size={14} className="animate-spin" /> : <Brain size={14} />}
                              className="bg-indigo-600 text-white hover:bg-indigo-700"
                            >
                              {mindMapLoading ? "Đang tạo sơ đồ..." : "Tạo sơ đồ tư duy"}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {copilotTab === "qa" && <MeetingQuestions sessionId={active.id} />}
                </div>
              )}
              {!active && (
                <div className="flex flex-col items-center justify-center h-full text-center space-y-4 py-20">
                  <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center text-slate-300">
                    <MessageSquare size={24} />
                  </div>
                  <p className="px-6 text-sm text-slate-400">Chọn cuộc họp để bắt đầu sử dụng trợ lý AI.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
      </div>
    </div>
  );
}
