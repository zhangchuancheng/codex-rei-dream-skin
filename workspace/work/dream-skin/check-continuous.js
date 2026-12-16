(() => {
  const state = window.__CODEX_DREAM_SKIN_STATE__;
  if (state?.themeId !== 'rei-crimson-ice') throw Error('Unexpected renderer theme');
  const root = document.documentElement;
  const box = n => {
    const r=n.getBoundingClientRect(),s=getComputedStyle(n);
    return {x:r.x,y:r.y,w:r.width,h:r.height,bg:s.backgroundColor,
      image:s.backgroundImage.slice(0,100),display:s.display};
  };
  const main = [...document.querySelectorAll('[data-ds-part="main"],[data-ds-part="home"]')]
    .find(n=>!n.closest('[data-app-shell-active-page="false"]')&&n.getBoundingClientRect().width>0);
  const m=main.getBoundingClientRect(), ms=getComputedStyle(main);
  const border=k=>parseFloat(ms[k])||0;
  const aw=m.width-border('borderLeftWidth')-border('borderRightWidth');
  const ah=m.height-border('borderTopWidth')-border('borderBottomWidth');
  const expectedW=Math.min(aw,ah*16/9),expectedH=expectedW*9/16;
  const expected={left:m.x+border('borderLeftWidth')+(aw-expectedW)/2,
    top:m.y+border('borderTopWidth')+(ah-expectedH)/2,width:expectedW,height:expectedH};
  const actual=Object.fromEntries(Object.keys(expected).map(k=>[k,parseFloat(root.style.getPropertyValue('--ds-rei-art-'+k))]));
  const characterGeometryPass=Object.keys(expected).every(k=>Math.abs(actual[k]-expected[k])<.01);
  const sheet=state.styleSheet ? [...state.styleSheet.cssRules].map(x=>x.cssText).join('\n') : state.styleNode?.textContent;
  return {
    revision:state.revision,scope:state.scope,visibility:document.visibilityState,
    stylePresent:[...document.adoptedStyleSheets].includes(state.styleSheet),
    characterGeometryPass,expected,actual,
    viewport:{w:innerWidth,h:innerHeight},
    overflow:{x:root.scrollWidth>root.clientWidth,y:root.scrollHeight>root.clientHeight},
    body:box(document.body),
    artLayer:{left:getComputedStyle(document.body,'::before').left,
      top:getComputedStyle(document.body,'::before').top,
      width:getComputedStyle(document.body,'::before').width,
      height:getComputedStyle(document.body,'::before').height,
      pointerEvents:getComputedStyle(document.body,'::before').pointerEvents},
    themeOrnamentsAbsent:!sheet.includes('--dream-skin-name')&&!sheet.includes('--dream-skin-tagline'),
    parts:[...document.querySelectorAll('[data-ds-part]')]
      .filter(n=>['sidebar','header','main','home','composer'].includes(n.getAttribute('data-ds-part')))
      .map(n=>({part:n.getAttribute('data-ds-part'),...box(n)}))
  };
})()
