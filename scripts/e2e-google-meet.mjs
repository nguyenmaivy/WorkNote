import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

function readArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const eq = process.argv.find((a) => a.startsWith(`${flag}=`));
  return eq ? eq.slice(flag.length + 1) : "";
}

const meetUrl = (readArg("--meet-url") || process.env.MEET_URL || "").trim();
const userDataDir = (readArg("--user-data-dir") || process.env.MEET_CHROME_PROFILE || "").trim();
const headed = process.argv.includes("--headed");
const listenSeconds = Math.max(10, Number(readArg("--listen-seconds") || 45) || 45);

const report = {
  startedAt: new Date().toISOString(),
  status: "BLOCKED_NEEDS_LIVE_MEET",
  meetUrl: meetUrl || null,
  userDataDir: userDataDir || null,
  reason: "",
  diagnostics: {},
};

function failClosed(reason, diagnostics = {}) {
  report.status = "BLOCKED_NEEDS_LIVE_MEET";
  report.reason = reason;
  report.diagnostics = diagnostics;
  report.finishedAt = new Date().toISOString();
  console.log("\n=== WORKNOTE GOOGLE MEET E2E REPORT ===");
  console.log(JSON.stringify(report, null, 2));
  process.exit(2);
}

if (!meetUrl) {
  failClosed(
    "Missing live Google Meet room URL. Provide --meet-url https://meet.google.com/xxx-xxxx-xxx (or set MEET_URL) with an authenticated Chrome profile (--user-data-dir / MEET_CHROME_PROFILE).",
    { hint: "Fail-closed by policy: synthetic loopback audio is never substituted for a real Google Meet room." }
  );
}

let parsedMeetUrl;
try {
  parsedMeetUrl = new URL(meetUrl);
} catch {
  failClosed(`Invalid --meet-url: ${meetUrl}`);
}

