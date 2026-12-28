const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const url = 'file://' + path.resolve('out/v/vedanta-lehre/a.html');
  // Desktop
  let p = await b.newPage({ viewport: { width: 1200, height: 800 } });
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  await p.goto(url);
  const info = await p.evaluate(() => {
    const q = s => document.querySelector(s);
    const r = el => el ? (({x,y,width,height}) => ({x:Math.round(x),y:Math.round(y),w:Math.round(width),h:Math.round(height)}))(el.getBoundingClientRect()) : null;
    const cs = (el, p) => el ? getComputedStyle(el)[p] : null;
    return {
      bodyClass: document.body.className, htmlClass: document.documentElement.className,
      navBox: r(q('#nav-box')), navPos: cs(q('#nav-box'),'position'),
      contentPadTop: q('#wbk-content').style.paddingTop,
      inner: r(q('#wbk-content .wbk-inner-content')),
      article: r(q('article')),
      h1: r(q('article h1')), p1: r(q('article p')),
      h1mt: cs(q('article h1'),'marginTop'), h1mb: cs(q('article h1'),'marginBottom'), pmb: cs(q('article p'),'marginBottom'),
      h2mt: cs(q('article h2'),'marginTop'),
      gap: r(q('.aip-gap')), img: r(q('article img')), imgCls: q('article img') && q('article img').className,
      footerEl: r(q('footer')), footerBg: cs(q('footer'),'backgroundColor'), footerMinH: cs(q('footer'),'minHeight'),
      firstContentTop: r(q('article')).y,
      menuTopItems: [...document.querySelectorAll('#wbk-main-nav > li > a')].map(a=>a.textContent+'@'+Math.round(a.getBoundingClientRect().x)),
      expandBtns: document.querySelectorAll('#wbk-main-nav button.expand').length,
      txtFontWeight: cs(q('#wbk-main-nav a'),'fontWeight'), txtFont: cs(q('#wbk-main-nav a'),'fontFamily'),
      mnavBtnDisplay: cs(q('#wbk-mnav-button'),'display'),
    };
  });
  console.log(JSON.stringify(info,null,1));
  await p.screenshot({ path: 'desk.png' });
  // desktop dropdown: hover Ressourcen
  const items = await p.$$('#wbk-main-nav > li.hasChildren');
  console.log('top items with children:', items.length);
  if (items[0]) { await items[0].hover(); await p.waitForTimeout(400);
    console.log('hover class:', await items[0].getAttribute('class'));
    console.log('submenu visible:', await items[0].$eval(':scope > ul', u => getComputedStyle(u).display)); }
  await p.screenshot({ path: 'desk-hover.png' });
  await p.close();
  // Mobile
  p = await b.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  await p.goto(url);
  const m = await p.evaluate(() => {
    const q = s => document.querySelector(s);
    const r = el => el ? (({x,y,width,height}) => ({x:Math.round(x),y:Math.round(y),w:Math.round(width),h:Math.round(height)}))(el.getBoundingClientRect()) : null;
    return { btn: r(q('#wbk-mnav-button')), btnPos: getComputedStyle(q('#wbk-mnav-button')).position, btnDisp: getComputedStyle(q('#wbk-mnav-button')).display,
      navLeft: r(q('#tpl-header nav')), navPos: getComputedStyle(q('#tpl-header nav')).position, cls: document.body.className.split(' ').filter(c=>c.startsWith('wbk-mnav')),
      article: r(q('article')), inner: r(q('#wbk-content .wbk-inner-content')), scrollW: document.documentElement.scrollWidth, vw: innerWidth };
  });
  console.log('MOBILE', JSON.stringify(m));
  await p.screenshot({ path: 'mob-closed.png' });
  await p.tap("#wbk-mnav-button"); await p.waitForTimeout(800);
  console.log('after tap body:', await p.evaluate(() => document.body.className.split(' ').filter(c=>c.startsWith('wbk-mnav'))), 'nav left', await p.evaluate(() => Math.round(document.querySelector('#tpl-header nav').getBoundingClientRect().x)));
  await p.screenshot({ path: 'mob-open.png' });
  // expand first item with children
  await p.screenshot({path:'mob-open.png'}); const ex = await p.$('#wbk-main-nav > li.hasChildren > button.expand'); console.log('btn rect', JSON.stringify(await ex.boundingBox()));
  if (ex) { await ex.tap({timeout:5000}); await p.waitForTimeout(400);
    console.log('expanded:', await p.evaluate(() => document.querySelector('#wbk-main-nav > li.hasChildren').className),
      'sub display:', await p.evaluate(() => getComputedStyle(document.querySelector('#wbk-main-nav > li.hasChildren > ul')).display));
    await p.screenshot({ path: 'mob-expanded.png' });
    // second level
    const ex2 = await p.$('#wbk-main-nav > li.hasChildren > ul > li.hasChildren > button.expand');
    if (ex2) { await ex2.tap({timeout:5000}); await p.waitForTimeout(300); console.log('lvl2 display:', await p.evaluate(() => getComputedStyle(document.querySelector('#wbk-main-nav li.hasChildren li.hasChildren > ul')).display)); await p.screenshot({ path: 'mob-expanded2.png' }); }
  }
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  console.log('after Esc body:', await p.evaluate(() => document.body.className.split(' ').filter(c=>c.startsWith('wbk-mnav'))));
  await b.close();
})();
