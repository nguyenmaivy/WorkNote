import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { WebSocket } from "ws";
import { YoutubeTranscript } from "youtube-transcript";
import { UPLOAD_DIR } from "../config.js";
import meetingRouter from "../routes/meeting.js";
import { MeetingStore, _setMeetingStoreForTests } from "../services/meetingStore.js";
import { activeMeeting, getMeetingToken, stopMeeting } from "../services/meetingSupervisor.js";
import { setupMeetingUpgrade } from "../websockets/meetingHandler.js";

 test("meeting HTTP/WS enforce access, replay a long session, isolate sessions and export gaps", async t => {
  const store = new MeetingStore(":memory:");
  _setMeetingStoreForTests(store);
  const session = store.create("mic", null, "durable meeting");
  for (let i = 0; i < 1200; i++) store.append(session.id, { type: "gap", start_ms: i, end_ms: i + 1, reason: `gap-${i}` });
  store.append(session.id, { type: "error", message: "device disconnected" });
  const other = store.create("system", null, "private other session");
  store.append(other.id, { type: "gap", start_ms: 0, end_ms: 1, reason: "OTHER-SESSION-SECRET" });
  store.append(other.id, { type: "status", status: "stopped" });
  const app = express();
  app.use(express.json());
  app.use("/api/meeting", meetingRouter);
  const server = createServer(app);
  server.on("upgrade", setupMeetingUpgrade);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}/api/meeting`;
  const headers = { "x-meeting-token": getMeetingToken() };
  const clients: WebSocket[] = [];
  t.after(async () => {
    for (const ws of clients) ws.terminate();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    _setMeetingStoreForTests();
  });
  const questionUrl = `${base}/sessions/${session.id}/question`;
  assert.equal((await fetch(questionUrl, { method: "POST" })).status, 401);
  const questionHeaders = { ...headers, "Content-Type": "application/json" };
  assert.equal((await fetch(questionUrl, { method: "POST", headers: { ...questionHeaders, Origin: "http://example.com" }, body: JSON.stringify({ question: "Ai phụ trách?" }) })).status, 403);
  assert.equal((await fetch(questionUrl, { method: "POST", headers: questionHeaders, body: JSON.stringify({ question: " " }) })).status, 400);
  assert.equal((await fetch(questionUrl, { method: "POST", headers: questionHeaders, body: JSON.stringify({ question: "x".repeat(1001) }) })).status, 400);
  assert.equal((await fetch(`${base}/sessions/missing/question`, { method: "POST", headers: questionHeaders, body: JSON.stringify({ question: "Ai?" }) })).status, 404);
  const emptyAnswer = await fetch(questionUrl, { method: "POST", headers: questionHeaders, body: JSON.stringify({ question: "Ai phụ trách?" }) });
  assert.equal(emptyAnswer.status, 200);
  assert.equal((await emptyAnswer.json()).insufficient_evidence, true);
  assert.equal((await fetch(`${base}/sessions/${session.id}/note`)).status, 401);
  assert.equal((await fetch(`${base}/sessions/${session.id}/note`, { method: "POST" })).status, 401);
  const noteState = await (await fetch(`${base}/sessions/${session.id}/note`, { headers })).json();
  assert.deepEqual(noteState, { note: null, status: "idle", error: null });
  assert.equal((await fetch(`${base}/sessions/${session.id}/note`, { method: "POST", headers })).status, 202);
  assert.equal((await fetch(`${base}/sessions`)).status, 401);
  assert.equal((await fetch(`${base}/sessions`, { headers: { ...headers, Origin: "http://example.com" } })).status, 403);
  const rejectedHost = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(`${base}/sessions`, { headers: { ...headers, Host: "example.com" } }, res => { res.resume(); resolve(res.statusCode); });
    req.on("error", reject); req.end();
  });
  assert.equal(rejectedHost, 403);
  assert.equal((await fetch(`${base}/sessions/${session.id}/events?after=-1`, { headers })).status, 400);
  const page = await (await fetch(`${base}/sessions/${session.id}/events?after=0`, { headers })).json();
  assert.equal(page.events.length, 500);
  assert.equal(page.next_seq, 500);
  const markdown = await (await fetch(`${base}/sessions/${session.id}/export`, { headers })).text();
  assert.match(markdown, /gap-1199/);
  assert.match(markdown, /device disconnected/);
  assert.doesNotMatch(markdown, /OTHER-SESSION-SECRET/);

  const bad = new WebSocket(`ws://127.0.0.1:${port}`);
  clients.push(bad);
  await once(bad, "open");
  const closed = once(bad, "close");
  bad.send(JSON.stringify({ type: "auth", token: "wrong" }));
  assert.equal((await closed)[0], 1008);

  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  clients.push(ws);
  const received: number[] = [];
  const replay = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Replay timed out")), 5000);
    ws.on("message", raw => {
      const frame = JSON.parse(raw.toString());
      if (frame.type === "authenticated") ws.send(JSON.stringify({ type: "subscribe", session_id: session.id, after_seq: 0 }));
      if (frame.type === "event") {
        assert.equal(frame.event.session_id, session.id);
        received.push(frame.event.seq);
        if (received.length === 1201) { clearTimeout(timer); resolve(); }
      }
    });
  });
  await once(ws, "open");
  ws.send(JSON.stringify({ type: "auth", token: getMeetingToken() }));
  await replay;
  assert.deepEqual(received, Array.from({ length: 1201 }, (_, i) => i + 1));
  assert.equal((await fetch(`${base}/devices?source=web`, { headers })).status, 200);
  assert.deepEqual(await (await fetch(`${base}/devices?source=web`, { headers })).json(), { devices: [] });
  assert.equal((await fetch(`${base}/sessions/import-web`, { method: "POST", headers: questionHeaders, body: JSON.stringify({ url: "https://example.com/not-youtube" }) })).status, 400);

  const removal = await fetch(`${base}/sessions/${session.id}`, { method: "DELETE", headers });
  assert.equal(removal.status, 200);
  assert.equal(store.get(session.id), null);
  assert.notEqual(store.get(other.id), null);
});

