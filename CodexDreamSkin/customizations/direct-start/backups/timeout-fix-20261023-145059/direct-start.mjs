import fs from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { prepareTheme, installEarlyTheme } from './early-theme.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse((await fs.readFile(path.join(root, 'launch-manifest.json'), 'utf8')).replace(/^\uFEFF/, ''));
const helper = path.join(root, 'CodexWallpaper.exe');
const run = promisify(execFile);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const started = performance.now();
const report = {schemaVersion:1, launchId:randomUUID(), startedAt:new Date().toISOString(), appLaunches:0, automaticRestarts:0, phase:'preparing', pass:false};
const engineInjector = path.join(manifest.skinRoot, 'engine', 'scripts', 'injector.mjs');
const appArgs = [`--remote-debugging-address=127.0.0.1`, `--remote-debugging-port=${manifest.port}`, `--user-data-dir=${manifest.profilePath}`];
const elapsed = () => Math.round(performance.now() - started);
const json = async file => JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
async function save() {
  await fs.writeFile(path.join(root, 'last-launch.json'), JSON.stringify(report,null,2));
  await fs.appendFile(path.join(root, 'launches.jsonl'), JSON.stringify(report)+'\n');
}
async function inspect() {
  const result = await run(helper, ['--inspect', String(manifest.port), manifest.codexExe], {windowsHide:true, timeout:5000});
  return JSON.parse(result.stdout);
}
async function processInfo(pid) {
  const result = await run(helper, ['--process', String(pid)], {windowsHide:true, timeout:5000});
  return JSON.parse(result.stdout);
}
function validOwner(snapshot, mainPid) {
  return snapshot.mains.length === 1 && snapshot.mains[0].pid === mainPid &&
    snapshot.listeners.length > 0 && snapshot.listeners.every(item => item.pid === mainPid && item.address === '127.0.0.1');
}
async function version() {
  const response = await fetch(`http://127.0.0.1:${manifest.port}/json/version`, {redirect:'error',signal:AbortSignal.timeout(350)});
  if (!response.ok) throw new Error('CDP is not ready');
  const result = await response.json();
  const url = new URL(result.webSocketDebuggerUrl);
  if (url.protocol!=='ws:' || !['127.0.0.1','localhost'].includes(url.hostname) ||
      Number(url.port)!==manifest.port || url.search || url.hash || url.username ||
      !/^\/devtools\/browser\/[a-zA-Z0-9._-]+$/.test(url.pathname)) throw new Error('Invalid CDP identity');
  return {browserId:url.pathname.split('/').at(-1),url:url.href};
}
async function spawnApp() {
  const app = spawn(manifest.codexExe,appArgs,{detached:true,windowsHide:false,stdio:'ignore'});
  await new Promise((resolve,reject) => {app.once('spawn',resolve);app.once('error',reject);});
  app.unref();
  return app.pid;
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
  if (before.mains.length) {
    if (before.mains.length!==1 || !validOwner(before,before.mains[0].pid) ||
        !before.mains[0].commandLine.includes(`--user-data-dir=${manifest.profilePath}`)) {
      throw new Error('Codex 当前由旧入口打开。请先正常退出，再点击新的 Codex 壁纸启动图标；启动器不会自动关闭你的窗口。');
    }
    const current = await version();
    await spawnApp(); // Chromium forwards this invocation to the existing profile.
    report.phase='reused-existing-window';report.reusedExisting=true;report.mainPid=before.mains[0].pid;report.browserId=current.browserId;report.pass=true;
    report.totalMilliseconds=elapsed();await save();
    process.exit(0);
  }
  if (before.listeners.length) throw new Error('壁纸端口已被其他进程占用，未启动或关闭任何应用。');
  if (await fs.stat(path.join(manifest.skinRoot,'paused')).then(()=>true,()=>false)) {
    report.mainPid=await spawnApp();report.appLaunches=1;report.phase='manual-pause-preserved';report.pass=true;await save();process.exit(0);
  }
  report.mainPid = await spawnApp();
  report.appLaunches = 1;report.appStartedMilliseconds=elapsed();report.phase='starting';
  await save();
  let current;
  const deadline = performance.now()+20000;
  while (performance.now()<deadline) {
    try {current=await version();break;} catch {await sleep(35);}
  }
  if (!current) throw new Error('Codex 未及时开放壁纸加载连接；没有执行自动重启。');
  const connected = await inspect();
  if (!validOwner(connected,report.mainPid)) throw new Error('壁纸连接不属于本次启动的 Codex，停止注入。');
  report.browserId=current.browserId;report.cdpMilliseconds=elapsed();
  early = await installEarlyTheme({port:manifest.port,browserId:current.browserId,loaded,timeoutMs:20000,onEvent:event=>fs.appendFile(path.join(root,'early-events.jsonl'),JSON.stringify({launchId:report.launchId,time:new Date().toISOString(),event})+'\n').catch(()=>{})});
  report.themeMilliseconds=elapsed();report.early=early.verification;
  const out = openSync(path.join(manifest.skinRoot,'injector.log'),'w');
  const err = openSync(path.join(manifest.skinRoot,'injector-error.log'),'w');
  let watcher;
  try {
    watcher=spawn(manifest.nodePath,[engineInjector,'--watch','--port',String(manifest.port),'--browser-id',current.browserId,'--theme-dir',manifest.themeDir,'--pause-file',path.join(manifest.skinRoot,'paused')],{detached:true,windowsHide:true,stdio:['ignore',out,err]});
    await new Promise((resolve,reject)=>{watcher.once('spawn',resolve);watcher.once('error',reject);});
    watcher.unref();
  } finally {closeSync(out);closeSync(err);}
  const identity=await processInfo(watcher.pid);
  const state={schemaVersion:3,platform:'windows',port:manifest.port,injectorPid:watcher.pid,injectorStartedAt:identity.startedAt,injectorPath:engineInjector,nodePath:manifest.nodePath,nodeVersion:manifest.nodeVersion,codexExe:manifest.codexExe,codexPackageRoot:manifest.codexPackageRoot,codexPackageFullName:manifest.codexPackageFullName,codexPackageFamilyName:manifest.codexPackageFamilyName,codexVersion:manifest.codexVersion,browserId:current.browserId,profilePath:manifest.profilePath,themeDir:manifest.themeDir,pauseFile:path.join(manifest.skinRoot,'paused'),createdAt:new Date().toISOString()};
  await fs.writeFile(path.join(manifest.skinRoot,'state.json'),JSON.stringify(state,null,2));
  await sleep(1200);
  report.early=early.readVerification ? await early.readVerification() : early.verification;
  if(!report.early?.pass) throw new Error('壁纸在启动后的复查中未通过，保留窗口供诊断；没有重启应用。');
  const after=await inspect();
  if(!validOwner(after,report.mainPid)) throw new Error('Codex 启动身份发生变化；没有重启应用。');
  report.injectorPid=watcher.pid;report.sameMainThroughout=true;report.phase='ready';report.pass=true;report.totalMilliseconds=elapsed();
  await save();
} catch(error) {
  report.phase='failed';report.error=String(error.message||error);report.totalMilliseconds=elapsed();
  await save();await fs.writeFile(path.join(root,'last-error.txt'),report.error,'utf8');
  process.exitCode=1;
} finally {if(early)await early.close();}
