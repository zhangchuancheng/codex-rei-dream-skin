const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {chromium}=require('C:/Users/12396/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const workspace='C:/Users/12396/Documents/Codex/2026-10-20/hua-s';
const css=fs.readFileSync(path.join(workspace,'work/dream-skin/single-wallpaper.css'),'utf8');
const png=fs.readFileSync(path.join(workspace,'outputs/版本二-整图/background.png')).toString('base64');
const sha=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
(async()=>{
  const browser=await chromium.launch({headless:true,channel:'msedge'});
  try {
    const results=[];
    for(const viewport of [{width:1330,height:881},{width:1920,height:1080},{width:1024,height:768}]) {
      const page=await browser.newPage({viewport,deviceScaleFactor:1});
      await page.setContent(`<!doctype html><html data-dream-skin="active"><head><style>
        html,body{margin:0;width:100%;height:100%;overflow:hidden;}
        :root{--sidebar-width:290px;}
        aside{position:fixed;left:0;top:44px;bottom:0;width:var(--sidebar-width);}
        nav{height:100%;}
        main{position:fixed;left:var(--sidebar-width);right:0;top:44px;bottom:0;}
        header{position:fixed;top:0;left:0;width:100%;height:44px;}
        ${css}
        </style></head><body><header data-ds-part="header"></header>
        <aside data-ds-part="sidebar"><nav data-sidebar-navigation-root="true"></nav></aside>
        <main data-ds-part="main"><div data-ds-part="thread"></div></main></body></html>`);
      await page.evaluate(async(data)=>{
        const blob=await (await fetch('data:image/png;base64,'+data)).blob();
        const url=URL.createObjectURL(blob);
        document.documentElement.style.setProperty('--dream-skin-art',`url("${url}")`);
        const image=new Image();image.src=url;
        await image.decode();await document.fonts.ready;
      },png);
      const opened=await page.screenshot();
      await page.evaluate(()=>document.documentElement.style.setProperty('--sidebar-width','52px'));
      const closed=await page.screenshot();
      const pass=opened.equals(closed);
      results.push({viewport,expandedSidebar:290,collapsedSidebar:52,identicalBackgroundPixels:pass,
        expandedSha256:sha(opened),collapsedSha256:sha(closed)});
      if(viewport.width===1330) {
        fs.writeFileSync(path.join(workspace,'work/dream-skin/v2-layout-expanded.png'),opened);
        fs.writeFileSync(path.join(workspace,'work/dream-skin/v2-layout-collapsed.png'),closed);
      }
      await page.close();
    }
    const report={type:'isolated-css-layout-test',note:'Native Codex UI was not toggled by this test. Exact installed CSS was rendered over matching sidebar widths.',pass:results.every(x=>x.identicalBackgroundPixels),results};
    fs.writeFileSync(path.join(workspace,'work/dream-skin/v2-layout-test.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify(report,null,2));
    if(!report.pass)process.exitCode=1;
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
