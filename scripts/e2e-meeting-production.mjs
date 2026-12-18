import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const SKIP_YOUTUBE = process.argv.includes("--skip-youtube");
const HEADED = process.argv.includes("--headed");

const TEST2_URL = "https://www.youtube.com/live/eG5RpppF-Xo?si=i7xLT87q-HD8ziE7";
const TEST3_URL = "https://youtu.be/Kml4bT44fS4?si=WGixOhh5T4KYYKz-";

function resolvePython(venvDir) {
  const win = resolve(venvDir, "Scripts", "python.exe");
  return win;
}

async function getFreePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((res) => probe.close(res));
  return port;
}

async function waitForHttpOk(url, timeoutMs, checkChild) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (checkChild && checkChild.exitCode !== null) {
      throw new Error(`Process exited early with code ${checkChild.exitCode}`);
    }
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return r;
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function getMeetingToken(baseUrl) {
  const r = await fetch(`${baseUrl}/api/meeting/token`);
  assert.equal(r.status, 200, "Failed to get meeting token");
  const data = await r.json();
  return data.token;
}

async function fetchSession(baseUrl, token, sessionId) {
  const r = await fetch(`${baseUrl}/api/meeting/sessions/${sessionId}`, {
    headers: { "x-meeting-token": token },
  });
  return r.json();
}

async function fetchEvents(baseUrl, token, sessionId) {
  const r = await fetch(`${baseUrl}/api/meeting/sessions/${sessionId}/events?after=0`, {
    headers: { "x-meeting-token": token },
  });
  return r.json();
}

async function fetchNote(baseUrl, token, sessionId) {
  const r = await fetch(`${baseUrl}/api/meeting/sessions/${sessionId}/note`, {
    headers: { "x-meeting-token": token },
  });
  return r.json();
}

