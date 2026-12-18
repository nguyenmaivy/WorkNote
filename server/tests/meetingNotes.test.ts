import { test } from "node:test";
import assert from "node:assert/strict";
import { MeetingStore } from "../services/meetingStore.js";
import { MeetingNoteService, generateMeetingNote, validateMeetingNote } from "../services/meetingNotes.js";
import type { MeetingNoteContent } from "../../shared/meeting.js";
const source = "00000000-0000-4000-8000-000000000001";
const tailSource = "00000000-0000-4000-8000-000000000002";
const content = (ids: string[] = [source]): MeetingNoteContent => ({ summary: "Thảo luận kế hoạch", key_points: [{ text: "Chưa có quyết định", source_segment_ids: ids }], decisions: [], action_items: [{ text: "Kiểm tra yêu cầu", assignee: null, deadline: null, source_segment_ids: ids }], open_questions: [] });
function final(store: MeetingStore, id: string, segmentId = source) { return store.append(id, { type: "transcript.final", segment: { id: segmentId, revision: 1, start_ms: 0, end_ms: 5000, source: "mic", text_raw: "Cần kiểm tra yêu cầu. Chưa quyết định." } }); }
async function idle(service: MeetingNoteService, id: string) { for (let n = 0; n < 100; n++) { if (!["running", "pending"].includes(service.state(id).status)) return; await new Promise(resolve => setImmediate(resolve)); } throw new Error("Note service did not settle"); }

test("note schema rejects unknown sources, duplicates and guessed fields missing null", () => {
  assert.deepEqual(validateMeetingNote(content(), new Set([source])), content());
  assert.throws(() => validateMeetingNote(content(), new Set()), /source/);
  const duplicate = content(); duplicate.action_items.push(duplicate.action_items[0]);
  assert.throws(() => validateMeetingNote(duplicate, new Set([source])), /Duplicate/);
  const missing = content(); delete (missing.action_items[0] as any).deadline;
  assert.throws(() => validateMeetingNote(missing, new Set([source])), /owner/);
});

test("notes defer while starting or stopping, run during recording, coalesce requests and retry idempotently", async () => {
  const store = new MeetingStore(":memory:");
  try {
    const session = store.create("mic", null, "notes"); final(store, session.id);
    let calls = 0;
    const service = new MeetingNoteService(() => store, async () => { calls++; return content(); });
    service.request(session.id); service.request(session.id);
    assert.equal(service.state(session.id).status, "pending"); assert.equal(calls, 0);
    store.append(session.id, { type: "status", status: "stopping" });
    await service.pump();
    assert.equal(service.state(session.id).status, "pending"); assert.equal(calls, 0);
    store.append(session.id, { type: "status", status: "recording" });
    await service.pump(); await idle(service, session.id);
    assert.equal(calls, 1); assert.equal(store.note(session.id)?.revision, 1);
    assert.equal(store.note(session.id)?.watermark_seq, 1);
    service.request(session.id); await idle(service, session.id);
    assert.equal(calls, 1); assert.equal(store.note(session.id)?.revision, 1);
    assert.deepEqual(store.note(session.id)?.content.action_items[0].source_segment_ids, [source]);
  } finally { store.close(); }
});

test("post-stop request during in-flight generation triggers follow-up pass for tail segments", async () => {
  const store = new MeetingStore(":memory:");
  try {
    const session = store.create("mic", null, "tail-race");
    final(store, session.id, source);
    store.append(session.id, { type: "status", status: "recording" });
    let calls = 0;
    let releaseFirst!: (value: unknown) => void;
    const service = new MeetingNoteService(() => store, async () => {
      calls++;
      if (calls === 1) return new Promise(resolve => { releaseFirst = resolve; });
      return content([source, tailSource]);
    });
    service.request(session.id);
    assert.equal(calls, 1);
    assert.equal(service.state(session.id).status, "running");

    const tail = final(store, session.id, tailSource);
    store.append(session.id, { type: "status", status: "stopped" });
    service.request(session.id);
    releaseFirst(content([source]));
    await idle(service, session.id);

    assert.equal(calls, 2);
    assert.equal(store.note(session.id)?.revision, 2);
    assert.equal(store.note(session.id)?.watermark_seq, tail.seq);
    assert.deepEqual(store.note(session.id)?.content.key_points[0].source_segment_ids, [source, tailSource]);
  } finally { store.close(); }
});

test("generateMeetingNote sends strict JSON schema to loopback local LLM and rejects truncated output", async t => {
  let truncated = false;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.match(String(url), /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])/);
    assert.equal(options.redirect, "error");
    const body = JSON.parse(String(options.body));
    assert.equal(body.response_format.type, "json_object");
    const schema = body.response_format.schema;
    assert.equal(schema?.type, "object");
    assert.equal(schema?.additionalProperties, false);
    assert.deepEqual(schema?.required, ["summary", "key_points", "decisions", "action_items", "open_questions"]);
    assert.equal(schema?.properties?.summary?.type, "string");
    assert.equal(schema?.properties?.key_points?.type, "array");
    assert.equal(schema?.properties?.action_items?.type, "array");
    return new Response(JSON.stringify({
      choices: [{ finish_reason: truncated ? "length" : "stop", message: { content: JSON.stringify(content()) } }],
    }));
  });
  assert.deepEqual(await generateMeetingNote({ finals: [] }, new AbortController().signal), content());
  truncated = true;
  await assert.rejects(generateMeetingNote({ finals: [] }, new AbortController().signal), /Incomplete/);
});

test("invalid output retains last good note and watermark; another session source is rejected", async () => {
  const store = new MeetingStore(":memory:");
  try {
    const session = store.create("mic", null, "notes"); final(store, session.id);
    store.saveNote(session.id, 1, content());
    final(store, session.id, "00000000-0000-4000-8000-000000000002");
    store.append(session.id, { type: "status", status: "stopped" });
    const bad = content(); bad.decisions = [{ text: "Fake", source_segment_ids: ["other-session-source"] }];
    const service = new MeetingNoteService(() => store, async () => bad);
    service.request(session.id); await idle(service, session.id);
    assert.equal(service.state(session.id).status, "error");
    assert.equal(store.note(session.id)?.revision, 1); assert.equal(store.note(session.id)?.watermark_seq, 1);
    assert.equal(store.finals(session.id).length, 2);
  } finally { store.close(); }
});

test("one generation runs at a time and deletion cannot resurrect a session", async () => {
  const store = new MeetingStore(":memory:");
  try {
    const first = store.create("mic", null, "one"); final(store, first.id); store.append(first.id, { type: "status", status: "stopped" });
    const second = store.create("mic", null, "two"); final(store, second.id); store.append(second.id, { type: "status", status: "stopped" });
    let release!: (value: unknown) => void, calls = 0;
    const service = new MeetingNoteService(() => store, async () => { calls++; if (calls === 1) return new Promise(resolve => { release = resolve; }); return content(); });
    service.request(first.id); service.request(second.id);
    assert.equal(calls, 1); assert.equal(service.state(second.id).status, "pending");
    store.delete(first.id); service.cancel(first.id); release(content());
    await idle(service, second.id);
    assert.equal(store.get(first.id), null); assert.equal(store.note(second.id)?.revision, 1); assert.equal(calls, 2);
  } finally { store.close(); }
});
