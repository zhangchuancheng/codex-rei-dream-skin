(() => {
  const state=window.__CODEX_DREAM_SKIN_STATE__;
  if(state?.themeId!=='rei-crimson-ice-v2')throw Error('Expected V2 theme');
  const s=getComputedStyle(document.body);
  const effects=[];
  for(const n of document.querySelectorAll('[data-ds-part="sidebar"], [data-ds-part="sidebar"] *, [data-sidebar-navigation-root="true"]')) {
    for(const pseudo of [null,'::before','::after']) {
      const q=getComputedStyle(n,pseudo);
      if(pseudo&&q.content==='none')continue;
      if(q.filter!=='none'||q.backdropFilter!=='none')effects.push({cls:n.className,pseudo,filter:q.filter,backdrop:q.backdropFilter});
    }
  }
  const box=n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}};
  const source=state.styleSheet?[...state.styleSheet.cssRules].map(r=>r.cssText).join('\n'):state.styleNode?.textContent;
  return {theme:state.themeId,revision:state.revision,visibility:document.visibilityState,
    wallpaper:{urlCount:(s.backgroundImage.match(/url\(/g)||[]).length,size:s.backgroundSize,
      position:s.backgroundPosition,attachment:s.backgroundAttachment,mask:s.maskImage,
      before:getComputedStyle(document.body,'::before').content,after:getComputedStyle(document.body,'::after').content,
      filter:s.filter,backdrop:s.backdropFilter},
    noSidebarBlur:effects.length===0,effects,
    noLegacyComposition:!source.includes('--ds-rei-art-')&&!source.includes('mask-image')&&
      ![...document.documentElement.style].some(p=>p.startsWith('--ds-rei-art-')),
    parts:[...document.querySelectorAll('[data-ds-part]')].filter(n=>['main','sidebar','composer','header'].includes(n.getAttribute('data-ds-part')))
      .map(n=>({part:n.getAttribute('data-ds-part'),...box(n),bg:getComputedStyle(n).backgroundColor})),
    overflow:{x:document.documentElement.scrollWidth>document.documentElement.clientWidth,
      y:document.documentElement.scrollHeight>document.documentElement.clientHeight}};
})()