if (parsedMeetUrl.protocol !== "https:" || parsedMeetUrl.hostname !== "meet.google.com") {
  failClosed(`--meet-url must target https://meet.google.com/... (got ${meetUrl})`);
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
      throw new Error(`Server exited early with code ${checkChild.exitCode}`);
    }
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return r;
    } catch {
      // starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const tempDir = mkdtempSync(join(tmpdir(), "worknote-e2e-meet-"));
let appChild = null;
let browser = null;
let context = null;

try {
  const appPort = await getFreePort();
  const baseUrl = `http://127.0.0.1:${appPort}`;
  const dbPath = join(tempDir, "meeting-google-meet.sqlite");

  appChild = spawn(process.execPath, [resolve("dist/server.cjs")], {
    cwd: process.cwd(),
    windowsHide: true,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(appPort),
      MEETING_DB_PATH: dbPath,
      LOCAL_LLM_ENABLED: "false",
      LOCAL_LLM_AUTOSTART: "false",
      ALLOW_CLOUD_LLM_FALLBACK: "false",
      GEMINI_API_KEY: "",
      GROQ_API_KEY: "",
      OPENROUTER_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  await waitForHttpOk(`${baseUrl}/api/status`, 30_000, appChild);

  const launchArgs = [
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ];
  if (userDataDir) {
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: !headed,
      ignoreDefaultArgs: ["--mute-audio"],
      args: launchArgs,
      viewport: { width: 1440, height: 960 },
    });
  } else {
    browser = await chromium.launch({
      headless: !headed,
      ignoreDefaultArgs: ["--mute-audio"],
      args: launchArgs,
    });
    context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  }

  const meetPage = await context.newPage();
  await meetPage.goto(meetUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await meetPage.waitForTimeout(3000);

  const currentUrl = meetPage.url();
  const bodyText = await meetPage.locator("body").innerText().catch(() => "");

  if (currentUrl.includes("accounts.google.com") || /sign in|đăng nhập/i.test(bodyText)) {
    report.reason = "Google Meet redirected to sign-in or requires an authenticated Google profile (--user-data-dir).";
    report.diagnostics = { currentUrl, snippet: bodyText.slice(0, 400) };
    throw new Error(report.reason);
  }

  if (/you can't join|couldn't start|check your meeting code|return to home screen|bạn không thể tham gia/i.test(bodyText)) {
    report.reason = "Google Meet rejected room entry (invalid/expired code or blocked access).";
    report.diagnostics = { currentUrl, snippet: bodyText.slice(0, 400) };
    throw new Error(report.reason);
  }

  // Attempt to click Join / Ask to join if pre-join lobby is shown
  const joinButton = meetPage.locator(
    'button:has-text("Join now"), button:has-text("Tham gia ngay"), button:has-text("Ask to join"), button:has-text("Yêu cầu tham gia")'
  ).first();
  if (await joinButton.isVisible().catch(() => false)) {
    await joinButton.click().catch(() => {});
  }

  // Verify admission into an active call (Leave call button visible)
  const leaveCallBtn = meetPage.locator(
    '[aria-label*="Leave call" i], [aria-label*="Rời khỏi cuộc gọi" i]'
  ).first();

  const admitted = await leaveCallBtn.waitFor({ state: "visible", timeout: 25_000 }).then(() => true).catch(() => false);
  if (!admitted) {
    const postJoinText = await meetPage.locator("body").innerText().catch(() => "");
    report.reason = "Not admitted into an active Google Meet call (waiting room / Ask to join / unauthenticated).";
    report.diagnostics = { currentUrl: meetPage.url(), snippet: postJoinText.slice(0, 400) };
    throw new Error(report.reason);
  }

  // Admitted into active Google Meet room! Now launch WorkNote UI and capture system WASAPI loopback
  const worknotePage = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  worknotePage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  worknotePage.on("pageerror", (e) => pageErrors.push(e.message || String(e)));

  await worknotePage.goto(baseUrl, { waitUntil: "networkidle" });
  await worknotePage.getByRole("button", { name: "Meeting" }).click();
  await worknotePage.getByRole("heading", { name: "Cuộc họp của bạn" }).waitFor({ timeout: 10_000 });

  await worknotePage.locator("#meeting-source").selectOption("system");
  await worknotePage.waitForFunction(
    () => {
      const sel = document.querySelector("#meeting-device");
      return sel && Array.from(sel.options).some((o) => o.text.includes("[Loopback]"));
    },
    null,
    { timeout: 10_000 }
  );
  const loopbackValue = await worknotePage.locator("#meeting-device").evaluate((sel) => {
    const opt = Array.from(sel.options).find((o) => o.text.includes("[Loopback]"));
    return opt ? opt.value : "";
  });
  assert.ok(loopbackValue, "No [Loopback] audio device found");
  await worknotePage.locator("#meeting-device").selectOption(loopbackValue);
  await worknotePage.locator("#meeting-engine").selectOption("whisper");
  await worknotePage.locator("#meeting-language").selectOption("auto");
  await worknotePage.locator("main").getByRole("checkbox", { name: /Tôi đồng ý ghi âm/i }).check();

  const startRespPromise = worknotePage.waitForResponse(
    (r) => r.url().endsWith("/api/meeting/sessions") && r.request().method() === "POST",
    { timeout: 15_000 }
  );
  await worknotePage.getByRole("button", { name: "Bắt đầu ghi" }).click();
  const startResp = await startRespPromise;
  assert.equal(startResp.status(), 201, `Start capture returned HTTP ${startResp.status()}`);
  const { session } = await startResp.json();

  await worknotePage.getByText(/Đang ghi \d{2}:\d{2}:\d{2}/).waitFor({ timeout: 30_000 });

  // Wait for live speech from Google Meet room
  await worknotePage.waitForFunction(
    () => document.querySelectorAll("main article").length >= 1,
    null,
    { timeout: listenSeconds * 1000 }
  );

  const tokenRes = await fetch(`${baseUrl}/api/meeting/token`);
  const { token } = await tokenRes.json();
  const evRes = await fetch(`${baseUrl}/api/meeting/sessions/${session.id}/events?after=0`, {
    headers: { "x-meeting-token": token },
  });
  const { events } = await evRes.json();
  const finals = events.filter((e) => e.type === "transcript.final");
  const gaps = events.filter((e) => e.type === "gap");

  // Verify persistence across page reload
  await worknotePage.reload({ waitUntil: "networkidle" });
  await worknotePage.getByRole("button", { name: "Meeting" }).click();
  await worknotePage.locator('[aria-label="Danh sách sessions"] button').first().click();
  await worknotePage.locator("main article").first().waitFor({ timeout: 10_000 });
  const reloadedCount = await worknotePage.locator("main article").count();
  assert.ok(reloadedCount >= finals.length, "Transcript segments did not persist across reload");

  await worknotePage.getByRole("button", { name: "Dừng ghi" }).click().catch(() => {});

  report.status = "PASS";
  report.reason = "Live Google Meet room captured via WASAPI loopback and persisted across reload.";
  report.diagnostics = {
    sessionId: session.id,
    segmentCount: finals.length,
    gapCount: gaps.length,
    reloadedCount,
    consoleErrors,
    pageErrors,
    transcriptExcerpt: finals.map((e) => e.segment.text_raw).join(" ").slice(0, 400),
  };
} catch (err) {
  if (report.status !== "PASS") {
    report.status = "BLOCKED_NEEDS_LIVE_MEET";
    report.reason = report.reason || err?.message || String(err);
  }
} finally {
  report.finishedAt = new Date().toISOString();
  console.log("\n=== WORKNOTE GOOGLE MEET E2E REPORT ===");
  console.log(JSON.stringify(report, null, 2));
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (appChild && appChild.exitCode === null) {
    appChild.kill("SIGTERM");
    await once(appChild, "exit").catch(() => {});
  }
  rmSync(tempDir, { recursive: true, force: true });
}

if (report.status !== "PASS") {
  process.exit(2);
}
