const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  for (const w of [390, 1200]) {
    const p = await b.newPage({ viewport: { width: w, height: 800 } });
    await p.goto('file://' + path.resolve('out/v/vedanta-lehre/a.html'));
    console.log(w, await p.evaluate(() => {
      const a = document.querySelector('article');
      a.insertAdjacentHTML('beforeend',
        '<h2 id="t1"><center>EINE EINFÜHRUNG</center></h2>' +
        '<div id="t2"><center><img width="100" height="40" style="background:#ccc"></center></div>' +
        '<p id="t3" align="right">rechts</p>' +
        '<div id="t4" style="text-align:center">mitte per style</div>');
      const ar = a.getBoundingClientRect(), out = {article:[Math.round(ar.left),Math.round(ar.right)]};
      for (const id of ['t1','t2','t3','t4']) {
        const e = document.getElementById(id);
        const tn = e.querySelector('img') || (e.querySelector('center')||e).firstChild; const r = document.createRange(); if (tn.nodeType===3) r.selectNodeContents(tn); else r.selectNode(tn);
        const rc = r.getBoundingClientRect();
        out[id] = [Math.round(rc.left), Math.round(rc.right)];
      }
      return out;
    }));
  }
  await b.close();
})();
