import { loadPayload } from "../../engine/scripts/injector.mjs";
import fs from "node:fs/promises";

const contract = JSON.parse(await fs.readFile(new URL("../../engine/assets/selectors.json", import.meta.url), "utf8"));
const selectors = new Map(contract.selectors.map(({ key, selector }) => [key, selector]));
const selector = (key) => {
  if (!selectors.has(key)) throw new Error(`Missing Dream Skin selector: ${key}`);
  return JSON.stringify(selectors.get(key));
};
const idPattern = /^[A-Za-z0-9._-]{1,200}$/;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isPetUrl(value) {
  try {
    const url = new URL(value);
    const route = url.searchParams.get("initialRoute") || "";
    return url.pathname.endsWith("/avatar-overlay-composition-surface.html") ||
      route === "/avatar-overlay" || route.startsWith("/avatar-overlay/");
  } catch { return false; }
}

function mayInstall(target) {
  return target?.type === "page" && !isPetUrl(target.url) &&
    (!target.url || target.url === "about:blank" || target.url.startsWith("app://"));
}

const surfaceExpression = `(() => {
  if (location.protocol !== "app:") return false;
  const route = new URLSearchParams(location.search).get("initialRoute") || "";
  if (location.pathname.endsWith("/avatar-overlay-composition-surface.html") ||
      route === "/avatar-overlay" || route.startsWith("/avatar-overlay/")) return false;
  const shell = document.querySelector(${selector("shell-main")});
  const sidebar = document.querySelector(${selector("left-panel")});
  const home = document.querySelector(${selector("home-route")});
  const settings = document.querySelector(${selector("settings-panel")}) ||
    document.querySelector(${selector("appearance-radio")}) ||
    document.querySelector('[data-testid="theme-preview"]');
  const main = document.querySelector('main, [role="main"]');
  const input = document.querySelector('textarea, [contenteditable="true"], [role="textbox"]');
  const branded = document.querySelector('[data-testid="app-shell-header-context-menu-surface"]');
  return Boolean((shell && sidebar) || home || settings || (main && input && branded));
})()`;