test("meeting HTTP supports file guards, YouTube auto/asr modes, and multipart import-audio with exclusivity & cleanup", async t => {
  const store = new MeetingStore(":memory:");
  _setMeetingStoreForTests(store);
  const app = express();
  app.use(express.json());
  app.use("/api/meeting", meetingRouter);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}/api/meeting`;
  const headers = { "x-meeting-token": getMeetingToken() };
  const jsonHeaders = { ...headers, "Content-Type": "application/json" };
  const prevPython = process.env.MEETING_PYTHON;
  const uploadDir = path.join(UPLOAD_DIR, "meeting-imports");
  const beforeUploads = new Set(fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir) : []);

  t.after(async () => {
    if (prevPython === undefined) delete process.env.MEETING_PYTHON;
    else process.env.MEETING_PYTHON = prevPython;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    _setMeetingStoreForTests();
  });

  // 1. "file" source guards on /devices and /sessions + language validation
  const fileDevices = await fetch(`${base}/devices?source=file`, { headers });
  assert.equal(fileDevices.status, 200);
  assert.deepEqual(await fileDevices.json(), { devices: [] });

  assert.equal(
    (await fetch(`${base}/sessions`, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ source: "file", consent: true }) })).status,
    400
  );
  assert.equal(
    (await fetch(`${base}/sessions`, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ source: "mic", consent: true, language: "xx" }) })).status,
    400
  );

  // 2. import-web validation, captions mode, auto caption fallback, and async asr mode
  assert.equal(
    (await fetch(`${base}/sessions/import-web`, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ url: "https://youtu.be/eG5RpppF-Xo", mode: "bad" }) })).status,
    400
  );
  assert.equal(
    (await fetch(`${base}/sessions/import-web`, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ url: "https://youtu.be/eG5RpppF-Xo", language: "xx" }) })).status,
    400
  );

  t.mock.method(YoutubeTranscript, "fetchTranscript", async () => []);
  const noCaptionsRes = await fetch(`${base}/sessions/import-web`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ url: "https://youtu.be/eG5RpppF-Xo", mode: "captions" }),
  });
  assert.equal(noCaptionsRes.status, 404);

  // Prevent network yt_dlp execution during unit tests while testing async route contract
  process.env.MEETING_PYTHON = process.execPath;

  const fallbackRes = await fetch(`${base}/sessions/import-web`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ url: "https://www.youtube.com/live/eG5RpppF-Xo?si=abc", mode: "auto", final_engine: "whisper", language: "en", max_seconds: 15 }),
  });
  assert.equal(fallbackRes.status, 201);
  const fallbackBody = await fallbackRes.json();
  assert.equal(fallbackBody.session.source, "web");
  assert.equal(fallbackBody.session.title, "YouTube [eG5RpppF-Xo]");
  assert.equal(fallbackBody.session.status, "recording");
  await stopMeeting(fallbackBody.session.id);
  for (let i = 0; i < 40 && activeMeeting(); i++) await new Promise(r => setTimeout(r, 20));
  assert.equal(activeMeeting(), false);
  await fetch(`${base}/sessions/${fallbackBody.session.id}`, { method: "DELETE", headers });

  const asrRes = await fetch(`${base}/sessions/import-web`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ url: "https://youtu.be/Kml4bT44fS4", mode: "asr", final_engine: "whisper", language: "vi" }),
  });
  assert.equal(asrRes.status, 201);
  const asrBody = await asrRes.json();
  assert.equal(asrBody.session.source, "web");
  assert.equal(asrBody.session.title, "YouTube [Kml4bT44fS4]");
  await stopMeeting(asrBody.session.id);
  for (let i = 0; i < 40 && activeMeeting(); i++) await new Promise(r => setTimeout(r, 20));
  await fetch(`${base}/sessions/${asrBody.session.id}`, { method: "DELETE", headers });

  // 3. import-audio validation, 409 active-session exclusivity, 201 creation, and temp cleanup
  const missingFileRes = await fetch(`${base}/sessions/import-audio`, { method: "POST", headers });
  assert.equal(missingFileRes.status, 400);

  const makeAudioForm = (consentValue?: string) => {
    const form = new FormData();
    form.append("file", new Blob([Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ")], { type: "audio/wav" }), "team-sync.wav");
    if (consentValue !== undefined) form.append("consent", consentValue);
    form.append("final_engine", "whisper");
    form.append("language", "ja");
    return form;
  };

  const noConsentRes = await fetch(`${base}/sessions/import-audio`, { method: "POST", headers, body: makeAudioForm("false") });
  assert.equal(noConsentRes.status, 400);

  const blocker = store.create("mic", null, "Active meeting");
  const conflictRes = await fetch(`${base}/sessions/import-audio`, { method: "POST", headers, body: makeAudioForm("true") });
  assert.equal(conflictRes.status, 409);
  store.append(blocker.id, { type: "status", status: "stopped" });

  const importAudioRes = await fetch(`${base}/sessions/import-audio`, { method: "POST", headers, body: makeAudioForm("true") });
  assert.equal(importAudioRes.status, 201);
  const audioBody = await importAudioRes.json();
  assert.equal(audioBody.session.source, "file");
  assert.equal(audioBody.session.status, "recording");
  assert.equal(audioBody.session.title, "team-sync.wav");
  await stopMeeting(audioBody.session.id);
  for (let i = 0; i < 40 && (activeMeeting() || (fs.existsSync(uploadDir) && fs.readdirSync(uploadDir).some(name => !beforeUploads.has(name)))); i++) {
    await new Promise(r => setTimeout(r, 25));
  }
  assert.equal(activeMeeting(), false);

  const afterUploads = fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir) : [];
  const leaked = afterUploads.filter(name => !beforeUploads.has(name));
  assert.deepEqual(leaked, []);
});
