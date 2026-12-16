import assert from 'node:assert/strict';
import net from 'node:net';
import {usesProfile, wallpaperSnapshot, canBind, selectLaunchPort} from './launch-routing.mjs';

const profile = 'C:\\Users\\Test User\\wallpaper';
for (const command of [
  `app.exe "--user-data-dir=${profile}" --flag`,
  `app.exe --user-data-dir="${profile}"`,
  `app.exe --user-data-dir "${profile}"`,
]) assert.equal(usesProfile(command, profile), true, command);
assert.equal(usesProfile('app.exe --user-data-dir=C:\\wallpaper', 'c:\\WALLPAPER'), true);
assert.equal(usesProfile('app.exe --user-data-dir=C:\\wallpaper-other', 'C:\\wallpaper'), false);
assert.equal(usesProfile('app.exe', profile), false);
const listeners = [{pid: 20, address:'127.0.0.1', port:9336}];
const snapshot = wallpaperSnapshot({mains:[
  {pid:10, commandLine:'app.exe'},
  {pid:20, commandLine:`app.exe "--user-data-dir=${profile}"`},
  {pid:30, commandLine:`app.exe "--user-data-dir=${profile}-other"`},
], listeners}, profile);
assert.deepEqual(snapshot.mains.map(main => main.pid), [20]);
assert.deepEqual(snapshot.listeners, listeners);
assert.equal(await selectLaunchPort(9335, async port => port === 9336), 9336);
assert.equal(await selectLaunchPort(9338, async () => true), 9338);
await assert.rejects(selectLaunchPort(9335, async () => false), /9335–9345/);

// Exercise a real occupied TCP socket, including a server that never answers HTTP.
const blocker = net.createServer();
await new Promise(resolve => blocker.listen({host:'127.0.0.1', port:0, exclusive:true}, resolve));
try {
  const occupiedPort = blocker.address().port;
  assert.equal(await canBind(occupiedPort), false);
  const selected = await selectLaunchPort(occupiedPort);
  assert.notEqual(selected, occupiedPort);
  assert.equal(await canBind(selected), true);
} finally { await new Promise(resolve => blocker.close(resolve)); }
console.log('PASS: profile isolation, quoted paths, occupied-port fallback, preferred-port reuse, exhaustion and real TCP binding');