function earlySource(loaded, bootstrapTimeoutMs = 20000) {
  return `(() => {
    if (location.protocol !== "app:") return;
    const route = new URLSearchParams(location.search).get("initialRoute") || "";
    if (location.pathname.endsWith("/avatar-overlay-composition-surface.html") ||
        route === "/avatar-overlay" || route.startsWith("/avatar-overlay/")) return;
    const key = "__CODEX_DREAM_SKIN_DIRECT_BOOTSTRAP__";
    const revision = ${JSON.stringify(loaded.revision)};
    const traceKey = "__CODEX_DREAM_SKIN_DIRECT_STARTUP__";
    if (!window[traceKey] || window[traceKey].revision !== revision) {
      const paints = performance.getEntriesByType("paint");
      const trace = {
        revision, scriptAt: performance.now(),
        attachedAfterFirstPaint: paints.length > 0,
        firstPaintAt: paints.find((entry) => entry.name === "first-paint")?.startTime ?? null,
        firstContentfulPaintAt: paints.find((entry) => entry.name === "first-contentful-paint")?.startTime ?? null,
        firstSurfaceAt: null, firstSkinAt: null, firstArtReadyAt: null,
        rafFrames: 0, appSurfaceFrames: 0, unskinnedSurfaceFrames: 0,
        wallpaperNotReadySurfaceFrames: 0, visibleAppSurfaceFrames: 0,
        visibleUnskinnedSurfaceFrames: 0, visibleWallpaperNotReadySurfaceFrames: 0,
        finished: false, finishReason: null
      };
      window[traceKey] = trace;
      let paintObserver, frame, traceTimer;
      const sample = () => {
        const root = document.documentElement;
        const runtime = window.__CODEX_DREAM_SKIN_STATE__;
        const surface = ${surfaceExpression};
        const skin = root?.getAttribute("data-dream-skin") === "active" && runtime?.revision === revision;
        const art = skin && root?.getAttribute("data-dream-art-ready") === "true";
        const at = performance.now();
        if (surface && trace.firstSurfaceAt === null) trace.firstSurfaceAt = at;
        if (skin && trace.firstSkinAt === null) trace.firstSkinAt = at;
        if (art && trace.firstArtReadyAt === null) trace.firstArtReadyAt = at;
        return { surface, skin, art, visible: document.visibilityState === "visible" };
      };
      const traceObserver = new MutationObserver(sample);
      traceObserver.observe(document, { childList: true, subtree: true, attributes: true,
        attributeFilter: ["data-dream-skin", "data-dream-art-ready"] });
      const finish = (reason) => {
        if (trace.finished) return;
        trace.finished = true;
        trace.finishReason = reason;
        traceObserver.disconnect();
        paintObserver?.disconnect();
        cancelAnimationFrame(frame);
        clearTimeout(traceTimer);
      };
      try {
        paintObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.name === "first-paint") trace.firstPaintAt = entry.startTime;
            if (entry.name === "first-contentful-paint") trace.firstContentfulPaintAt = entry.startTime;
          }
        });
        paintObserver.observe({ type: "paint", buffered: true });
      } catch {}
      const tick = () => {
        const value = sample();
        trace.rafFrames++;
        if (value.surface) {
          trace.appSurfaceFrames++;
          if (!value.skin) trace.unskinnedSurfaceFrames++;
          if (!value.skin || !value.art) trace.wallpaperNotReadySurfaceFrames++;
          if (value.visible) {
            trace.visibleAppSurfaceFrames++;
            if (!value.skin) trace.visibleUnskinnedSurfaceFrames++;
            if (!value.skin || !value.art) trace.visibleWallpaperNotReadySurfaceFrames++;
          }
        }
        if (trace.rafFrames >= 120) finish("120-animation-frames");
        else frame = requestAnimationFrame(tick);
      };
      sample();
      frame = requestAnimationFrame(tick);
      traceTimer = setTimeout(() => finish("20-second-sampling-bound"), 20000);
    }
    const old = window[key];
    if (window.__CODEX_DREAM_SKIN_STATE__?.revision === revision &&
        document.documentElement?.getAttribute("data-dream-skin") === "active") return;
    if (old?.revision === revision && !old.stopped) return;
    old?.stop?.();
    let observer, timer, timeout;
    const state = { revision, stopped: false, stop() {
      state.stopped = true;
      observer?.disconnect();
      clearInterval(timer);
      clearTimeout(timeout);
      document.removeEventListener("DOMContentLoaded", install);
    }};
    window[key] = state;
    function install() {
      if (state.stopped || !document.documentElement || !${surfaceExpression}) return;
      state.stop();
      ${loaded.payload};
      window.__CODEX_DREAM_SKIN_EARLY_APPLIED__ = revision;
    }
    observer = new MutationObserver(install);
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", install, { once: true });
    timer = setInterval(install, 250);
    timeout = setTimeout(() => state.stop(), ${bootstrapTimeoutMs});
    install();
  })()`;
}

function readinessSource(loaded) {
  return `(() => {
    const root = document.documentElement;
    const runtime = window.__CODEX_DREAM_SKIN_STATE__;
    const stylePresent = runtime?.styleMode === "adopted"
      ? [...document.adoptedStyleSheets].includes(runtime.styleSheet)
      : runtime?.styleMode === "style" &&
        document.getElementById("codex-dream-skin-style") === runtime.styleNode;
    const result = {
      installed: root?.getAttribute("data-dream-skin") === "active",
      themeId: runtime?.themeId ?? null,
      revision: runtime?.revision ?? null,
      expectedThemeId: ${JSON.stringify(loaded.theme.id)},
      expectedRevision: ${JSON.stringify(loaded.revision)},
      stylePresent: Boolean(stylePresent),
      artReady: root?.getAttribute("data-dream-art-ready") === "true",
      codexSurface: ${surfaceExpression},
      documentVisibility: document.visibilityState,
      startupTrace: window.__CODEX_DREAM_SKIN_DIRECT_STARTUP__ ?? null,
      viewport: { width: innerWidth, height: innerHeight }
    };
    const checks = {
      installed: result.installed,
      themeId: result.themeId === result.expectedThemeId,
      revision: result.revision === result.expectedRevision,
      stylePresent: result.stylePresent,
      artReady: result.artReady,
      codexSurface: result.codexSurface,
      viewport: innerWidth >= 320 && innerHeight >= 240
    };
    result.failedChecks = Object.keys(checks).filter((key) => !checks[key]);
    result.pass = result.failedChecks.length === 0;
    return result;
  })()`;
}

