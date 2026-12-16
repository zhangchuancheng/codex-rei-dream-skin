import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { prepareTheme, installEarlyTheme } from "./early-theme.mjs";

const actualSocket = globalThis.WebSocket;
const fixture = { theme: { id: "fixture" }, revision: "fixture-revision", payload: "window.payloadRan = true;" };
const app = { targetId: "app", type: "page", url: "app://-/index.html" };
const external = { targetId: "external", type: "page", url: "https://example.invalid/" };
const pet = { targetId: "pet", type: "page", url: "app://-/index.html?initialRoute=%2Favatar-overlay" };
const existing = { targetId: "existing", type: "page", url: "app://-/index.html" };
let mode = "ready", calls = [], sockets = [], attempts = new Map(), applied = new Set();

class MockSocket extends EventTarget {
  static OPEN = 1;
  readyState = 0;
  constructor(url) {
    super();
    assert.equal(url, "ws://127.0.0.1:9335/devtools/browser/test-browser");
    sockets.push(this);
    queueMicrotask(() => { this.readyState = 1; this.dispatchEvent(new Event("open")); });
  }
  receive(data) { this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(data) })); }
  send(raw) {
    const request = JSON.parse(raw);
    calls.push({ ...request, observedAt: Date.now() });
    const key = `${request.sessionId}:${request.method}`;
    const count = (attempts.get(key) || 0) + 1;
    attempts.set(key, count);
    queueMicrotask(() => {
      if (this.readyState !== 1) return;
      let result = {};
      if (request.method === "Target.setDiscoverTargets" && mode === "discovery-fails") {
        this.receive({ id: request.id, error: { message: "Fixture discovery failed", code: -32000 } });
        return;
      }
      if (request.method === "Runtime.runIfWaitingForDebugger" && mode === "resume-fails") {
        this.receive({ id: request.id, error: { message: "Fixture resume failed", code: -32000 } });
        return;
      }
      if (request.method === "Target.setAutoAttach" && request.params.autoAttach) {
        for (const targetInfo of [app, external, pet]) this.receive({ method: "Target.attachedToTarget",
          params: { sessionId: targetInfo.targetId, targetInfo, waitingForDebugger: request.params.waitForDebuggerOnStart } });
      }
      if (request.method === "Target.getTargets") result = { targetInfos: [app, external, pet, existing] };
      if (request.method === "Target.attachToTarget") result = { sessionId: "existing" };
      if (request.method === "Page.addScriptToEvaluateOnNewDocument") {
        if (mode === "registration-fails" || (mode === "transient-registration" && count === 1)) {
          this.receive({ id: request.id, error: { message: "Fixture registration failed", code: -32000 } });
          return;
        }
        result = { identifier: `${request.sessionId}-script` };
      }
      if (request.method === "Runtime.evaluate") {
        const readiness = request.params.expression.startsWith("(() => {\n    const root = document.documentElement;");
        if (!readiness) {
          const applyKey = `${request.sessionId}:apply`;
          const applyCount = (attempts.get(applyKey) || 0) + 1;
          attempts.set(applyKey, applyCount);
          if (mode === "evaluation-fails" || (mode === "transient-evaluation" && applyCount === 1)) {
            this.receive({ id: request.id, result: { exceptionDetails: { text: "Fixture evaluation failed" } } });
            return;
          }
          applied.add(request.sessionId);
        }
        const pass = mode !== "never-ready" && applied.has(request.sessionId);
        result = { result: { value: readiness ? {
          pass, installed: applied.has(request.sessionId), themeId: fixture.theme.id,
          revision: fixture.revision, expectedThemeId: fixture.theme.id, expectedRevision: fixture.revision,
          artReady: mode !== "never-ready", stylePresent: true, codexSurface: true,
          viewport: { width: 800, height: 600 },
          failedChecks: pass ? [] : mode === "never-ready" ? ["artReady"] : ["installed"],
          startupTrace: { rafFrames: 10, attachedAfterFirstPaint: false }
        } : true } };
      }
      if (mode === "late-readiness" && request.method === "Runtime.evaluate" &&
          request.params.expression.startsWith("(() => {\n    const root = document.documentElement;")) {
        setTimeout(() => this.receive({ id: request.id, result }), 350);
      } else if (mode === "late-readiness" && request.method === "Runtime.runIfWaitingForDebugger" && count > 1) {
        // Keep cleanup pending long enough for a post-deadline readiness reply.
        setTimeout(() => this.receive({ id: request.id, result }), 300);
      } else this.receive({ id: request.id, result });
    });
  }
  close() { this.readyState = 3; this.dispatchEvent(new Event("close")); }
}

