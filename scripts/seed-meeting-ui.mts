import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MeetingStore } from "../server/services/meetingStore.js";

// Synthetic UI fixture in a new temporary database, never the user's meeting store.
const directory = mkdtempSync(join(tmpdir(), "worknote-m3-ui-"));
const store = new MeetingStore(join(directory, "meeting.sqlite"));
try {
  const session = store.create("mic", null, "Synthetic UI QA — Orion");
  store.append(session.id, { type: "transcript.final", segment: { id: "00000000-0000-4000-8000-000000000002", revision: 1, start_ms: 0, end_ms: 5000, source: "mic", text_raw: "Đổi lịch kiểm tra Orion sang thứ hai, không phải thứ sáu. Chưa phân công người phụ trách." } });
  store.append(session.id, { type: "status", status: "stopped" });
  if (store.finals(session.id).length !== 1) throw new Error("Fixture final not persisted");
  console.log(JSON.stringify({ directory, session_id: session.id }));
} finally { store.close(); }
