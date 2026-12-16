import fs from 'node:fs';
import path from 'node:path';
const workspace = 'C:/Users/12396/Documents/Codex/2026-10-20/hua-s';
const stateRoot = 'C:/Users/12396/AppData/Local/CodexDreamSkin';
const renderer = `${stateRoot}/engine/assets/renderer-inject.js`;
const backup = `${workspace}/work/dream-skin/continuous-backup-${Date.now()}`;
fs.mkdirSync(backup, {recursive:true});
fs.copyFileSync(renderer, `${backup}/renderer-inject.js`);
const extensionSource = './CodexDreamSkin/customizations/versions/rei-native-v1/ambient.png';
const extensionOutput = `${workspace}/outputs/绫波丽-延展背景.png`;
fs.copyFileSync(extensionSource, extensionOutput);
fs.mkdirSync(`${stateRoot}/customizations/rei-native`, {recursive:true});
fs.copyFileSync(extensionSource, `${stateRoot}/customizations/rei-native/ambient.png`);
const cssTemplate = fs.readFileSync(`${workspace}/work/dream-skin/continuous-layout.css`, 'utf8');
const css = cssTemplate.replace('__REI_AMBIENT_IMAGE__',
  `url("data:image/png;base64,${fs.readFileSync(extensionOutput).toString('base64')}")`);
let source = fs.readFileSync(renderer, 'utf8');
const start = source.indexOf('  // REI_NATIVE_LAYOUT:');
const end = source.indexOf('  // Only adapt declarations', start);
if (start < 0 || end < start || source.includes('REI_CONTINUOUS_GEOMETRY')) throw Error('Unexpected renderer state');
source = source.slice(0,start) +
  `  // REI_NATIVE_LAYOUT: continuous wallpaper; native geometry and unchanged source art.\n  if (THEME.id === "rei-crimson-ice") cssText = ${JSON.stringify(css)};\n` +
  source.slice(end);
const geometry = fs.readFileSync(`${workspace}/work/dream-skin/continuous-geometry.js`, 'utf8');
const marker = '  const ensure = ({ root: rootPass = true, scope: scopePass = false, parts: partPass = false } = {}) => {';
if (!source.includes(marker)) throw Error('Ensure marker missing');
source = source.replace(marker, geometry + '\n' + marker);
source = source.replace('    if (scopePass) refreshScope();', '    if (scopePass) refreshScope();\n    syncReiArtGeometry();');
source = source.replace('    removeParts();\n    removePredicates();', '    reiResizeObserver?.disconnect();\n    window.removeEventListener("resize", reiResizeHandler);\n    removeParts();\n    removePredicates();');
fs.writeFileSync(renderer, source);
for (const [index,directory] of [
  `${stateRoot}/active-theme`, `${stateRoot}/themes/rei-crimson-ice`,
  `${workspace}/outputs/rei-crimson-ice`
].entries()) {
  for (const file of ['theme.json','theme.css']) {
    fs.copyFileSync(path.join(directory,file), `${backup}/${index}-${file}`);
  }
  fs.writeFileSync(path.join(directory,'theme.css'),
    '[data-ds-part="sidebar"] {\n  background-color: rgba(13,16,22,0.12);\n}\n[data-ds-part="header"] {\n  background-color: rgba(13,16,22,0.18);\n}\n[data-ds-part="composer"] {\n  background-color: rgba(25,30,38,0.76);\n}\n');
  const jsonPath = path.join(directory,'theme.json');
  const theme = JSON.parse(fs.readFileSync(jsonPath,'utf8'));
  theme.colors.panel = 'rgba(13,16,22,0.12)';
  theme.colors.panelAlt = 'rgba(25,30,38,0.76)';
  fs.writeFileSync(jsonPath,JSON.stringify(theme,null,2)+'\n');
}
fs.writeFileSync(`${workspace}/outputs/原生布局样式.css`,cssTemplate.replace('__REI_AMBIENT_IMAGE__','url("./绫波丽-延展背景.png")'));
fs.writeFileSync(`${workspace}/work/dream-skin/continuous-backup-path.txt`,backup);
console.log(JSON.stringify({backup,extensionOutput,renderer,bytes:source.length},null,2));
