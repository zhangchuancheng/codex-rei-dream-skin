// A slow initial attach gets one bounded recovery on the same browser. Never
// treat a visible wallpaper or a live watcher alone as successful readiness.
export async function startThemeWithRecovery({ install, checkIdentity, ensureWatcher, onRecovery = async () => {}, pauseOnStart = true }) {
  let early, watcher, recovered = false;
  try {
    await checkIdentity();
    try {
      early = await install({ timeoutMs: 20000, bootstrapTimeoutMs: 20000, waitForDebuggerOnStart: pauseOnStart });
    } catch (error) {
      await onRecovery(error);
      await checkIdentity();
      // Maintenance also repairs a document whose bootstrap expired. Keep it
      // alive even if readiness ultimately fails; the failure remains visible.
      watcher = await ensureWatcher();
      early = await install({ timeoutMs: 60000, bootstrapTimeoutMs: 60000, waitForDebuggerOnStart: false });
      recovered = true;
    }
    if (!early?.verification?.pass) throw new Error('Theme readiness verification did not pass');
    await checkIdentity();
    watcher ||= await ensureWatcher();
    return { early, watcher, recovered };
  } catch (error) {
    await early?.close();
    throw error;
  }
}