function reset(nextMode) {
  mode = nextMode; calls = []; sockets = []; attempts = new Map(); applied = new Set();
}
function start(options = {}) {
  return installEarlyTheme({ port: 9335, browserId: "test-browser", loaded: fixture, timeoutMs: 1500, ...options });
}
function assertReleased(sessionIds = ["app", "external", "pet", "existing"]) {
  for (const sessionId of sessionIds) {
    assert(calls.some((call) => call.method === "Runtime.runIfWaitingForDebugger" && call.sessionId === sessionId), `${sessionId} was not released`);
    assert(calls.some((call) => call.method === "Target.detachFromTarget" && call.params.sessionId === sessionId), `${sessionId} was not detached`);
  }
  if (sessionIds.length) assert(calls.some((call) => call.method === "Target.setAutoAttach" && call.params.autoAttach === false));
  const registered = calls.filter((call) => call.method === "Page.addScriptToEvaluateOnNewDocument" && mode !== "registration-fails");
  for (const sessionId of new Set(registered.map((call) => call.sessionId))) {
    assert(calls.some((call) => call.method === "Page.removeScriptToEvaluateOnNewDocument" && call.sessionId === sessionId));
  }
  assert(sockets.every((socket) => socket.readyState === 3));
}
function assertThrottled(method, predicate = () => true) {
  for (const sessionId of ["app", "existing"]) {
    const retries = calls.filter((call) => call.sessionId === sessionId && call.method === method && predicate(call));
    assert(retries.length >= 2, `${sessionId}: expected a retry`);
    for (let index = 1; index < retries.length; index++) {
      assert(retries[index].observedAt - retries[index - 1].observedAt >= 450, "retry was not throttled");
    }
  }
}