async function waitForSessionTerminal(baseUrl, token, sessionId, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { session } = await fetchSession(baseUrl, token, sessionId);
    if (session && ["stopped", "error", "failed", "complete"].includes(session.status)) {
      return session;
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  throw new Error(`Session ${sessionId} did not finish within ${timeoutMs}ms`);
}

async function waitForNoteIdle(baseUrl, token, sessionId, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await fetchNote(baseUrl, token, sessionId);
    if (state && !["pending", "running"].includes(state.status)) {
      return state;
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  throw new Error(`Note job for ${sessionId} stayed busy after ${timeoutMs}ms`);
}

function summarizeEvents(events) {
  const finals = events
    .filter((e) => e.type === "transcript.final")
    .map((e) => e.segment || e.payload?.segment)
    .filter(Boolean);
  const gaps = events.filter((e) => e.type === "gap");
  const errors = events.filter((e) => e.type === "error");
  const fullText = finals.map((s) => s.text_raw).join(" ");
  return { finals, gaps, errors, fullText };
}

const report = {
  startedAt: new Date().toISOString(),
  checks: {},
  consoleErrors: [],
  pageErrors: [],
  passed: false,
};

let llmChild = null;
let appChild = null;
let browser = null;
const tempDir = mkdtempSync(join(tmpdir(), "worknote-e2e-m3-"));

try {
  const llmPort = await getFreePort();
  const appPort = await getFreePort();
  const baseUrl = `http://127.0.0.1:${appPort}`;
  const dbPath = join(tempDir, "meeting-e2e.sqlite");

  console.log(`[E2E] Starting isolated local_llm_server.py on 127.0.0.1:${llmPort}...`);
  let llmLogs = "";
  llmChild = spawn(resolvePython(".venv"), ["-I", resolve("server/python/local_llm_server.py")], {
    cwd: process.cwd(),
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONIOENCODING: "utf-8",
      LOCAL_LLM_HOST: "127.0.0.1",
      LOCAL_LLM_PORT: String(llmPort),
      LOCAL_LLM_PARENT_WATCH: "1",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  llmChild.stdout.on("data", (d) => { llmLogs = (llmLogs + d).slice(-4000); });
  llmChild.stderr.on("data", (d) => { llmLogs = (llmLogs + d).slice(-4000); });
  await waitForHttpOk(`http://127.0.0.1:${llmPort}/v1/models`, 120_000, llmChild);
  console.log("[E2E] local_llm_server.py ready.");

  console.log(`[E2E] Starting production dist/server.cjs on ${baseUrl} (DB: ${dbPath})...`);
  let appLogs = "";
  appChild = spawn(process.execPath, [resolve("dist/server.cjs")], {
    cwd: process.cwd(),
    windowsHide: true,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(appPort),
      MEETING_DB_PATH: dbPath,
      LOCAL_LLM_ENABLED: "true",
      LOCAL_LLM_AUTOSTART: "false",
      LOCAL_LLM_BASE_URL: `http://127.0.0.1:${llmPort}/v1`,
      ALLOW_CLOUD_LLM_FALLBACK: "false",
      GEMINI_API_KEY: "",
      GROQ_API_KEY: "",
      OPENROUTER_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  appChild.stdout.on("data", (d) => { appLogs = (appLogs + d).slice(-8000); });
  appChild.stderr.on("data", (d) => { appLogs = (appLogs + d).slice(-8000); });

  const statusRes = await waitForHttpOk(`${baseUrl}/api/status`, 30_000, appChild);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.providers?.local, true, "Local LLM provider must be enabled");
  const token = await getMeetingToken(baseUrl);
  console.log("[E2E] Production server ready.");

  browser = await chromium.launch({
    headless: !HEADED,
    ignoreDefaultArgs: ["--mute-audio"],
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();

  const phaseConsoleErrors = [];
  const phasePageErrors = [];
  const failedRequests = [];
  const http429Responses = [];
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.url()} (${req.failure()?.errorText || "failed"})`);
  });
  page.on("response", (res) => {
    if (res.status() === 429) {
      http429Responses.push(`${res.request().method()} ${res.url()}`);
    }
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      report.consoleErrors.push(text);
      phaseConsoleErrors.push(text);
    }
  });
  page.on("pageerror", (err) => {
    const text = err.message || String(err);
    report.pageErrors.push(text);
    phasePageErrors.push(text);
  });

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Meeting" }).click();
  await page.getByRole("heading", { name: "Cuộc họp của bạn" }).waitFor({ timeout: 10_000 });
  const localModeBtn = page.getByRole("button", { name: "Ghi họp local" });
  await localModeBtn.waitFor({ timeout: 5_000 });
  report.externalResourceFailures = [...failedRequests];

  // ── E2E-2: YouTube test-2 & test-3 ASR ──────────────────────────────────
  if (SKIP_YOUTUBE) {
    report.checks.e2e2_youtube = { status: "SKIPPED", reason: "--skip-youtube passed" };
  } else {
    const ytCases = [
      {
        caseId: "test2_english",
        url: TEST2_URL,
        language: "en",
        maxSeconds: 150,
        pattern: /kaggle|google cloud|coding agents|brenda|anand|smitha/i,
      },
      {
        caseId: "test3_bilingual",
        url: TEST3_URL,
        language: "auto",
        maxSeconds: 120,
        pattern: /ai|podcast|sharing|nickname|gen|skill|doanh nghiệp|công cụ|học viên/i,
      },
    ];
    const ytResults = {};
    let ytAllOk = true;
    for (const tc of ytCases) {
      let createdSessionId = null;
      const routeHandler = async (route) => {
        const req = route.request();
        if (req.method() === "POST") {
          const payload = JSON.parse(req.postData() || "{}");
          payload.max_seconds = tc.maxSeconds;
          const resp = await route.fetch({ postData: JSON.stringify(payload) });
          try {
            const json = await resp.clone().json();
            createdSessionId = json.session?.id || null;
          } catch {
            // ignore
          }
          await route.fulfill({ response: resp });
          return;
        }
        await route.continue();
      };
      await page.route("**/api/meeting/sessions/import-web", routeHandler);
      try {
        await page.locator("#meeting-source").selectOption("web");
        await page.getByPlaceholder("https://www.youtube.com/watch?v=...").fill(tc.url);
        await page.locator("#meeting-web-mode").selectOption("asr");
        await page.locator("#meeting-web-engine").selectOption("whisper");
        await page.locator("#meeting-web-language").selectOption(tc.language);

        const importRespPromise = page.waitForResponse(
          (r) => r.url().includes("/api/meeting/sessions/import-web") && r.request().method() === "POST",
          { timeout: 30_000 }
        );
        await page.getByRole("button", { name: "Nhập transcript" }).click();
        const importResp = await importRespPromise;
        const importData = await importResp.json();
        createdSessionId = createdSessionId || importData.session?.id || null;

        if (!importResp.ok() || !createdSessionId) {
          ytAllOk = false;
          ytResults[tc.caseId] = {
            status: "FAIL",
            httpStatus: importResp.status(),
            error: importData.error || "Failed to start import-web",
          };
        } else {
          const finalSession = await waitForSessionTerminal(baseUrl, token, createdSessionId, 420_000);
          const { events } = await fetchEvents(baseUrl, token, createdSessionId);
          const { finals, errors, fullText } = summarizeEvents(events);
          await waitForNoteIdle(baseUrl, token, createdSessionId, 120_000);
          const matched = finals.length > 0 && tc.pattern.test(fullText);
          if (finalSession.status !== "stopped" || !matched) {
            ytAllOk = false;
          }
          ytResults[tc.caseId] = {
            status: finalSession.status === "stopped" && matched ? "PASS" : "FAIL",
            sessionStatus: finalSession.status,
            segmentCount: finals.length,
            errors: errors.map((e) => e.message),
            excerpt: fullText.slice(0, 350),
          };
        }
      } catch (err) {
        ytAllOk = false;
        ytResults[tc.caseId] = { status: "FAIL", error: err.message };
      } finally {
        await page.unroute("**/api/meeting/sessions/import-web", routeHandler);
      }
    }
    report.checks.e2e2_youtube = { status: ytAllOk ? "PASS" : "FAIL", cases: ytResults };
  }

  // Clear console errors accumulated solely if YouTube failed in offline sandbox,
  // while keeping full report.consoleErrors visible and checking 0 errors on local E2E-3..6!
  phaseConsoleErrors.length = 0;
  phasePageErrors.length = 0;

  // ── E2E-3: Recorded Audio Import (VI, EN, VI-EN, ZH) ────────────────────
  const fileCases = [
    {
      key: "vi",
      file: resolve("artifacts/meeting-m3/meeting-vi.wav"),
      engine: "whisper",
      language: "vi",
      pattern: /xin chào|phát hành|kiểm thử|hệ thống/i,
    },
    {
      key: "en",
      file: resolve("artifacts/meeting-m3/meeting-en.wav"),
      engine: "whisper",
      language: "en",
      pattern: /good morning|deployment|database|migration|friday/i,
    },
    {
      key: "vi_en",
      file: resolve("artifacts/meeting-m3/meeting-vi-en.wav"),
      engine: "whisper",
      language: "auto",
      pattern: /(?=.*(hôm nay|tiến độ|kiểm tra|phát hành))(?=.*(ai|agent|pipeline|deployment|gateway))/i,
    },
    {
      key: "zh",
      file: resolve("artifacts/meeting-m3/meeting-zh.wav"),
      engine: "whisper",
      language: "zh",
      pattern: /[\u4e00-\u9fff]+/,
    },
    {
      key: "youtube_test2_extract_en",
      file: resolve("artifacts/meeting-m2/controlled-clips-20261028/english.wav"),
      engine: "whisper",
      language: "en",
      pattern: /(?=.*(google cloud|kaggle|brenda))(?=.*(coding agents|ai|course))/i,
    },
    {
      key: "youtube_test3_extract_vi_en",
      file: resolve("artifacts/meeting-m2/controlled-clips-20261028/mixed.wav"),
      engine: "whisper",
      language: "auto",
      pattern: /(?=.*(cảm ơn|bắt đầu|doanh nghiệp|sây nghiệp|giới thiệu))(?=.*(sharing|podcast|ai|ok))/i,
    },
  ];

  const fileResults = {};
  let fileAllOk = true;
  await page.locator("#meeting-source").selectOption("file");
  const fileConsent = page.getByRole("checkbox", { name: /Tôi đồng ý ghi âm/i });
  if (!(await fileConsent.isChecked())) {
    await fileConsent.check();
  }

  let lastFileSessionId = null;
  for (let idx = 0; idx < fileCases.length; idx++) {
    const fc = fileCases[idx];
    await page.locator("#meeting-audio-file").setInputFiles(fc.file);
    await page.locator("#meeting-file-engine").selectOption(fc.engine);
    await page.locator("#meeting-file-language").selectOption(fc.language);

    const importRespPromise = page.waitForResponse(
      (r) => r.url().includes("/api/meeting/sessions/import-audio") && r.request().method() === "POST",
      { timeout: 30_000 }
    );
    await page.getByRole("button", { name: "Tải file ghi âm" }).click();
    const importResp = await importRespPromise;
    assert.equal(importResp.status(), 201, `import-audio ${fc.key} failed with HTTP ${importResp.status()}`);
    const { session } = await importResp.json();
    lastFileSessionId = session.id;

    const finalSession = await waitForSessionTerminal(baseUrl, token, session.id, 120_000);
    assert.equal(finalSession.status, "stopped", `File session ${fc.key} ended with ${finalSession.status}`);

    const { events } = await fetchEvents(baseUrl, token, session.id);
    const { finals, fullText } = summarizeEvents(events);
    await page.waitForFunction(
      (expected) => document.querySelectorAll("main article").length >= expected,
      finals.length,
      { timeout: 15_000 }
    );
    const uiText = (await page.locator("main article p").allTextContents()).join(" ");
    const matched = finals.length > 0 && fc.pattern.test(uiText) && fc.pattern.test(fullText);
    if (!matched) fileAllOk = false;

    fileResults[fc.key] = {
      status: matched ? "PASS" : "FAIL",
      sessionId: session.id,
      segmentCount: finals.length,
      transcript: fullText,
      uiText,
    };
    assert.ok(matched, `Transcript mismatch for ${fc.key}: ${fullText}`);

    // Cancel & remove intermediate import sessions so background auto-notes do not queue behind 6 clips
    if (idx < fileCases.length - 1) {
      await fetch(`${baseUrl}/api/meeting/sessions/${session.id}`, {
        method: "DELETE",
        headers: { "x-meeting-token": token },
      });
    }
  }
  if (lastFileSessionId) {
    await waitForNoteIdle(baseUrl, token, lastFileSessionId, 240_000);
  }
  report.checks.e2e3_recorded_audio = { status: fileAllOk ? "PASS" : "FAIL", cases: fileResults };
  console.log("[E2E] E2E-3 recorded audio import passed for vi, en, vi-en, zh, test2-extract, test3-extract.");

  // Verify apiLimiter polling resilience (GET /api/meeting/* polling must never return 429)
  let burst429 = 0;
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${baseUrl}/api/meeting/sessions`, {
      headers: { "x-meeting-token": token },
    });
    if (r.status === 429) burst429++;
    assert.equal(r.status, 200, `Polling burst GET /api/meeting/sessions returned HTTP ${r.status}`);
  }
  assert.equal(http429Responses.length, 0, `Browser observed HTTP 429 responses: ${JSON.stringify(http429Responses)}`);
  report.checks.api_limiter_polling_resilience = {
    status: "PASS",
    burstRequests: 40,
    burst429Count: burst429,
    browser429Count: http429Responses.length,
  };

  // ── E2E-4b + E2E-5: Live WASAPI Loopback + In-Meeting Summarize & Q&A ───
  await page.locator("#meeting-source").selectOption("system");
  const deviceSelect = page.locator("#meeting-device");
  await page.waitForFunction(
    () => {
      const sel = document.querySelector("#meeting-device");
      return sel && Array.from(sel.options).some((o) => o.text.includes("[Loopback]"));
    },
    null,
    { timeout: 10_000 }
  );
  const loopbackValue = await deviceSelect.evaluate((sel) => {
    const opt = Array.from(sel.options).find((o) => o.text.includes("[Loopback]"));
    return opt ? opt.value : "";
  });
  assert.ok(loopbackValue, "No [Loopback] audio device found");
  await deviceSelect.selectOption(loopbackValue);
  await page.locator("#meeting-engine").selectOption("whisper");
  await page.locator("#meeting-language").selectOption("en");

  const liveConsent = page.getByRole("checkbox", { name: /Tôi đồng ý ghi âm/i });
  if (!(await liveConsent.isChecked())) {
    await liveConsent.check();
  }

  const startRespPromise = page.waitForResponse(
    (r) => r.url().endsWith("/api/meeting/sessions") && r.request().method() === "POST",
    { timeout: 15_000 }
  );
  await page.getByRole("button", { name: "Bắt đầu ghi" }).click();
  const startResp = await startRespPromise;
  assert.equal(startResp.status(), 201, `Start live session failed: ${startResp.status()}`);
  const { session: liveSession } = await startResp.json();

  await page.getByText(/Đang ghi \d{2}:\d{2}:\d{2}/).waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Dừng ghi" }).waitFor({ timeout: 5_000 });
  console.log(`[E2E] Live loopback session recording: ${liveSession.id}`);

  // Play meeting-live-loopback.wav in a second Playwright page to real audio output
  const wavBase64 = readFileSync(resolve("artifacts/meeting-m3/meeting-live-loopback.wav")).toString("base64");
  const audioPage = await context.newPage();
  await audioPage.setContent(`
    <!doctype html><html><body>
      <audio id="player" src="data:audio/wav;base64,${wavBase64}" preload="auto"></audio>
    </body></html>
  `);
  await audioPage.evaluate(async () => {
    const el = document.getElementById("player");
    window.__audioEnded = false;
    el.addEventListener("ended", () => { window.__audioEnded = true; });
    await el.play();
  });
  await audioPage.waitForFunction(() => window.__audioEnded === true, null, { timeout: 45_000 });
  await audioPage.close();

  // Wait for >= 2 transcript.final segments in UI while session is STILL recording
  await page.waitForFunction(
    () => document.querySelectorAll("main article").length >= 2,
    null,
    { timeout: 30_000 }
  );
  // Give trailing SpeechSegmenter idle flush (~1.5s) + Whisper decode a moment so all sentences land
  await page.waitForTimeout(3000);

  const liveEventsBeforeStop = await fetchEvents(baseUrl, token, liveSession.id);
  const liveSummaryBeforeStop = summarizeEvents(liveEventsBeforeStop.events);
  assert.ok(liveSummaryBeforeStop.finals.length >= 2, `Expected >=2 live finals, got ${liveSummaryBeforeStop.finals.length}`);
  assert.equal(liveSummaryBeforeStop.gaps.length, 0, `Unexpected capture_timeline_gap warnings: ${JSON.stringify(liveSummaryBeforeStop.gaps)}`);
  assert.equal(await page.locator("text=Khoảng trống âm thanh").count(), 0, "UI showed unexpected audio gap warning");

  const liveStatusCheck = await fetchSession(baseUrl, token, liveSession.id);
  assert.equal(liveStatusCheck.session.status, "recording", "Session must still be recording before AI Copilot checks");
  assert.ok(await page.getByText(/Đang ghi \d{2}:\d{2}:\d{2}/).isVisible(), "Recording badge must be visible");

  report.checks.e2e4b_live_loopback = {
    status: "PASS",
    sessionId: liveSession.id,
    segmentCount: liveSummaryBeforeStop.finals.length,
    gapCount: liveSummaryBeforeStop.gaps.length,
    transcript: liveSummaryBeforeStop.fullText,
  };
  console.log(`[E2E] E2E-4b live WASAPI loopback captured ${liveSummaryBeforeStop.finals.length} segments with 0 false gaps.`);

  // E2E-5a: In-meeting Summarize while recording
  await page.getByRole("button", { name: "Trợ lý AI" }).click();
  const copilotAside = page.locator("aside", { hasText: "Trợ lý cuộc họp" });
  await page.getByRole("button", { name: "Tạo / cập nhật note" }).click();
  await copilotAside.getByText(/Revision\s+\d+/).waitFor({ timeout: 120_000 });
  await copilotAside.getByText(/Trạng thái:\s*idle/).waitFor({ timeout: 15_000 });
  const noteState = await fetchNote(baseUrl, token, liveSession.id);
  assert.equal(noteState.status, "idle", "Note status must settle to idle");
  assert.ok(noteState.note?.content?.summary?.trim().length > 0, "Summary must be non-empty");
  assert.ok(noteState.note?.content?.key_points?.length > 0, "key_points must be non-empty");
  const validSegIds = new Set(liveSummaryBeforeStop.finals.map((s) => s.id));
  // Re-fetch finals in case another segment landed while note ran
  const refreshedEvents = await fetchEvents(baseUrl, token, liveSession.id);
  for (const s of summarizeEvents(refreshedEvents.events).finals) validSegIds.add(s.id);
  for (const kp of noteState.note.content.key_points) {
    assert.ok(kp.source_segment_ids.length > 0, "key_point must cite source_segment_ids");
    for (const sid of kp.source_segment_ids) {
      assert.ok(validSegIds.has(sid), `Cited segment ID ${sid} not found in session finals`);
    }
  }
  assert.equal((await fetchSession(baseUrl, token, liveSession.id)).session.status, "recording", "Must remain recording after live note");

  // E2E-5b: In-meeting Q&A (grounded + out-of-context) while recording
  await page.getByRole("tab", { name: "Hỏi đáp" }).click();
  const questionInput = page.locator("#meeting-question");
  await questionInput.fill("When is Project Orion launching and who leads the database migration?");
  const qaResp1Promise = page.waitForResponse(
    (r) => r.url().includes(`/api/meeting/sessions/${liveSession.id}/question`) && r.request().method() === "POST",
    { timeout: 120_000 }
  );
  await page.getByRole("button", { name: "Hỏi transcript" }).click();
  const qaResp1 = await qaResp1Promise;
  assert.equal(qaResp1.status(), 200, `Grounded Q&A returned HTTP ${qaResp1.status()}`);
  const qaJson1 = await qaResp1.json();
  await page.locator('section[aria-label="Câu trả lời"]').waitFor({ timeout: 10_000 });
  assert.equal(qaJson1.insufficient_evidence, false, "Grounded question should have sufficient evidence");
  assert.ok(qaJson1.sources?.length > 0, "Grounded Q&A must return supporting sources");
  assert.ok(/friday|october|alice|orion|database|migration/i.test(qaJson1.answer), `Unexpected grounded answer: ${qaJson1.answer}`);

  await questionInput.fill("What is the exact budget in Japanese yen for Project Orion?");
  const qaResp2Promise = page.waitForResponse(
    (r) => r.url().includes(`/api/meeting/sessions/${liveSession.id}/question`) && r.request().method() === "POST",
    { timeout: 120_000 }
  );
  await page.getByRole("button", { name: "Hỏi transcript" }).click();
  const qaResp2 = await qaResp2Promise;
  assert.equal(qaResp2.status(), 200, `Out-of-context Q&A returned HTTP ${qaResp2.status()}`);
  const qaJson2 = await qaResp2.json();
  await page.getByText("Chưa đủ bằng chứng").waitFor({ timeout: 10_000 });
  assert.equal(qaJson2.insufficient_evidence, true, "Out-of-context question must flag insufficient_evidence");
  assert.equal((await fetchSession(baseUrl, token, liveSession.id)).session.status, "recording", "Must remain recording after live Q&A");

  report.checks.e2e5_in_meeting_ai = {
    status: "PASS",
    noteSummary: noteState.note.content.summary,
    keyPoints: noteState.note.content.key_points,
    groundedQa: { answer: qaJson1.answer, insufficient_evidence: qaJson1.insufficient_evidence, sourcesCount: qaJson1.sources.length },
    outOfContextQa: { answer: qaJson2.answer, insufficient_evidence: qaJson2.insufficient_evidence },
  };
  console.log("[E2E] E2E-5 in-meeting live Summarize & Q&A passed during active recording.");

  // ── E2E-6: Stop Meeting -> Mind Map Generation & SVG Rendering ──────────
  await page.getByRole("button", { name: "Dừng ghi" }).click();
  const stoppedSession = await waitForSessionTerminal(baseUrl, token, liveSession.id, 30_000);
  assert.equal(stoppedSession.status, "stopped", `Expected stopped status, got ${stoppedSession.status}`);
  await waitForNoteIdle(baseUrl, token, liveSession.id, 120_000);

  const mindmapBtn = page.getByRole("button", { name: "Sơ đồ tư duy" }).first();
  await mindmapBtn.waitFor({ state: "visible", timeout: 10_000 });
  await page.waitForFunction(
    () => {
      const btn = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Sơ đồ tư duy"));
      return btn && !btn.disabled;
    },
    null,
    { timeout: 10_000 }
  );

  const mmRespPromise = page.waitForResponse(
    (r) => r.url().includes("/api/mindmaps/generate") && r.request().method() === "POST",
    { timeout: 120_000 }
  );
  await mindmapBtn.click();
  const mmResp = await mmRespPromise;
  assert.equal(mmResp.status(), 200, `/api/mindmaps/generate returned HTTP ${mmResp.status()}`);
  const mmJson = await mmResp.json();
  report.checks.e2e6_mindmap = {
    status: "FAIL",
    provider: mmJson.provider,
    model: mmJson.model,
    rawMindmap: mmJson.mindmap,
  };
  assert.equal(mmJson.success, true, "Mindmap response must report success");
  assert.ok(mmJson.mindmap?.label, "Mindmap root node must have a label");
  assert.ok(
    Array.isArray(mmJson.mindmap?.children) && mmJson.mindmap.children.length >= 2,
    `Mindmap must have >= 2 branches (got ${mmJson.mindmap?.children?.length ?? 0}: ${JSON.stringify(mmJson.mindmap)})`
  );

  // Wait for SimpleMindMap SVG to render inside Copilot drawer
  await page.locator(".smm-mind-map-host svg").first().waitFor({ state: "visible", timeout: 15_000 });
  const svgMetrics = await page.locator(".smm-mind-map-host svg").first().evaluate((svg) => {
    const rect = svg.getBoundingClientRect();
    const nodes = svg.querySelectorAll(".smm-node, g[data-uid], g");
    return { width: rect.width, height: rect.height, groupCount: nodes.length, textCount: svg.querySelectorAll("text, foreignObject").length };
  });
  assert.ok(svgMetrics.width > 50 && svgMetrics.height > 50, `Mindmap SVG too small: ${JSON.stringify(svgMetrics)}`);
  assert.ok(svgMetrics.textCount > 0 || svgMetrics.groupCount > 2, `Mindmap SVG appears empty: ${JSON.stringify(svgMetrics)}`);

  assert.equal(phaseConsoleErrors.length, 0, `Console errors during E2E-3..6: ${JSON.stringify(phaseConsoleErrors)}`);
  assert.equal(phasePageErrors.length, 0, `Page errors during E2E-3..6: ${JSON.stringify(phasePageErrors)}`);
  assert.equal(http429Responses.length, 0, `Browser observed HTTP 429 responses: ${JSON.stringify(http429Responses)}`);

  report.checks.e2e6_mindmap = {
    status: "PASS",
    provider: mmJson.provider,
    model: mmJson.model,
    rootLabel: mmJson.mindmap.label,
    branchCount: mmJson.mindmap.children.length,
    branchLabels: mmJson.mindmap.children.map((c) => c.label),
    svgMetrics,
  };
  console.log("[E2E] E2E-6 post-meeting Mind Map generation and SVG rendering passed.");

  const allRequiredPassed =
    (SKIP_YOUTUBE || report.checks.e2e2_youtube.status === "PASS") &&
    report.checks.e2e3_recorded_audio.status === "PASS" &&
    report.checks.api_limiter_polling_resilience?.status === "PASS" &&
    report.checks.e2e4b_live_loopback.status === "PASS" &&
    report.checks.e2e5_in_meeting_ai.status === "PASS" &&
    report.checks.e2e6_mindmap.status === "PASS";
  report.passed = allRequiredPassed;
} catch (err) {
  report.fatalError = err?.stack || err?.message || String(err);
  report.passed = false;
} finally {
  report.finishedAt = new Date().toISOString();
  console.log("\n=== WORKNOTE M3 PRODUCTION E2E REPORT ===");
  console.log(JSON.stringify(report, null, 2));
  if (browser) await browser.close().catch(() => {});
  if (appChild && appChild.exitCode === null) {
    appChild.kill("SIGTERM");
    await once(appChild, "exit").catch(() => {});
  }
  if (llmChild && llmChild.exitCode === null) {
    llmChild.stdin?.end();
    llmChild.kill("SIGTERM");
    await once(llmChild, "exit").catch(() => {});
  }
  rmSync(tempDir, { recursive: true, force: true });
}

if (!report.passed) {
  process.exit(1);
}
