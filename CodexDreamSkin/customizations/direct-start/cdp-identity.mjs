const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function readBrowserIdentity(port, { timeoutMs = 10000, requestTimeoutMs = 2000, retryMs = 150, fetchImpl = fetch } = {}) {
  const deadline = performance.now() + timeoutMs;
  let lastError;
  while (performance.now() < deadline) {
    let result;
    try {
      const response = await fetchImpl(`http://127.0.0.1:${port}/json/version`, {
        redirect: 'error',
        signal: AbortSignal.timeout(Math.max(1, Math.ceil(Math.min(requestTimeoutMs, deadline - performance.now())))),
      });
      if (!response.ok) throw new Error(`CDP HTTP ${response.status}`);
      result = await response.json();
    } catch (error) {
      lastError = error;
      await sleep(Math.max(0, Math.min(retryMs, deadline - performance.now())));
      continue;
    }
    // Invalid identities are fatal; only transport/readiness failures retry.
    const url = new URL(result.webSocketDebuggerUrl);
    if (url.protocol !== 'ws:' || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
        Number(url.port) !== port || url.search || url.hash || url.username || url.password ||
        !/^\/devtools\/browser\/[a-zA-Z0-9._-]+$/.test(url.pathname)) throw new Error('Invalid CDP identity');
    return { browserId: url.pathname.split('/').at(-1), url: url.href };
  }
  const error = new Error('Codex 的壁纸连接暂时未响应，已重试但仍超时。窗口已保留，可稍后再次点击壁纸启动器。', { cause: lastError });
  error.code = 'CDP_IDENTITY_TIMEOUT';
  throw error;
}
