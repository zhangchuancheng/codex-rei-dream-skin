import assert from "node:assert/strict";
import vm from "node:vm";
import { prepareTheme, installEarlyTheme } from "./early-theme.mjs";

const actualSocket = globalThis.WebSocket;
const fixture = { theme: { id: "fixture" }, revision: "fixture-revision", payload: "window.payloadRan = true;" };
let mode = "ready", calls = [], sockets = [];
const app = { targetId: "app", type: "page", url: "app://-/index.html" };
const external = { targetId: "external", type: "page", url: "https://example.invalid/" };
const pet = { targetId: "pet", type: "page", url: "app://-/index.html?initialRoute=%2Favatar-overlay" };
const existing = { targetId: "existing", type: "page", url: "app://-/index.html" };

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
    calls.push(request);
    queueMicrotask(() => {
      if (this.readyState !== 1) return;
      let result = {};
      if (request.method === "Target.setAutoAttach" && request.params.autoAttach) {
        for (const targetInfo of [app, external, pet]) this.receive({ method: "Target.attachedToTarget",
          params: { sessionId: targetInfo.targetId, targetInfo, waitingForDebugger: true } });
      }
      if (request.method === "Target.getTargets") result = { targetInfos: [app, external, pet, existing] };
      if (request.method === "Target.attachToTarget") result = { sessionId: "existing" };
      if (request.method === "Page.addScriptToEvaluateOnNewDocument") {
        if (mode === "registration-fails") {
          this.receive({ id: request.id, error: { message: "Fixture registration failed", code: -32000 } });
          return;
        }
        result = { identifier: `${request.sessionId}-script` };
      }
      if (request.method === "Runtime.evaluate") {
        const readiness = request.params.expression.startsWith("(() => {\n    const root = document.documentElement;");
        result = { result: { value: readiness ? {
          pass: mode === "ready", installed: true, themeId: fixture.theme.id,
          revision: fixture.revision, artReady: true, stylePresent: true,
          startupTrace: { rafFrames: 10, attachedAfterFirstPaint: false }
        } : true } };
      }
      this.receive({ id: request.id, result });
    });
  }
  close() { this.readyState = 3; this.dispatchEvent(new Event("close")); }
}

function reset(nextMode) { mode = nextMode; calls = []; sockets = []; }
function assertReleased() {
  for (const sessionId of ["app", "external", "pet", "existing"]) {
    assert(calls.some((call) => call.method === "Runtime.runIfWaitingForDebugger" && call.sessionId === sessionId), `${sessionId} was not released`);
  }
  assert(calls.some((call) => call.method === "Target.setAutoAttach" && call.params.autoAttach === false));
  assert(sockets.every((socket) => socket.readyState === 3));
}

try {
  globalThis.WebSocket = MockSocket;
  await assert.rejects(installEarlyTheme({ port: 9335, browserId: "../escape", loaded: fixture }), /Invalid loopback/);
  await assert.rejects(installEarlyTheme({ port: 9335, browserId: 1, loaded: fixture }), /Invalid loopback/);
  reset("ready");
  const theme = await installEarlyTheme({ port: 9335, browserId: "test-browser", loaded: fixture, timeoutMs: 500 });
  assert.equal(theme.verification.preDisplayReadiness, true);
  assert.equal((await theme.readVerification()).startupTrace.rafFrames, 10);
  const registered = calls.filter((call) => call.method === "Page.addScriptToEvaluateOnNewDocument");
  assert.deepEqual(registered.map((call) => call.sessionId).sort(), ["app", "existing"]);
  for (const location of [
    { protocol: "https:", pathname: "/", search: "" },
    { protocol: "app:", pathname: "/index.html", search: "?initialRoute=%2Favatar-overlay%2Fpet" },
    { protocol: "app:", pathname: "/avatar-overlay-composition-surface.html", search: "" },
  ]) {
    const context = { location, URLSearchParams, window: {} };
    vm.runInNewContext(registered[0].params.source, context);
    assert.equal(context.window.payloadRan, undefined);
  }
  await theme.close();
  await theme.close();
  assertReleased();
  reset("registration-fails");
  await assert.rejects(installEarlyTheme({ port: 9335, browserId: "test-browser", loaded: fixture, timeoutMs: 250 }), /timed out/);
  assertReleased();
  reset("never-ready");
  await assert.rejects(installEarlyTheme({ port: 9335, browserId: "test-browser", loaded: fixture, timeoutMs: 250 }), /timed out/);
  assertReleased();
  const prepared = await prepareTheme(new URL("../../active-theme", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
  assert.equal(prepared.theme.id, "rei-crimson-ice-v2");
  assert(prepared.payload.length > 1000 && prepared.revision);
  console.log("PASS: identity validation, existing/new targets, external/pet guards, release on success/error/timeout, actual saved theme preparation");
} finally { globalThis.WebSocket = actualSocket; }
