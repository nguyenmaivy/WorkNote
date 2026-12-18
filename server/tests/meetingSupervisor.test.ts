import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { type ChildProcess, type spawn } from "node:child_process";
import { MeetingStore, _setMeetingStoreForTests } from "../services/meetingStore.js";
import { activeMeeting, startImportJob, startMeeting, stopMeeting } from "../services/meetingSupervisor.js";

function fixture(t: TestContext) {
  const store = new MeetingStore(":memory:");
  _setMeetingStoreForTests(store);
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(),
    kill: () => true,
  });
  const session = store.create("mic", null, "lifecycle");
  startMeeting(session.id, "mic", undefined, "sherpa", "", ((_python, args) => {
    assert.deepEqual(args?.slice(-2), ["--segmentation", "speech"]);
    return child as unknown as ChildProcess;
  }) as typeof spawn);
  const send = (message: unknown) => child.stdout.write(JSON.stringify(message) + "\n");
  t.after(() => { child.emit("close", 1); _setMeetingStoreForTests(); });
  return { store, child, session, send };
}
const final = { type: "transcript.final", segment: { id: "00000000-0000-4000-8000-000000000001", revision: 1, start_ms: 0, end_ms: 5000, source: "mic", text_raw: "NGUYỄN AN nói hai mươi phần trăm" } };

test("FunASR uses isolated Python and tolerates model startup beyond 30 seconds", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = new MeetingStore(":memory:");
  _setMeetingStoreForTests(store);
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill: () => true });
  const session = store.create("mic", null, "FunASR");
  startMeeting(session.id, "mic", undefined, "funasr", "", ((python, args) => {
    assert.match(String(python), /\.venv-funasr-trial/);
    assert.ok(args?.includes("funasr"));
    return child as unknown as ChildProcess;
  }) as typeof spawn);
  t.after(() => { child.emit("close", 1); _setMeetingStoreForTests(); });
  t.mock.timers.tick(60000);
  assert.equal(store.get(session.id)?.status, "starting");
  child.stdout.write('{"type":"ready"}\n');
  assert.equal(store.get(session.id)?.status, "recording");
});

test("final is durable and unchanged before a worker crash in the same stdout batch", t => {
  const { store, child, session } = fixture(t);
  child.stdout.write([ { type: "ready" }, final, { type: "error", message: "device lost" } ].map(x => JSON.stringify(x)).join("\n") + "\n");
  const events = store.events(session.id);
  assert.deepEqual(events.find(e => e.type === "transcript.final")?.segment, final.segment);
  assert.deepEqual(events.map(e => e.type), ["status", "status", "transcript.final", "gap", "error"]);
  assert.equal(store.get(session.id)?.status, "error");
  child.emit("close", 1);
  assert.equal(activeMeeting(), false);
});

test("stop waits for the final tail and stopped marker before closing the session", async t => {
  const { store, child, session, send } = fixture(t);
  send({ type: "ready" });
  const stopping = stopMeeting(session.id);
  assert.equal(store.get(session.id)?.status, "stopping");
  assert.match(child.stdin.read().toString(), /"type":"stop"/);
  send(final);
  send({ type: "stopped" });
  child.emit("close", 0);
  await stopping;
  assert.equal(store.get(session.id)?.status, "stopped");
  assert.deepEqual(store.events(session.id).map(e => e.type), ["status", "status", "status", "transcript.final", "status"]);
  assert.equal(activeMeeting(), false);
});

test("stop during startup is not changed back to recording by late ready", async t => {
  const { store, child, session, send } = fixture(t);
  const stopping = stopMeeting(session.id);
  send({ type: "ready" });
  assert.equal(store.get(session.id)?.status, "stopping");
  send({ type: "stopped" });
  child.emit("close", 0);
  await stopping;
  assert.equal(store.get(session.id)?.status, "stopped");
});

test("exit without the stop marker records a durable interruption", async t => {
  const { store, child, session, send } = fixture(t);
  send({ type: "ready" });
  const stopping = stopMeeting(session.id);
  child.emit("close", 0);
  await stopping;
  assert.equal(store.get(session.id)?.status, "error");
  assert.ok(store.events(session.id).some(e => e.type === "gap"));
});

test("command stream errors persist a gap instead of crashing the backend", t => {
  const { store, child, session, send } = fixture(t);
  send({ type: "ready" });
  child.stdin.emit("error", new Error("EPIPE"));
  assert.equal(store.get(session.id)?.status, "error");
  assert.ok(store.events(session.id).some(e => e.type === "gap"));
});

test("malformed or wrong-source worker frames fail closed without saving a final", t => {
  const { store, session, send } = fixture(t);
  send({ type: "ready" });
  send({ ...final, segment: { ...final.segment, source: "system" } });
  assert.equal(store.get(session.id)?.status, "error");
  assert.equal(store.events(session.id).filter(e => e.type === "transcript.final").length, 0);
});

test("readiness timeout and stop timeout fail closed", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { store, child, session } = fixture(t);
  t.mock.timers.tick(30000);
  assert.equal(store.get(session.id)?.status, "error");
  child.emit("close", 1);
  const next = store.create("system", null, "timeout");
  startMeeting(next.id, "system", undefined, "sherpa", "", (() => child as unknown as ChildProcess) as typeof spawn);
  const stopping = stopMeeting(next.id);
  t.mock.timers.tick(10000);
  await stopping;
  assert.equal(store.get(next.id)?.status, "error");
  assert.ok(store.events(next.id).some(e => e.type === "gap" && e.reason.includes("timed out")));
  child.emit("close", 1);
});

