import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const workspace='C:/Users/12396/Documents/Codex/2026-10-20/hua-s';
const stateRoot=path.join(process.env.LOCALAPPDATA,'CodexDreamSkin');
const output=path.join(workspace,'outputs','版本二-整图');
const v1=path.join(workspace,'outputs','版本一');
if(fs.existsSync(path.join(output,'manifest.json')))throw Error('V2 snapshot already saved');
let restore=fs.readFileSync(path.join(v1,'restore-v1.mjs'),'utf8')
  .replaceAll('rei-native-v1','rei-native-v2')
  .replaceAll('rei-crimson-ice','rei-crimson-ice-v2')
  .replaceAll('background.jpg','background.png')
  .replaceAll('Version One','Version Two')
  .replaceAll("path.join(snapshot, 'theme', 'theme.json')","path.join(snapshot, 'theme.json')")
  .replaceAll("path.join(snapshot, 'theme')","snapshot")
  .replaceAll("path.join(snapshot,'runtime','renderer-inject.js')","path.join(snapshot,'renderer-inject.js')")
  .replaceAll("'runtime/renderer-inject.js'","'renderer-inject.js'")
  .replaceAll("'theme/background.png'","'background.png'")
  .replaceAll("'theme/theme.css'","'theme.css'")
  .replaceAll("'theme/theme.json'","'theme.json'")
  .replace("    ['ambient.png','customizations/rei-native/ambient.png'],\n",'');
new Function(restore.replace(/^import .*;$/gm,'').replace("const snapshot = path.dirname(fileURLToPath(import.meta.url));","const snapshot = '.';"));
fs.writeFileSync(path.join(output,'restore-v2.mjs'),restore);
const launcher=fs.readFileSync(path.join(v1,'恢复版本一.ps1'),'utf8').replace(/^\uFEFF/,'')
  .replaceAll('restore-v1.mjs','restore-v2.mjs').replaceAll('版本一','版本二');
fs.writeFileSync(path.join(output,'恢复版本二.ps1'),'\uFEFF'+launcher);
fs.copyFileSync(path.join(workspace,'work/dream-skin/single-wallpaper-live.png'),path.join(output,'预览.png'));
const verification={
  native:JSON.parse(fs.readFileSync(path.join(workspace,'work/dream-skin/single-wallpaper-verify.json'),'utf8')),
  currentRenderer:JSON.parse(fs.readFileSync(path.join(workspace,'work/dream-skin/single-wallpaper-live.json'),'utf8')),
  isolatedLayoutTest:JSON.parse(fs.readFileSync(path.join(workspace,'work/dream-skin/v2-layout-test.json'),'utf8'))
};
fs.writeFileSync(path.join(output,'验证记录.json'),JSON.stringify(verification,null,2));
fs.writeFileSync(path.join(output,'使用说明.md'),`# 版本二 · 单张整窗壁纸

本版使用 AI 扩展后的单张完整壁纸，人物和飘带已在同一张图内。壁纸统一按窗口居中，以 cover 覆盖全窗。侧栏开关不改变壁纸的位置和尺寸；窗口本身改变比例时，整张壁纸统一缩放裁切。

已移除版本一的双图叠加、羽化遮罩和跟随主内容区的定位逻辑。左栏、顶栏及相关表面没有背景模糊滤镜，保留原生布局与输入框，仍使用低亮度遮罩保证阅读。

使用上级目录“切到版本二.lnk”恢复此版；“切回版本一.lnk”仍可恢复用户此前确认的版本一。恢复前均自动备份当时的配置。版本一的快照及文件哈希未改动。

验证：当前 Codex 运行校验通过；实际展开侧栏截图已检查；三种窗口尺寸（1330×881、1920×1080、1024×768）的独立 CSS 布局测试中，侧栏宽度 290 与 52 时背景截图逐字节相同。该测试模拟布局，没有自动切换当前 Codex 的侧栏。

这张图片由 AI 在原图基础上扩展，不承诺与原图逐像素相同。它没有使用模糊接缝，也没有在运行时拼接第二张背景。

恢复适配 Dream Skin 1.5.21；更新后如提示不兼容，需要重新适配。本目录是本机恢复快照，包含额外运行文件，不是可直接通过托盘导入的标准主题 ZIP。
`);
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const files=Object.fromEntries(fs.readdirSync(output).filter(n=>fs.statSync(path.join(output,n)).isFile()).map(n=>[n,sha(path.join(output,n))]));
const engineCompatibility={};
for(const relative of ['scripts/injector.mjs','assets/selectors.json','assets/dream-skin.css']){
  engineCompatibility[relative]=sha(path.join(stateRoot,'engine',relative));
}
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify({
  schemaVersion:1,versionId:'rei-native-v2',label:'版本二',themeId:'rei-crimson-ice-v2',
  createdAt:new Date().toISOString(),engineVersion:'1.5.21',
  sourceRuntimeRevision:verification.currentRenderer.revision,files,engineCompatibility
},null,2));
console.log(JSON.stringify({output,files:Object.keys(files).length,version:'版本二'}));
