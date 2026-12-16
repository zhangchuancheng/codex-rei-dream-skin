import fs from 'node:fs/promises';
import {openSync, closeSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {wallpaperSnapshot} from './launch-routing.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const run = promisify(execFile);
const helper = path.join(root, 'TaskbarIdentity.exe');
const launcher = path.join(root, 'CodexWallpaper.exe');
const icon = path.join(process.env.LOCALAPPDATA, 'CustomShortcutIcons', 'codex-a171d922.ico');
const statePath = path.join(root, 'taskbar-state.json');
const json = async file => JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
async function identity(pid) {
  return JSON.parse((await run(launcher, ['--process', String(pid)], {windowsHide:true, timeout:5000})).stdout);
}
const samePath = (a,b) => typeof a === 'string' && typeof b === 'string' && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

export async function ensureTaskbar(manifest, mainPid) {
  const main = await identity(mainPid);
  const snapshot = wallpaperSnapshot(JSON.parse((await run(launcher, ['--inspect', String(manifest.port), manifest.codexExe], {windowsHide:true, timeout:5000})).stdout), manifest.profilePath);
  if (!samePath(main.path, manifest.codexExe) || snapshot.mains.length !== 1 || snapshot.mains[0].pid !== mainPid) {
    throw new Error('Taskbar identity rejected a process outside the wallpaper profile.');
  }
  const windows = JSON.parse((await run(helper, ['--apply', String(mainPid), manifest.codexExe, launcher, icon], {windowsHide:true, timeout:5000})).stdout);
  const previous = await json(statePath).catch(()=>null);
  if (previous?.mainPid === mainPid && previous.mainStartedAt === main.startedAt && previous.appId === 'Codex.DreamSkin.Wallpaper') {
    const process = await identity(previous.helperPid).catch(()=>null);
    if (process && samePath(process.path, helper) && process.startedAt === previous.helperStartedAt) return {...previous, windows, reused:true};
  }
  const out = openSync(path.join(root, 'taskbar.log'), 'a');
  const err = openSync(path.join(root, 'taskbar-error.log'), 'a');
  let child;
  try {
    child = spawn(helper, ['--watch', String(mainPid), manifest.codexExe, launcher, icon, String(mainPid)], {windowsHide:true, detached:true, stdio:['ignore',out,err]});
    await new Promise((resolve,reject) => {child.once('spawn',resolve);child.once('error',reject);});
    child.unref();
  } finally { closeSync(out); closeSync(err); }
  const worker = await identity(child.pid);
  const state = {appId:'Codex.DreamSkin.Wallpaper', mainPid, mainStartedAt:main.startedAt, helperPid:child.pid, helperStartedAt:worker.startedAt, icon, updatedAt:new Date().toISOString()};
  await fs.writeFile(statePath, JSON.stringify(state,null,2));
  return {...state, windows, reused:false};
}

// This maintenance route updates properties only. It never raises or restarts a window.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== '--apply-current') throw new Error('Expected --apply-current.');
  const manifest = await json(path.join(root, 'launch-manifest.json'));
  const snapshot = wallpaperSnapshot(JSON.parse((await run(launcher, ['--inspect', String(manifest.port), manifest.codexExe], {windowsHide:true, timeout:5000})).stdout), manifest.profilePath);
  if (snapshot.mains.length !== 1 || !snapshot.listeners.length || !snapshot.listeners.every(item => item.pid === snapshot.mains[0].pid && item.address === '127.0.0.1')) throw new Error('No verified wallpaper process owns the local port.');
  console.log(JSON.stringify(await ensureTaskbar(manifest, snapshot.mains[0].pid), null, 2));
}
