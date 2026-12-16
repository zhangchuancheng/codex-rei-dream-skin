import fs from 'node:fs';
const workspace='C:/Users/12396/Documents/Codex/2026-10-20/hua-s';
const stateRoot='C:/Users/12396/AppData/Local/CodexDreamSkin';
const renderer=`${stateRoot}/engine/assets/renderer-inject.js`;
const template=fs.readFileSync(`${workspace}/work/dream-skin/continuous-layout.css`,'utf8');
const css=template.replace('__REI_AMBIENT_IMAGE__',
  `url("data:image/png;base64,${fs.readFileSync(`${stateRoot}/customizations/rei-native/ambient.png`).toString('base64')}")`);
let source=fs.readFileSync(renderer,'utf8');
const start=source.indexOf('  // REI_NATIVE_LAYOUT:');
const end=source.indexOf('  // Only adapt declarations',start);
if(start<0||end<start)throw Error('Patch marker absent');
source=source.slice(0,start)+
  `  // REI_NATIVE_LAYOUT: continuous wallpaper; native geometry and unchanged source art.\n  if (THEME.id === "rei-crimson-ice") cssText = ${JSON.stringify(css)};\n`+source.slice(end);
fs.writeFileSync(renderer,source);
fs.writeFileSync(`${workspace}/outputs/原生布局样式.css`,template.replace('__REI_AMBIENT_IMAGE__','url("./绫波丽-延展背景.png")'));
// The watcher fingerprints file contents, so mtime alone does not reload a template.
fs.appendFileSync(`${stateRoot}/active-theme/theme.json`,'\n');
console.log('Updated continuous CSS and triggered theme hot reload.');
