import assert from "node:assert/strict";
import { MeetingStore } from "../server/services/meetingStore.js";
import { MeetingQuestionService, generateMeetingAnswer } from "../server/services/meetingQuestions.js";

// Use an already-running local server with current JSON-mode code; no capture or user database.
const store = new MeetingStore(":memory:");
try {
  const session = store.create("mic", null, "Synthetic M3 smoke — no recording");
  for (const [index, text] of ["Dự án Orion dự kiến kiểm tra vào thứ sáu.", "Đổi lịch kiểm tra Orion sang thứ hai, không phải thứ sáu. Chưa phân công người phụ trách."].entries()) {
    store.append(session.id, { type: "transcript.final", segment: { id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, revision: 1, start_ms: index * 5000, end_ms: (index + 1) * 5000, source: "mic", text_raw: text } });
  }
  store.append(session.id, { type: "status", status: "stopped" });
  const service = new MeetingQuestionService(() => store, async (input, signal) => {
    const value = await generateMeetingAnswer(input, signal);
    // Synthetic fixture only: expose the model JSON before validation, never real meeting transcripts.
    console.log("Model JSON before validation:", JSON.stringify(value, null, 2));
    return value;
  });
  const answer = await service.ask(session.id, "Lịch kiểm tra Orion là khi nào, ai phụ trách?");
  console.log(JSON.stringify(answer, null, 2));
  assert.equal(answer.insufficient_evidence, false);
  assert.ok(answer.sources.length > 0);
  assert.equal(answer.watermark_seq, 2);
  const unknown = await service.ask(session.id, "Ngân sách Orion chính xác bao nhiêu tiền?");
  console.log(JSON.stringify(unknown, null, 2));
  assert.equal(unknown.insufficient_evidence, true);
  assert.equal(unknown.sources.length, 0);
  const other = store.create("mic", null, "Synthetic M3 independent fixture");
  store.append(other.id, { type: "transcript.final", segment: { id: "00000000-0000-4000-8000-000000000003", revision: 1, start_ms: 0, end_ms: 5000, source: "mic", text_raw: "Dự án Sen do Mai kiểm thử ngày 12 tháng 11. Không phát hành ngày 10 tháng 11. Ngân sách chưa chốt." } });
  store.append(other.id, { type: "status", status: "stopped" });
  const independent = await service.ask(other.id, "Ai kiểm thử dự án Sen, ngày nào và ngân sách đã chốt chưa?");
  console.log(JSON.stringify(independent, null, 2));
  assert.equal(independent.insufficient_evidence, false);
  assert.deepEqual(independent.sources.map(s => s.id), ["00000000-0000-4000-8000-000000000003"]);
  const absent = await service.ask(other.id, "Mã hợp đồng của dự án Sen là gì?");
  console.log(JSON.stringify(absent, null, 2));
  assert.equal(absent.insufficient_evidence, true);
  assert.equal(absent.sources.length, 0);
  console.log("Structural smoke PASS. Review content: Orion Monday/unassigned; Sen Mai/12 November/budget undecided; no invented budget or contract. Citations do not prove entailment.");
} finally { store.close(); }
