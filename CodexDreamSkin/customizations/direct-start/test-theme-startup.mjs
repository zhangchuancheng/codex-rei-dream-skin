import assert from 'node:assert/strict';
import { startThemeWithRecovery } from './theme-startup.mjs';

function fixture() {
  const events = [];
  const theme = { verification: { pass: true }, close: async () => events.push('close') };
  const deps = {
    install: async options => { events.push(['install', options]); return theme; },
    checkIdentity: async () => events.push('identity'),
    ensureWatcher: async () => { events.push('watcher'); return { pid: 42 }; },
    onRecovery: async error => events.push(['recovery', error.message]),
  };
  return { events, theme, deps };
}

{
  const { events, deps } = fixture();
  const result = await startThemeWithRecovery(deps);
  assert.equal(result.recovered, false);
  assert.equal(result.watcher.pid, 42);
  assert.deepEqual(events.map(e => Array.isArray(e) ? e[0] : e), ['identity', 'install', 'identity', 'watcher']);
}
{
  const { events, deps, theme } = fixture();
  let count = 0;
  deps.install = async options => {
    events.push(['install', options]);
    if (++count === 1) throw new Error('Early theme readiness timed out after 20000ms');
    return theme;
  };
  const result = await startThemeWithRecovery(deps);
  assert.equal(result.recovered, true);
  assert.equal(events.filter(e => e === 'watcher').length, 1);
  const attempts = events.filter(Array.isArray).filter(e => e[0] === 'install');
  assert.equal(attempts[0][1].timeoutMs, 20000);
  assert.deepEqual(attempts[1][1], { timeoutMs: 60000, bootstrapTimeoutMs: 60000, waitForDebuggerOnStart: false });
  assert(events.indexOf('watcher') < events.indexOf(attempts[1]));
}
{
  const { events, deps } = fixture();
  let count = 0;
  deps.install = async () => { throw new Error('initial timeout'); };
  deps.checkIdentity = async () => { if (++count > 1) throw new Error('browser changed'); };
  await assert.rejects(startThemeWithRecovery(deps), /browser changed/);
  assert(!events.includes('watcher'));
}
{
  const { deps, events } = fixture();
  let count = 0;
  deps.install = async () => { count++; throw new Error('still not ready'); };
  await assert.rejects(startThemeWithRecovery(deps), /still not ready/);
  assert.equal(count, 2);
  assert.equal(events.filter(e => e === 'watcher').length, 1);
}
{
  const { deps, events, theme } = fixture();
  theme.verification.pass = false;
  await assert.rejects(startThemeWithRecovery(deps), /did not pass/);
  assert(events.includes('close'));
  assert(!events.includes('watcher'));
}
{
  const { deps, events } = fixture();
  deps.ensureWatcher = async () => { throw new Error('watcher failed'); };
  await assert.rejects(startThemeWithRecovery(deps), /watcher failed/);
  assert(events.includes('close'));
}
{
  const { deps, events } = fixture();
  await startThemeWithRecovery({ ...deps, pauseOnStart: false });
  assert.equal(events.find(Array.isArray)[1].waitForDebuggerOnStart, false);
}
console.log('PASS: normal start, bounded timeout recovery, watcher before recovery, identity change abort, persistent failure, verification failure, watcher failure, non-pausing existing-window repair');
