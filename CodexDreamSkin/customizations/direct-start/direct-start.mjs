import fs from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { prepareTheme, installEarlyTheme } from './early-theme.mjs';
import { startThemeWithRecovery } from './theme-startup.mjs';
import { readBrowserIdentity } from './cdp-identity.mjs';
import { ensureTaskbar } from './taskbar-identity.mjs';
import { wallpaperSnapshot, selectLaunchPort } from './launch-routing.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse((await fs.readFile(path.join(root, 'launch-manifest.json'), 'utf8')).replace(/^\uFEFF/, ''));
const helper = path.join(root, 'CodexWallpaper.exe');
const run = promisify(execFile);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const started = performance.now();
const report = {schemaVersion:1, launchId:randomUUID(), startedAt:new Date().toISOString(), appLaunches:0, automaticRestarts:0, phase:'preparing', pass:false};
const engineInjector = path.join(manifest.skinRoot, 'engine', 'scripts', 'injector.mjs');
const appArgs = () => [`--remote-debugging-address=127.0.0.1`, `--remote-debugging-port=${manifest.port}`, `--user-data-dir=${manifest.profilePath}`];
const elapsed = () => Math.round(performance.now() - started);
const json = async file => JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
async function save() {
  await fs.writeFile(path.join(root, 'last-launch.json'), JSON.stringify(report,null,2));
  await fs.appendFile(path.join(root, 'launches.jsonl'), JSON.stringify(report)+'\n');
  if (report.pass) await fs.rm(path.join(root, 'last-error.txt'), {force:true});
}
async function inspect() {
  const result = await run(helper, ['--inspect', String(manifest.port), manifest.codexExe], {windowsHide:true, timeout:5000});
  return wallpaperSnapshot(JSON.parse(result.stdout), manifest.profilePath);
}
async function processInfo(pid) {
  const result = await run(helper, ['--process', String(pid)], {windowsHide:true, timeout:5000});
  return JSON.parse(result.stdout);
}
function validOwner(snapshot, mainPid) {
  return snapshot.mains.length === 1 && snapshot.mains[0].pid === mainPid &&
    snapshot.listeners.length > 0 && snapshot.listeners.every(item => item.pid === mainPid && item.address === '127.0.0.1');
}
async function version(timeoutMs = 10000) { return readBrowserIdentity(manifest.port, { timeoutMs }); }
async function spawnApp() {
  const app = spawn(manifest.codexExe,appArgs(),{detached:true,windowsHide:true,stdio:'ignore'});
  await new Promise((resolve,reject) => {app.once('spawn',resolve);app.once('error',reject);});
  app.unref();
  return app.pid;
}
const samePath = (left, right) => typeof left === 'string' && typeof right === 'string' &&
  path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase();