try {
  globalThis.WebSocket = MockSocket;
  await assert.rejects(start({ browserId: "../escape" }), /Invalid loopback/);
  await assert.rejects(start({ browserId: 1 }), /Invalid loopback/);
  await assert.rejects(start({ waitForDebuggerOnStart: "false" }), /debugger option/);
  await assert.rejects(start({ bootstrapTimeoutMs: 0 }), /bootstrap timeout/);
  assert.equal(sockets.length, 0);

  reset("ready");
  const theme = await start({ timeoutMs: 500 });
  assert.equal(theme.verification.preDisplayReadiness, true);
  assert.equal((await theme.readVerification()).startupTrace.rafFrames, 10);
  assert(!calls.some((call) => call.method === "Page.enable"));
  assert.equal(calls.find((call) => call.method === "Target.setAutoAttach").params.waitForDebuggerOnStart, true);
  const registered = calls.filter((call) => call.method === "Page.addScriptToEvaluateOnNewDocument");
  assert.deepEqual(registered.map((call) => call.sessionId).sort(), ["app", "existing"]);
  assert(registered[0].params.source.includes("state.stop(), 500)"));
  for (const sessionId of ["app", "existing"]) {
    const own = calls.filter((call) => call.sessionId === sessionId);
    assert.equal(own[0].method, "Page.addScriptToEvaluateOnNewDocument");
    assert.equal(own[1].method, "Runtime.runIfWaitingForDebugger");
  }
  for (const location of [
    { protocol: "https:", pathname: "/", search: "" },
    { protocol: "app:", pathname: "/index.html", search: "?initialRoute=%2Favatar-overlay%2Fpet" },
    { protocol: "app:", pathname: "/avatar-overlay-composition-surface.html", search: "" },
  ]) {
    const context = { location, URLSearchParams, window: {} };
    vm.runInNewContext(registered[0].params.source, context);
    assert.equal(context.window.payloadRan, undefined);
  }

  // Execute the real readiness predicate, so the mock cannot conceal a relaxed check.
  const readinessSource = calls.find((call) => call.method === "Runtime.evaluate" && call.params.expression.startsWith("(() => {\n    const root = document.documentElement;")).params.expression;
  const styleNode = {}, attributes = { "data-dream-skin": "active", "data-dream-art-ready": "true" };
  const runtime = { themeId: fixture.theme.id, revision: fixture.revision, styleMode: "style", styleNode };
  let hasSurface = true, hasStyle = true;
  const readinessContext = {
    location: { protocol: "app:", pathname: "/index.html", search: "" }, URLSearchParams,
    window: { __CODEX_DREAM_SKIN_STATE__: runtime }, innerWidth: 800, innerHeight: 600,
    document: {
      documentElement: { getAttribute: (name) => attributes[name] }, visibilityState: "visible",
      querySelector: () => hasSurface ? {} : null, getElementById: () => hasStyle ? styleNode : null
    }
  };
  assert.equal(vm.runInNewContext(readinessSource, readinessContext).pass, true);
  for (const [field, breakCheck, restore] of [
    ["installed", () => { attributes["data-dream-skin"] = "inactive"; }, () => { attributes["data-dream-skin"] = "active"; }],
    ["themeId", () => { runtime.themeId = "other"; }, () => { runtime.themeId = fixture.theme.id; }],
    ["revision", () => { runtime.revision = "other"; }, () => { runtime.revision = fixture.revision; }],
    ["stylePresent", () => { hasStyle = false; }, () => { hasStyle = true; }],
    ["artReady", () => { attributes["data-dream-art-ready"] = "false"; }, () => { attributes["data-dream-art-ready"] = "true"; }],
    ["codexSurface", () => { hasSurface = false; }, () => { hasSurface = true; }],
    ["viewport", () => { readinessContext.innerWidth = 200; }, () => { readinessContext.innerWidth = 800; }],
  ]) {
    breakCheck();
    const result = vm.runInNewContext(readinessSource, readinessContext);
    assert.equal(result.pass, false);
    assert(result.failedChecks.includes(field));
    restore();
  }
  await theme.close();
  await theme.close();
  assertReleased();

  reset("ready");
  const recovery = await start({ waitForDebuggerOnStart: false, bootstrapTimeoutMs: 60000 });
  assert.equal(calls.find((call) => call.method === "Target.setAutoAttach").params.waitForDebuggerOnStart, false);
  const recoverySource = calls.find((call) => call.method === "Page.addScriptToEvaluateOnNewDocument").params.source;
  assert(recoverySource.includes("state.stop(), 60000)"));
  const timers = [];
  let surfaceExists = false;
  const bootstrapContext = {
    location: { protocol: "app:", pathname: "/index.html", search: "" }, URLSearchParams, window: {},
    performance: { now: () => 0, getEntriesByType: () => [] },
    MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setTimeout: (callback, ms) => { timers.push({ callback, ms }); return timers.length; }, clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    document: {
      documentElement: { getAttribute: () => null }, visibilityState: "visible",
      querySelector: () => surfaceExists ? {} : null, addEventListener() {}, removeEventListener() {}
    }
  };
  vm.runInNewContext(recoverySource, bootstrapContext);
  assert.equal(bootstrapContext.window.payloadRan, undefined);
  timers.find((timer) => timer.ms === 60000).callback();
  assert.equal(bootstrapContext.window.__CODEX_DREAM_SKIN_DIRECT_BOOTSTRAP__.stopped, true);
  surfaceExists = true;
  vm.runInNewContext(recoverySource, bootstrapContext);
  assert.equal(bootstrapContext.window.payloadRan, true);
  await recovery.close();
  assertReleased();

  reset("transient-registration");
  const registrationRecovery = await start();
  assert.equal(registrationRecovery.verification.pass, true);
  assertThrottled("Page.addScriptToEvaluateOnNewDocument");
  await registrationRecovery.close();
  assertReleased();

  reset("transient-evaluation");
  const evaluationRecovery = await start();
  assert.equal(evaluationRecovery.verification.pass, true);
  assertThrottled("Runtime.evaluate", (call) => call.params.expression.includes("const key = \"__CODEX_DREAM_SKIN_DIRECT_BOOTSTRAP__\""));
  assert.equal(calls.filter((call) => call.method === "Page.addScriptToEvaluateOnNewDocument").length, 2);
  await evaluationRecovery.close();
  assertReleased();

  for (const failureMode of ["registration-fails", "evaluation-fails", "never-ready"]) {
    reset(failureMode);
    const events = [];
    await assert.rejects(start({ timeoutMs: 850, onEvent: (event) => events.push(event) }), (error) => {
      assert.match(error.message, /timed out/);
      assert.equal(error.code, "EARLY_THEME_TIMEOUT");
      const diagnostics = error.diagnostics;
      assert.equal(diagnostics.targets.length, 2);
      assert(diagnostics.targets.every((target) => target.resumed));
      assert(diagnostics.targets.every((target) => target.failedChecks.length > 0));
      if (failureMode === "never-ready") {
        assert(diagnostics.targets.every((target) => target.lastReadiness.artReady === false));
        assert(diagnostics.targets.every((target) => target.failedChecks.includes("artReady")));
      } else {
        assert.match(diagnostics.lastCdpError.error, /Fixture/);
        assert(diagnostics.targets.every((target) => target.lastError));
      }
      return true;
    });
    assert(events.some((event) => event.type === "theme-readiness-timeout"));
    assertReleased();
  }

  reset("discovery-fails");
  await assert.rejects(start(), (error) => {
    assert.match(error.message, /Fixture discovery failed/);
    assert.equal(error.diagnostics.lastCdpError.method, "Target.setDiscoverTargets");
    return true;
  });
  assertReleased([]);

  reset("resume-fails");
  await assert.rejects(start({ timeoutMs: 350 }), /timed out/);
  assert(!calls.some((call) => call.method === "Runtime.evaluate"), "must not evaluate an unreleased renderer");
  assertReleased();

  reset("late-readiness");
  await assert.rejects(start({ timeoutMs: 250 }), (error) => {
    assert.equal(error.code, "EARLY_THEME_TIMEOUT");
    return true;
  });
  assertReleased();

  const themeDir = fileURLToPath(new URL("../../active-theme", import.meta.url));
  const savedTheme = JSON.parse((await fs.readFile(new URL("../../active-theme/theme.json", import.meta.url), "utf8")).replace(/^\uFEFF/, ""));
  const prepared = await prepareTheme(themeDir);
  assert.equal(prepared.theme.id, savedTheme.id);
  assert(prepared.payload.length > 1000 && prepared.revision);
  console.log("PASS: identity/options, paused-renderer release, external/pet guards, strict readiness predicates, configurable/re-armed bootstrap, throttled transient registration/evaluation retries, timeout diagnostics and cleanup, saved theme preparation");
} finally { globalThis.WebSocket = actualSocket; }
