const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const url = 'file://' + path.resolve('out/v/vedanta-lehre/a.html');
  for (const w of [390, 1200]) {
    const p = await b.newPage({ viewport: { width: w, height: 800 } });
    await p.goto(url);
    console.log(w, await p.evaluate(() => {
      const r = s => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; };
      const p1 = document.querySelector('article p');
      return { vw: innerWidth, article: r('article'), p: r('article p'), inner: r('.wbk-inner-content'), overflowX: document.documentElement.scrollWidth > innerWidth };
    }));
  }
  await b.close();
})();