export async function prepareTheme(themeDir) {
  const loaded = await loadPayload(themeDir);
  // Parse before touching any browser: a rejected theme must not pause a renderer.
  new Function(earlySource(loaded));
  return loaded;
}

/**
 * Installs a theme in one already identity-verified CDP browser. The caller must
 * verify the loopback listener's owner before calling this function.
 * verification is pre-display readiness, NOT proof that a native window is visible.
 */
export async function installEarlyTheme({ port, browserId, loaded, timeoutMs = 20000,
  bootstrapTimeoutMs = timeoutMs, waitForDebuggerOnStart = true, onEvent = () => {} }) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || typeof browserId !== "string" || !idPattern.test(browserId)) {
    throw new Error("Invalid loopback CDP identity");
  }
  if (!loaded?.payload || !loaded?.revision || !loaded?.theme?.id) throw new Error("A prepared theme is required");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 250 || timeoutMs > 120000) throw new Error("Invalid early theme timeout");
  if (!Number.isInteger(bootstrapTimeoutMs) || bootstrapTimeoutMs < 250 || bootstrapTimeoutMs > 120000) throw new Error("Invalid early theme bootstrap timeout");
  if (typeof waitForDebuggerOnStart !== "boolean") throw new Error("Invalid early theme debugger option");
  const source = earlySource(loaded, bootstrapTimeoutMs);
  new Function(source);
  const socket = new WebSocket(`ws://127.0.0.1:${port}/devtools/browser/${browserId}`);
  const pending = new Map();
  const sessions = new Map();
  let sequence = 0, closing = false, closed = false, autoAttachEnabled = false;
  let closePromise, failure, earlyInstalledAt = null, lastCdpError = null;
  const emit = (event) => { try { onEvent({ at: new Date().toISOString(), ...event }); } catch {} };
  const recordCdpError = (method, sessionId, error) => {
    lastCdpError = { method, sessionId: sessionId ?? null, error: error.message, at: new Date().toISOString() };
  };
  const recordTargetError = (entry, phase, error) => {
    entry.lastError = { phase, error: error.message, at: new Date().toISOString() };
  };
  const diagnostics = () => ({
    port, browserId, timeoutMs, bootstrapTimeoutMs, waitForDebuggerOnStart, lastCdpError,
    targets: [...sessions.values()].filter((entry) => mayInstall(entry.target)).map((entry) => ({
      targetId: entry.target.targetId, url: entry.target.url,
      scriptRegistered: Boolean(entry.scriptId), resumed: entry.resumed,
      registrationAttempts: entry.registrationAttempts || 0,
      evaluationAttempts: entry.evaluationAttempts || 0,
      lastError: entry.lastError ?? null,
      lastReadiness: entry.lastReadiness ?? null,
      failedChecks: entry.lastReadiness?.failedChecks ?? ["readiness-unavailable"]
    }))
  });
  const send = (method, params = {}, sessionId = undefined, commandTimeout = 2500) => {
    if (closed || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Early theme browser socket is closed"));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const rejectCommand = (error) => { recordCdpError(method, sessionId, error); reject(error); };
      const timer = setTimeout(() => { pending.delete(id); rejectCommand(new Error(`CDP command timed out: ${method}`)); }, commandTimeout);
      pending.set(id, { resolve, reject: rejectCommand, timer });
      try { socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }
      catch (error) { clearTimeout(timer); pending.delete(id); rejectCommand(error); }
    });
  };
  const resume = async (entry) => {
    try {
      await send("Runtime.runIfWaitingForDebugger", {}, entry.sessionId, 1500);
      entry.resumed = true;
      emit({ type: "renderer-resumed", targetId: entry.target.targetId, sessionId: entry.sessionId });
    } catch (error) {
      recordTargetError(entry, "resume", error);
      emit({ type: "resume-error", targetId: entry.target.targetId, error: error.message });
    }
  };
  const evaluate = async (entry, expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, entry.sessionId);
    if (result.exceptionDetails) {
      const error = new Error(result.exceptionDetails.text || "Theme evaluation failed");
      recordCdpError("Runtime.evaluate", entry.sessionId, error);
      throw error;
    }
    return result.result?.value;
  };

  const install = (entry) => {
    if (entry.work || closing || Date.now() < (entry.nextInstallAt || 0)) return entry.work;
    entry.work = (async () => {
      try {
        if (closing || !mayInstall(entry.target)) return;
        if (!entry.scriptId) {
          // This command works without Page.enable. Enabling the domain before
          // resuming a newly paused renderer can itself wait on that renderer.
          entry.registrationAttempts = (entry.registrationAttempts || 0) + 1;
          const result = await send("Page.addScriptToEvaluateOnNewDocument", { source }, entry.sessionId);
          if (!result.identifier) throw new Error("CDP did not register the early theme script");
          entry.scriptId = result.identifier;
          earlyInstalledAt ||= new Date().toISOString();
          emit({ type: "early-script-installed", targetId: entry.target.targetId, waitingForDebugger: entry.waiting });
        }
      } catch (error) {
        recordTargetError(entry, "registration", error);
        emit({ type: "early-install-error", targetId: entry.target.targetId, error: error.message });
      } finally {
        // Never evaluate JS in a renderer that is waiting for debugger: it can
        // block indefinitely. Resume is attempted even for rejected targets.
        if (!entry.resumed) await resume(entry);
      }
      if (!closing && entry.resumed && entry.scriptId && mayInstall(entry.target)) {
        try {
          entry.evaluationAttempts = (entry.evaluationAttempts || 0) + 1;
          await evaluate(entry, source);
        } catch (error) {
          recordTargetError(entry, "evaluation", error);
          emit({ type: "existing-document-pending", targetId: entry.target.targetId, error: error.message });
        }
      }
    })().finally(() => { entry.nextInstallAt = Date.now() + 500; entry.work = null; });
    return entry.work;
  };

  const close = () => closePromise ||= (async () => {
    closing = true;
    clearTimeout(deadlineTimer);
    // Explicitly release every known paused target before detaching. Closing
    // the browser connection is the final fail-safe if a renderer vanished.
    await Promise.allSettled([...sessions.values()].map(resume));
    if (autoAttachEnabled) await send("Target.setAutoAttach", { autoAttach: false, waitForDebuggerOnStart: false, flatten: true }, undefined, 1500).catch(() => {});
    await Promise.allSettled([...sessions.values()].map(async (entry) => {
      if (entry.scriptId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: entry.scriptId }, entry.sessionId, 1000).catch(() => {});
      await send("Target.detachFromTarget", { sessionId: entry.sessionId }, undefined, 1000).catch(() => {});
    }));
    socket.close();
    closed = true;
    for (const waiter of pending.values()) { clearTimeout(waiter.timer); waiter.reject(new Error("Early theme session closed")); }
    pending.clear();
  })();

  socket.addEventListener("message", ({ data }) => {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message.id) {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(`${message.error.message} (${message.error.code})`));
      else waiter.resolve(message.result || {});
      return;
    }
    if (message.method === "Target.attachedToTarget") {
      const { sessionId, targetInfo, waitingForDebugger } = message.params;
      const entry = { sessionId, target: targetInfo, waiting: waitingForDebugger, resumed: false, scriptId: null, work: null };
      sessions.set(sessionId, entry);
      void install(entry);
    } else if (message.method === "Target.detachedFromTarget") {
      sessions.delete(message.params.sessionId);
    } else if (message.method === "Target.targetInfoChanged") {
      for (const entry of sessions.values()) if (entry.target.targetId === message.params.targetInfo.targetId) {
        entry.target = message.params.targetInfo;
        if (!entry.scriptId && mayInstall(entry.target)) void install(entry);
      }
    }
  });
  socket.addEventListener("close", () => {
    closed = true;
    failure ||= new Error("Original CDP browser closed before theme readiness");
    clearTimeout(deadlineTimer);
    for (const waiter of pending.values()) { clearTimeout(waiter.timer); waiter.reject(failure); }
    pending.clear();
  });
  socket.addEventListener("error", () => { failure ||= new Error("Early theme browser WebSocket failed"); });
  const deadlineTimer = setTimeout(() => {
    failure = new Error(`Early theme readiness timed out after ${timeoutMs}ms`);
    failure.code = "EARLY_THEME_TIMEOUT";
    failure.diagnostics = diagnostics();
    emit({ type: "theme-readiness-timeout", diagnostics: failure.diagnostics });
    void close();
  }, timeoutMs);

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("CDP browser connection timed out")), Math.min(timeoutMs, 5000));
      socket.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
      socket.addEventListener("error", () => { clearTimeout(timer); reject(new Error("CDP browser connection failed")); }, { once: true });
      socket.addEventListener("close", () => { clearTimeout(timer); reject(new Error("CDP browser closed during connection")); }, { once: true });
    });
    await send("Target.setDiscoverTargets", { discover: true });
    // This filter never auto-attaches to workers, service workers or iframes.
    autoAttachEnabled = true;
    await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart, flatten: true, filter: [{ type: "page", exclude: false }, { exclude: true }] });
    const { targetInfos = [] } = await send("Target.getTargets");
    for (const target of targetInfos) {
      if (closing) break;
      if (!mayInstall(target) || [...sessions.values()].some((entry) => entry.target.targetId === target.targetId)) continue;
      try {
        const { sessionId } = await send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
        if (sessionId && !sessions.has(sessionId)) {
          const entry = { sessionId, target, waiting: false, resumed: false, scriptId: null, work: null };
          sessions.set(sessionId, entry);
          void install(entry);
        }
      } catch (error) { emit({ type: "target-attach-error", targetId: target.targetId, error: error.message }); }
    }
    while (!failure && !closing && !closed) {
      // Retry transient registration/current-document failures, and re-arm a
      // bootstrap that expired while the application was still loading. The
      // in-page revision guard keeps successful applications idempotent.
      for (const entry of sessions.values()) if (mayInstall(entry.target)) void install(entry);
      const results = await Promise.all([...sessions.values()].filter((entry) =>
        entry.resumed && entry.scriptId && mayInstall(entry.target)).map(async (entry) => {
        try {
          const result = await evaluate(entry, readinessSource(loaded));
          entry.lastReadiness = result ?? null;
          return result?.pass ? { ...result, targetId: entry.target.targetId, url: entry.target.url, preDisplayReadiness: true } : null;
        } catch (error) { recordTargetError(entry, "readiness", error); return null; }
      }));
      if (failure || closing || closed) break;
      const verification = results.find(Boolean);
      if (verification) {
        clearTimeout(deadlineTimer);
        const readyAt = new Date().toISOString();
        emit({ type: "theme-ready", targetId: verification.targetId, themeId: loaded.theme.id });
        if (verification.startupTrace?.attachedAfterFirstPaint) {
          emit({ type: "attached-after-first-paint", targetId: verification.targetId, startupTrace: verification.startupTrace });
        }
        const readVerification = async () => {
          const entry = [...sessions.values()].find((item) => item.target.targetId === verification.targetId);
          if (!entry) throw new Error("Verified theme target no longer exists");
          return { ...(await evaluate(entry, readinessSource(loaded))), targetId: entry.target.targetId,
            url: entry.target.url, preDisplayReadiness: true };
        };
        return { close, verification, earlyInstalledAt, readyAt, readVerification };
      }
      await delay(50);
    }
    throw failure || new Error("Early theme session stopped before readiness");
  } catch (error) {
    error.diagnostics ||= diagnostics();
    await close();
    throw error;
  }
}
