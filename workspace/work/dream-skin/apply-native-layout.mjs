import fs from 'node:fs';
import path from 'node:path';

const workspace = 'C:/Users/12396/Documents/Codex/2026-10-20/hua-s';
const stateRoot = 'C:/Users/12396/AppData/Local/CodexDreamSkin';
const renderer = `${stateRoot}/engine/assets/renderer-inject.js`;
const backup = `${workspace}/work/dream-skin/native-backup-${Date.now()}`;
fs.mkdirSync(backup, { recursive: true });
fs.copyFileSync(renderer, `${backup}/renderer-inject.js`);
const css = fs.readFileSync(`${workspace}/work/dream-skin/native-layout.css`, 'utf8');
let source = fs.readFileSync(renderer, 'utf8');
const marker = '  const THEME = themeConfig && typeof themeConfig === "object" ? themeConfig : {};';
if (!source.includes(marker) || source.includes('REI_NATIVE_LAYOUT')) throw new Error('Unexpected renderer state');
source = source.replace(marker, `${marker}
  // REI_NATIVE_LAYOUT: theme-specific, reversible local adaptation.
  // Keep the native app geometry; omit stock hero ornaments and layout rules.
  if (THEME.id === "rei-crimson-ice") cssText = ${JSON.stringify(css)};
`);
fs.writeFileSync(renderer, source);
const directories = [
  `${stateRoot}/active-theme`,
  `${stateRoot}/themes/rei-crimson-ice`,
  `${workspace}/outputs/rei-crimson-ice`
];
for (const [index, directory] of directories.entries()) {
  for (const file of ['theme.json', 'theme.css']) {
    const target = path.join(directory, file);
    if (fs.existsSync(target)) fs.copyFileSync(target, `${backup}/${index}-${file}`);
  }
  const file = path.join(directory, 'theme.json');
  const theme = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  for (const key of ['brandSubtitle', 'tagline', 'projectPrefix', 'statusText', 'quote']) theme[key] = '';
  theme.colors.background = 'rgba(13,16,22,0.90)';
  theme.colors.panel = 'rgba(13,16,22,1)';
  theme.colors.panelAlt = 'rgba(25,30,38,1)';
  theme.colors.line = 'rgba(157,204,242,0.10)';
  fs.writeFileSync(path.join(directory, 'theme.css'), '[data-ds-part="sidebar"] {\n  background-color: rgba(13,16,22,1);\n}\n[data-ds-part="header"] {\n  background-color: rgba(13,16,22,1);\n}\n[data-ds-part="composer"] {\n  background-color: rgba(25,30,38,1);\n}\n');
  fs.writeFileSync(file, `${JSON.stringify(theme, null, 2)}\n`);
}
fs.writeFileSync(`${workspace}/work/dream-skin/native-backup-path.txt`, backup);
console.log(JSON.stringify({ renderer, backup, themes: directories }, null, 2));
