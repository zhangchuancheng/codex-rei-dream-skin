import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const workspace='C:/Users/12396/Documents/Codex/2026-10-20/hua-s';
const stateRoot=path.join(process.env.LOCALAPPDATA,'CodexDreamSkin');
const output=path.join(workspace,'outputs','版本二-整图');
if(fs.existsSync(output))throw Error('Version Two working directory already exists');
fs.mkdirSync(output,{recursive:true});
const generated='./CodexDreamSkin/customizations/versions/rei-native-v2/background.png';
fs.copyFileSync(generated,path.join(output,'background.png'));
const theme=JSON.parse(fs.readFileSync(path.join(stateRoot,'active-theme','theme.json'),'utf8'));
theme.id='rei-crimson-ice-v2';
theme.name='版本二 · 绫波丽整图';
theme.image='background.png';
theme.colors.background='rgba(13,16,22,0.88)';
theme.colors.panel='rgba(13,16,22,0)';
theme.colors.panelAlt='rgba(25,30,38,0.84)';
const safeCss='[data-ds-part="sidebar"] {\n  background-color: transparent;\n}\n[data-ds-part="header"] {\n  background-color: transparent;\n}\n[data-ds-part="composer"] {\n  background-color: rgba(25,30,38,0.84);\n}\n';
fs.writeFileSync(path.join(output,'theme.json'),JSON.stringify(theme,null,2)+'\n');
fs.writeFileSync(path.join(output,'theme.css'),safeCss);
const css=fs.readFileSync(path.join(workspace,'work','dream-skin','single-wallpaper.css'),'utf8');
fs.writeFileSync(path.join(output,'整窗样式.css'),css);
const renderer=path.join(stateRoot,'engine','assets','renderer-inject.js');
let source=fs.readFileSync(renderer,'utf8');
const backup=path.join(workspace,'work','dream-skin',`before-single-wallpaper-${Date.now()}`);
fs.mkdirSync(backup,{recursive:true});
fs.copyFileSync(renderer,path.join(backup,'renderer-inject.js'));
for(const file of ['theme.json','theme.css'])fs.copyFileSync(path.join(stateRoot,'active-theme',file),path.join(backup,file));
const start=source.indexOf('  // REI_NATIVE_LAYOUT:');
const end=source.indexOf('  // Only adapt declarations',start);
if(start<0||end<start)throw Error('Current native patch marker missing');
source=source.slice(0,start)+
  `  // REI_NATIVE_LAYOUT: V2 paints one complete image in window coordinates.\n  if (THEME.id === "rei-crimson-ice-v2") cssText = ${JSON.stringify(css)};\n`+source.slice(end);
const geometryStart=source.indexOf('  // REI_CONTINUOUS_GEOMETRY:');
const ensureStart=source.indexOf('  const ensure = ',geometryStart);
if(geometryStart<0||ensureStart<geometryStart)throw Error('Current geometry marker missing');
source=source.slice(0,geometryStart)+source.slice(ensureStart);
source=source.replace('    syncReiArtGeometry();\n','')
  .replace('    reiResizeObserver?.disconnect();\n    window.removeEventListener("resize", reiResizeHandler);\n','');
if(/reiResize|syncReiArtGeometry|--ds-rei-art/.test(source))throw Error('Old composition hooks remain');
new Function(source);
const check=spawnSync(process.execPath,[path.join(stateRoot,'engine','scripts','injector.mjs'),
  '--check-payload','--theme-dir',output],{encoding:'utf8',windowsHide:true});
if(check.status!==0)throw Error(check.stderr||check.stdout);
fs.writeFileSync(renderer,source);
fs.writeFileSync(path.join(output,'renderer-inject.js'),source);
for(const dir of [path.join(stateRoot,'themes',theme.id),path.join(stateRoot,'active-theme')]) {
  fs.mkdirSync(dir,{recursive:true});
  for(const file of ['background.png','theme.css','theme.json'])fs.copyFileSync(path.join(output,file),path.join(dir,file));
}
fs.writeFileSync(path.join(workspace,'work','dream-skin','single-wallpaper-backup-path.txt'),backup);
console.log(JSON.stringify({output,theme:theme.id,backup,oldGeometryRemoved:true,payloadCheck:JSON.parse(check.stdout)},null,2));
