import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const workspace='C:/Users/12396/Documents/Codex/2026-10-20/hua-s';
const stateRoot=path.join(process.env.LOCALAPPDATA,'CodexDreamSkin');
const output=path.join(workspace,'outputs','版本一');
if(fs.existsSync(output))throw Error('Version One already exists; will not overwrite a frozen version.');
for(const dir of ['runtime','theme','sources','verification'])fs.mkdirSync(path.join(output,dir),{recursive:true});
const copy=(from,to)=>fs.copyFileSync(from,path.join(output,to));
const active=JSON.parse(fs.readFileSync(path.join(stateRoot,'active-theme','theme.json'),'utf8'));
copy(path.join(stateRoot,'engine','assets','renderer-inject.js'),'runtime/renderer-inject.js');
copy(path.join(stateRoot,'active-theme',active.image),'theme/background.jpg');
copy(path.join(stateRoot,'active-theme','theme.css'),'theme/theme.css');
active.name='版本一 · 绫波丽';
active.image='background.jpg';
fs.writeFileSync(path.join(output,'theme','theme.json'),JSON.stringify(active,null,2)+'\n');
copy(path.join(stateRoot,'customizations','rei-native','ambient.png'),'ambient.png');
copy(path.join(workspace,'work','dream-skin','continuous-layout.css'),'sources/continuous-layout.css');
copy(path.join(workspace,'work','dream-skin','continuous-geometry.js'),'sources/continuous-geometry.js');
copy(path.join(workspace,'work','dream-skin','restore-v1.mjs'),'restore-v1.mjs');
// Windows PowerShell 5.1 needs BOM for the Chinese result dialog.
fs.writeFileSync(path.join(output,'恢复版本一.ps1'),
  '\uFEFF'+fs.readFileSync(path.join(workspace,'work','dream-skin','restore-v1-launcher.ps1'),'utf8'));
copy(path.join(workspace,'work','dream-skin','continuous-final.png'),'预览.png');
copy(path.join(workspace,'work','dream-skin','continuous-check-final.json'),'verification/layout.json');
copy(path.join(workspace,'work','dream-skin','continuous-verify.json'),'verification/dream-skin.json');
const readme=`# 版本一 · 绫波丽

这是用户于 2026-10-21 确认的版本一，后续修改请新建版本，不要覆盖本目录。

## 当前外观

- Codex 原生布局、字体和输入框位置。
- 停用主题附加标题和标语。
- 人物仍用原始图片，保持主内容区居中、原比例适配。
- AI 生成的外围背景延伸到顶栏、侧栏和底部，边缘羽化，整体低亮度。
- 侧栏、顶栏、输入框及底部衬板为半透明。

## 切回来

双击上一级目录的“切回版本一.lnk”即可。它会先校验快照和当前 Dream Skin 运行版本，自动备份当前文件，再恢复版本一。正在运行的 Dream Skin 会自动刷新，无需关闭 Codex。

恢复前的备份位于 %LOCALAPPDATA%\\CodexDreamSkin\\version-backups。

此快照面向本机 Dream Skin 1.5.21；如果以后 Dream Skin 升级导致恢复程序提示不兼容，应根据 sources 中的样式和原图重新适配，不要直接覆盖新版运行文件。快照没有包含聊天数据、登录凭据或 Codex 官方安装包。

## 文件

- theme/：原始人物图片、主题配置及经过验证的主题 CSS。
- ambient.png：AI 外围背景。
- runtime/renderer-inject.js：当前完整本地适配，含居中计算和连续背景样式。
- sources/：可读的样式及定位代码。
- 预览.png：这一版的实际界面截图。
- manifest.json：SHA-256 文件清单和运行时兼容性信息。
- 恢复版本一.ps1、restore-v1.mjs：恢复入口及实现。

恢复只处理本主题及 Dream Skin 的对应渲染文件，不修改 Codex 官方程序、聊天内容或账号配置。
`;
fs.writeFileSync(path.join(output,'使用说明.md'),readme);
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const files={};
function scan(dir,relative=''){
  for(const item of fs.readdirSync(dir,{withFileTypes:true})){
    const rel=relative?`${relative}/${item.name}`:item.name;
    if(item.isDirectory())scan(path.join(dir,item.name),rel);
    else files[rel]=sha(path.join(dir,item.name));
  }
}
scan(output);
const compatibility={};
for(const relative of ['scripts/injector.mjs','assets/selectors.json','assets/dream-skin.css']){
  compatibility[relative]=sha(path.join(stateRoot,'engine',relative));
}
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify({
  schemaVersion:1,versionId:'rei-native-v1',label:'版本一',themeId:'rei-crimson-ice',
  createdAt:new Date().toISOString(),engineVersion:fs.readFileSync(path.join(stateRoot,'engine','VERSION'),'utf8').trim(),
  sourceRuntimeRevision:'eec0b92f6d56bd467cbb',files,engineCompatibility:compatibility
},null,2)+'\n');
console.log(JSON.stringify({output,fileCount:Object.keys(files).length,label:'版本一'},null,2));