test("startMeeting passes --language hint cleanly and rejects invalid language", t => {
  const store = new MeetingStore(":memory:");
  _setMeetingStoreForTests(store);
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill: () => true });
  t.after(() => { child.emit("close", 1); _setMeetingStoreForTests(); });

  const s1 = store.create("mic", null, "Japanese");
  let spawnedArgs: readonly string[] | undefined;
  startMeeting(s1.id, "mic", undefined, "whisper", "", ((_py, args) => {
    spawnedArgs = args;
    return child as unknown as ChildProcess;
  }) as typeof spawn, "ja");
  assert.deepEqual(spawnedArgs?.slice(-4), ["--language", "ja", "--segmentation", "speech"]);
  child.emit("close", 1);

  const s2 = store.create("mic", null, "BadLang");
  let spawnedBad = false;
  startMeeting(s2.id, "mic", undefined, "whisper", "", (() => {
    spawnedBad = true;
    return child as unknown as ChildProcess;
  }) as typeof spawn, "xx" as any);
  assert.equal(spawnedBad, false);
  assert.equal(store.get(s2.id)?.status, "error");
  assert.match(store.events(s2.id).at(-1)?.type === "error" ? (store.events(s2.id).at(-1) as any).message : "", /Invalid language/);
});

test("startImportJob streams JSONL finals, completes to stopped, and cleans up temp files", async t => {
  const store = new MeetingStore(":memory:");
  _setMeetingStoreForTests(store);
  const tmpFile = path.join(os.tmpdir(), `worknote-import-${Date.now()}.wav`);
  fs.writeFileSync(tmpFile, "dummy");
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill: () => true });
  t.after(() => {
    child.emit("close", 1);
    fs.rmSync(tmpFile, { force: true });
    _setMeetingStoreForTests();
  });

  const session = store.create("file", null, "Recorded meeting");
  let capturedArgs: readonly string[] = [];
  startImportJob({
    id: session.id,
    source: "file",
    sourceType: "audio",
    input: tmpFile,
    finalEngine: "whisper",
    language: "ja",
    vocabulary: "WorkNote",
    maxSeconds: 120,
    cleanupPaths: [tmpFile],
    spawnWorker: ((_py, args) => {
      capturedArgs = args ?? [];
      return child as unknown as ChildProcess;
    }) as typeof spawn,
  });

  assert.equal(activeMeeting(), true);
  assert.equal(store.get(session.id)?.status, "recording");
  assert.ok(capturedArgs.includes("--source-type") && capturedArgs.includes("audio"));
  assert.ok(capturedArgs.includes("--language") && capturedArgs.includes("ja"));
  assert.ok(capturedArgs.includes("--max-seconds") && capturedArgs.includes("120"));

  child.stdout.write(JSON.stringify({ type: "ready" }) + "\n");
  child.stdout.write(JSON.stringify({ type: "transcript.final", text: "こんにちは世界", start_ms: 0, end_ms: 1500, language: "ja" }) + "\n");
  child.stdout.write(JSON.stringify({ type: "done" }) + "\n");
  child.emit("close", 0);

  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(store.get(session.id)?.status, "stopped");
  assert.equal(activeMeeting(), false);
  const finals = store.events(session.id).filter(e => e.type === "transcript.final");
  assert.equal(finals.length, 1);
  assert.equal((finals[0] as any).segment.text_raw, "こんにちは世界");
  assert.equal((finals[0] as any).segment.source, "file");
  assert.equal(fs.existsSync(tmpFile), false);
});

test("startImportJob supports stopMeeting cancellation and cleans up temp files on error", async t => {
  const store = new MeetingStore(":memory:");
  _setMeetingStoreForTests(store);
  const tmpFile = path.join(os.tmpdir(), `worknote-import-cancel-${Date.now()}.wav`);
  fs.writeFileSync(tmpFile, "dummy");
  let killed = false;
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: () => { killed = true; return true; },
  });
  t.after(() => {
    child.emit("close", 1);
    fs.rmSync(tmpFile, { force: true });
    _setMeetingStoreForTests();
  });

  const session = store.create("web", null, "YouTube ASR");
  startImportJob({
    id: session.id,
    source: "web",
    sourceType: "youtube",
    input: "https://www.youtube.com/watch?v=eG5RpppF-Xo",
    cleanupPaths: [tmpFile],
    spawnWorker: (() => child as unknown as ChildProcess) as typeof spawn,
  });

  child.stdout.write(JSON.stringify({ type: "ready" }) + "\n");
  const stopping = stopMeeting(session.id);
  assert.equal(store.get(session.id)?.status, "stopping");
  assert.match(child.stdin.read().toString(), /"type":"stop"/);
  child.stdout.write(JSON.stringify({ type: "done" }) + "\n");
  child.emit("close", 0);
  await stopping;
  assert.equal(store.get(session.id)?.status, "stopped");
  assert.equal(killed, false);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(fs.existsSync(tmpFile), false);
});
