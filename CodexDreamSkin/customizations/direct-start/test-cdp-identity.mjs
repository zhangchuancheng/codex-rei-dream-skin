import assert from 'node:assert/strict';
import http from 'node:http';
import { readBrowserIdentity } from './cdp-identity.mjs';

let mode = 'slow', calls = 0;
const server = http.createServer((req, res) => {
  calls++;
  if (mode === 'unavailable') { res.writeHead(503).end(); return; }
  if (mode === 'retry' && calls === 1) return;
  const host = mode === 'invalid' ? 'example.com' : '127.0.0.1';
  setTimeout(() => res.end(JSON.stringify({ webSocketDebuggerUrl: `ws://${host}:${server.address().port}/devtools/browser/test-browser` })), mode === 'slow' ? 500 : 0);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
try {
  assert.equal((await readBrowserIdentity(port)).browserId, 'test-browser');
  mode = 'retry'; calls = 0;
  assert.equal((await readBrowserIdentity(port, { requestTimeoutMs: 100, retryMs: 10 })).browserId, 'test-browser');
  assert.equal(calls, 2);
  mode = 'invalid'; calls = 0;
  await assert.rejects(readBrowserIdentity(port), /Invalid CDP identity/);
  assert.equal(calls, 1);
  mode = 'unavailable'; calls = 0;
  const started = performance.now();
  await assert.rejects(readBrowserIdentity(port, { timeoutMs: 200, retryMs: 10 }), { code: 'CDP_IDENTITY_TIMEOUT' });
  assert(performance.now() - started < 1500);
  assert(calls > 1);
  console.log('PASS: slow response, transient timeout retry, invalid identity rejection, bounded failure');
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