async function checkIdentity(browserId) {
  const current = await version();
  const snapshot = await inspect();
  if (!validOwner(snapshot, report.mainPid) || current.browserId !== browserId) {
    throw new Error('Codex 的壁纸连接身份已改变，已停止本次修复；没有关闭或重启应用。');
  }
}
async function watcherAlive(watcher) {
  try {
    const identity = await processInfo(watcher.pid);
    return samePath(identity.path, manifest.nodePath) &&
      Number.isFinite(Date.parse(watcher.startedAt)) &&
      Date.parse(identity.startedAt) === Date.parse(watcher.startedAt);
  } catch { return false; }
}
async function ensureWatcher(browserId) {
  await checkIdentity(browserId);
  const previous = await json(path.join(manifest.skinRoot, 'state.json')).catch(() => null);
  if (previous?.browserId === browserId && previous.port === manifest.port &&
      samePath(previous.injectorPath, engineInjector) && samePath(previous.themeDir, manifest.themeDir) &&
      samePath(previous.nodePath, manifest.nodePath) && samePath(previous.pauseFile, path.join(manifest.skinRoot,'paused')) &&
      samePath(previous.profilePath, manifest.profilePath) && Number.isInteger(previous.injectorPid)) {
    const watcher = {pid:previous.injectorPid, startedAt:previous.injectorStartedAt, reused:true};
    if (await watcherAlive(watcher)) return watcher;
  }
  const out = openSync(path.join(manifest.skinRoot, 'injector.log'),'a');
  const err = openSync(path.join(manifest.skinRoot, 'injector-error.log'),'a');
  let child;
  try {
    child=spawn(manifest.nodePath,[engineInjector,'--watch','--port',String(manifest.port),'--browser-id',browserId,'--theme-dir',manifest.themeDir,'--pause-file',path.join(manifest.skinRoot,'paused')],{detached:true,windowsHide:true,stdio:['ignore',out,err]});
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    child.unref();
  } finally {closeSync(out);closeSync(err);}
  const identity = await processInfo(child.pid);
  const watcher = {pid:child.pid, startedAt:identity.startedAt, reused:false};
  await sleep(500);
  if (!await watcherAlive(watcher)) throw new Error('壁纸维护程序启动失败，请查看 injector-error.log。');
  const state={schemaVersion:3,platform:'windows',port:manifest.port,injectorPid:child.pid,injectorStartedAt:identity.startedAt,injectorPath:engineInjector,nodePath:manifest.nodePath,nodeVersion:manifest.nodeVersion,codexExe:manifest.codexExe,codexPackageRoot:manifest.codexPackageRoot,codexPackageFullName:manifest.codexPackageFullName,codexPackageFamilyName:manifest.codexPackageFamilyName,codexVersion:manifest.codexVersion,browserId,profilePath:manifest.profilePath,themeDir:manifest.themeDir,pauseFile:path.join(manifest.skinRoot,'paused'),createdAt:new Date().toISOString()};
  await fs.writeFile(path.join(manifest.skinRoot,'state.json'),JSON.stringify(state,null,2));
  return watcher;
}
let early;
try {
  const before = await inspect();
  const loaded = await prepareTheme(manifest.themeDir);
  report.preparedMilliseconds = elapsed();
  if (process.argv.includes('--check')) {
    console.log(JSON.stringify({pass:true,phase:'read-only-check',snapshot:before,themeId:loaded.theme.id,revision:loaded.revision,preparedMilliseconds:elapsed()}));
    process.exit(0);
  }
  let current;
  const paused = await fs.stat(path.join(manifest.skinRoot,'paused')).then(()=>true,()=>false);
  if (before.mains.length) {
    if (before.mains.length!==1 || !validOwner(before,before.mains[0].pid)) {
      throw new Error('Codex 当前由旧入口打开。请先正常退出，再点击新的 Codex 壁纸启动图标；启动器不会自动关闭你的窗口。');
    }
    current = await version();
    await spawnApp(); // Chromium forwards this invocation to the existing profile.
    report.reusedExisting=true;report.mainPid=before.mains[0].pid;report.phase='repairing-existing-window';
  } else {
    const previousPort = manifest.port;
    manifest.port = await selectLaunchPort(previousPort);
    report.port = manifest.port;
    if (manifest.port !== previousPort) {
      report.portFallback = {previousPort, selectedPort:manifest.port, listeners:before.listeners};
      const manifestFile = path.join(root, 'launch-manifest.json');
      await fs.writeFile(manifestFile + '.tmp', JSON.stringify(manifest,null,2));
      await fs.rename(manifestFile + '.tmp', manifestFile);
    }
    report.mainPid = await spawnApp();
    report.appLaunches = 1;report.appStartedMilliseconds=elapsed();report.phase='starting';
  }
  if (paused) {
    report.taskbar = await ensureTaskbar(manifest, report.mainPid);
    report.phase='manual-pause-preserved';report.pass=true;report.totalMilliseconds=elapsed();await save();process.exit(0);
  }
  await save();
  // One bounded poll preserves fatal identity errors and the total deadline.
  if (!current) current = await version(20000);
  const connected = await inspect();
  if (!validOwner(connected,report.mainPid)) throw new Error('壁纸连接不属于本次启动的 Codex，停止注入。');
  report.taskbar = await ensureTaskbar(manifest, report.mainPid);
  report.browserId=current.browserId;report.cdpMilliseconds=elapsed();
  const startup = await startThemeWithRecovery({
    pauseOnStart: !report.reusedExisting,
    checkIdentity: () => checkIdentity(current.browserId),
    ensureWatcher: () => ensureWatcher(current.browserId),
    install: options => installEarlyTheme({port:manifest.port,browserId:current.browserId,loaded,...options,onEvent:event=>fs.appendFile(path.join(root,'early-events.jsonl'),JSON.stringify({launchId:report.launchId,time:new Date().toISOString(),event})+'\n').catch(()=>{})}),
    onRecovery: async error => {
      report.phase='recovering-theme';
      report.initialThemeError=String(error.message || error);
      report.initialThemeDiagnostics=error.diagnostics ?? null;
      await save();
    }
  });
  early=startup.early;
  const watcher=startup.watcher;
  report.recoveredThemeStartup=startup.recovered;
  report.watcherReused=watcher.reused;
  report.themeMilliseconds=elapsed();report.early=early.verification;
  await sleep(1200);
  report.early=early.readVerification ? await early.readVerification() : early.verification;
  if(!report.early?.pass) throw new Error('壁纸在启动后的复查中未通过，保留窗口供诊断；没有重启应用。');
  if(!await watcherAlive(watcher)) throw new Error('壁纸维护程序提前退出，请查看 injector-error.log；没有重启应用。');
  await checkIdentity(current.browserId);
  report.injectorPid=watcher.pid;report.sameMainThroughout=true;report.phase='ready';report.pass=true;report.totalMilliseconds=elapsed();
  await save();
} catch(error) {
  report.phase='failed';report.pass=false;report.error=String(error.message||error);report.totalMilliseconds=elapsed();
  if(error.code==='EARLY_THEME_TIMEOUT') {
    report.rawError=report.error;
    report.error='壁纸在重试后仍未通过加载检查，当前 Codex 窗口已保留。可以稍后再次点击壁纸启动器继续修复；详细原因已写入 last-launch.json。';
  }
  if(error.diagnostics) report.themeDiagnostics=error.diagnostics;
  await save();await fs.writeFile(path.join(root,'last-error.txt'),report.error,'utf8');
  process.exitCode=1;
} finally {if(early)await early.close();}
