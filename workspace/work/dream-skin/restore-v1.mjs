import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const snapshot = path.dirname(fileURLToPath(import.meta.url));
const stateRoot = path.join(process.env.LOCALAPPDATA, 'CodexDreamSkin');
const manifest = JSON.parse(fs.readFileSync(path.join(snapshot, 'manifest.json'), 'utf8'));
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const resolveInside = (base, relative) => {
  const result = path.resolve(base, relative);
  if (!result.startsWith(path.resolve(base) + path.sep)) throw Error('Unsafe relative path: ' + relative);
  return result;
};
function rejectLinks(target) {
  let candidate = path.resolve(target);
  while (true) {
    if (fs.existsSync(candidate) && fs.lstatSync(candidate).isSymbolicLink()) {
      throw Error('Refusing to write through a link: ' + candidate);
    }
    const parent = path.dirname(candidate);
    if (parent === candidate) break;
    candidate = parent;
  }
}
function writeAtomic(destination, bytes) {
  rejectLinks(destination);
  fs.mkdirSync(path.dirname(destination), {recursive:true});
  const temporary = destination + '.v1-' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temporary, bytes);
  fs.renameSync(temporary, destination);
}
function backupFile(source, destination) {
  if (!fs.existsSync(source)) return;
  rejectLinks(source);
  if (!fs.statSync(source).isFile()) throw Error('Unexpected backup source: ' + source);
  fs.mkdirSync(path.dirname(destination), {recursive:true});
  fs.copyFileSync(source, destination);
}
try {
  if (manifest.schemaVersion !== 1 || manifest.versionId !== 'rei-native-v1') throw Error('Unknown snapshot');
  for (const [relative, hash] of Object.entries(manifest.files)) {
    const file = resolveInside(snapshot, relative);
    if (sha(file) !== hash) throw Error('Snapshot integrity check failed: ' + relative);
  }
  const version = fs.readFileSync(path.join(stateRoot, 'engine', 'VERSION'), 'utf8').trim();
  if (version !== manifest.engineVersion) {
    throw Error(`Dream Skin has changed from ${manifest.engineVersion} to ${version}. Re-adapt the saved layout before restoring.`);
  }
  for (const [relative, hash] of Object.entries(manifest.engineCompatibility)) {
    if (sha(resolveInside(path.join(stateRoot, 'engine'), relative)) !== hash) {
      throw Error('Dream Skin runtime compatibility changed: ' + relative);
    }
  }
  const sourceTheme = JSON.parse(fs.readFileSync(path.join(snapshot, 'theme', 'theme.json'), 'utf8'));
  if (sourceTheme.id !== 'rei-crimson-ice' || sourceTheme.image !== 'background.jpg') throw Error('Unexpected theme identity');
  const injector = path.join(stateRoot, 'engine', 'scripts', 'injector.mjs');
  const payloadCheck = spawnSync(process.execPath,
    [injector, '--check-payload', '--theme-dir', path.join(snapshot, 'theme')],
    {encoding:'utf8', windowsHide:true, timeout:20000});
  if (payloadCheck.status !== 0) throw Error('Theme validation failed: ' + (payloadCheck.stderr || payloadCheck.stdout));
  // Parsing validates the saved template without running it.
  new Function(fs.readFileSync(path.join(snapshot,'runtime','renderer-inject.js'),'utf8'));
  if (!process.argv.includes('--restore')) {
    console.log(JSON.stringify({pass:true,mode:'check',label:manifest.label,files:Object.keys(manifest.files).length}));
    process.exit(0);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomUUID().slice(0,8);
  const backup = path.join(stateRoot, 'version-backups', stamp);
  rejectLinks(backup);
  const destinations = [
    ['runtime/renderer-inject.js','engine/assets/renderer-inject.js'],
    ['ambient.png','customizations/rei-native/ambient.png'],
    ['theme/background.jpg','active-theme/background.jpg'],
    ['theme/theme.css','active-theme/theme.css'],
    ['theme/background.jpg','themes/rei-crimson-ice/background.jpg'],
    ['theme/theme.css','themes/rei-crimson-ice/theme.css'],
    ['theme/theme.json','themes/rei-crimson-ice/theme.json'],
    ['theme/theme.json','active-theme/theme.json']
  ];
  // Also retain the previous referenced image, so the automatic backup is complete.
  for (const themeDir of ['active-theme','themes/rei-crimson-ice']) {
    const oldJson = path.join(stateRoot, themeDir, 'theme.json');
    if (fs.existsSync(oldJson)) {
      const previous = JSON.parse(fs.readFileSync(oldJson,'utf8').replace(/^\uFEFF/,''));
      if (typeof previous.image === 'string') {
        const oldImage = resolveInside(path.join(stateRoot,themeDir),previous.image);
        backupFile(oldImage,resolveInside(backup,path.join(themeDir,previous.image)));
      }
    }
  }
  const prior = [];
  for (const [source, relative] of destinations) {
    const destination = resolveInside(stateRoot, relative);
    rejectLinks(destination);
    const previous = fs.existsSync(destination) ? fs.readFileSync(destination) : null;
    prior.push({destination,previous});
    backupFile(destination,resolveInside(backup,relative));
  }
  try {
    for (const [source, relative] of destinations) {
      let bytes = fs.readFileSync(resolveInside(snapshot,source));
      if (relative === 'active-theme/theme.json') {
        // Whitespace changes the watcher's source fingerprint on every restore.
        const stampWhitespace = Date.now().toString(2).replace(/0/g,' ').replace(/1/g,'\t');
        bytes = Buffer.concat([bytes,Buffer.from('\n'+stampWhitespace+'\n')]);
      }
      writeAtomic(resolveInside(stateRoot,relative),bytes);
    }
  } catch (error) {
    // Restore pre-existing files after a partial write. Newly copied unused images
    // may remain, but the restored theme metadata no longer references them.
    for (const {destination,previous} of prior) if(previous) writeAtomic(destination,previous);
    throw error;
  }
  fs.writeFileSync(path.join(backup,'restore-event.json'),JSON.stringify({
    restoredVersion:manifest.versionId,restoredAt:new Date().toISOString(),snapshot
  },null,2));
  console.log(JSON.stringify({pass:true,mode:'restore',label:manifest.label,backup,
    message:'Version One files restored. An active Dream Skin watcher applies them automatically.'}));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
