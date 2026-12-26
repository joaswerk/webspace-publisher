import { test } from "node:test";
import assert from "node:assert/strict";
import { ExternalFetcher } from "../src/assets/externalAssets";
import {
	loadMainSite,
	MainSiteCache,
	MainSiteData,
	parseMainSite,
	renderSiteHeader,
} from "../src/site/mainSite";
import { foreignRefs, prepareSiteStyles } from "../src/site/siteStyles";

const BASE = "https://haupt.example/";
export const MAIN_HTML = `<!doctype html><html><head>
<!-- <link rel="stylesheet" href="/kommentar.css"> -->
<link rel="stylesheet" href="/css/font.css?v=11"><link rel="stylesheet" href="/css/main.css?v=12">
<link rel="stylesheet" href="https://fremd.example/x.css"><script>var s='<ul id="wbk-main-nav">';</script>
</head><body>
<header id="tpl-header"><div class="nav-box"><nav>
<ul id="wbk-main-nav" class="wbk-nav">
<li class="active"><a href="/">Start</a></li>
<li class="hasChildren wbk-x"><a class="top" href="/kurse/">Kurse &amp; Mehr</a>
  <ul class="sub"><li><a href="/kurse/a.html">Kurs A</a></li><li><a href="kurse/b.html">Kurs B</a></li></ul></li>
<li><a href="https://extern.example/">Extern</a></li>
<li><a href="javascript:alert(1)">Böse</a></li>
</ul></nav></div></header>
<div id="wbk-content"><div class="wbk-inner-content">x</div></div>
<div id="wbk-footer"><div class="wbk-inner-content"><div class="row"><a href="/impressum.html" onclick="x()">Impressum</a></div> <a href="/datenschutz.html">Datenschutz</a></div></div>
</body></html>`;

test("Hauptseite: Menü mit Untermenü, Klassen, Entities, sichere Links", () => {
	const d = parseMainSite(MAIN_HTML, BASE);
	assert.deepEqual(d.items.map((i) => i.label), ["Start", "Kurse & Mehr", "Extern", "Böse"]);
	assert.equal(d.navClass, "wbk-nav");
	assert.deepEqual(d.items[1].children.map((c) => c.label), ["Kurs A", "Kurs B"]);
	assert.equal(d.items[1].children[1].href, "https://haupt.example/kurse/b.html");
	assert.deepEqual(d.items[1].liClasses, ["hasChildren", "wbk-x"]);
	assert.equal(d.items[1].aClass, "top");
	assert.equal(d.items[1].subClass, "sub");
	assert.equal(d.items[3].href, "#", "javascript: wird entschärft");
	assert.deepEqual(d.items[0].liClasses, [], "active wird nicht übernommen");
});

test("Hauptseite: nur Stylesheets der eigenen Domain, Kommentare/Skripte ignoriert", () => {
	const d = parseMainSite(MAIN_HTML, BASE);
	assert.deepEqual(d.stylesheets, [
		"https://haupt.example/css/font.css?v=11",
		"https://haupt.example/css/main.css?v=12",
	]);
	assert.deepEqual(d.foreignStylesheets, ["https://fremd.example/x.css"]);
});

test("Hauptseite: Footer vollständig (verschachtelte divs), absolute Links, ohne Handler", () => {
	const d = parseMainSite(MAIN_HTML, BASE);
	assert.match(d.footerHtml, /^<div id="wbk-footer">/);
	assert.match(d.footerHtml, /Datenschutz<\/a><\/div><\/div>$/);
	assert.match(d.footerHtml, /href="https:\/\/haupt\.example\/impressum\.html"/);
	assert.doesNotMatch(d.footerHtml, /onclick/);
});

test("Hauptseite: fehlendes Menü ist ein Fehler", () => {
	assert.throws(() => parseMainSite("<html><body>nix</body></html>", BASE), /Hauptmenü/);
});

test("Header: gleiche Struktur/IDs, aktive Seite und aktives Elternelement", () => {
	const d = parseMainSite(MAIN_HTML, BASE);
	const h = renderSiteHeader(d, "https://haupt.example/kurse/a.html");
	assert.match(h, /^<a href="#" id="wbk-mnav-button"/);
	assert.match(h, /<header id="tpl-header"><div class="nav-box" id="nav-box"><nav>/);
	assert.match(h, /<div id="wbk-anchoroffset"><\/div><\/div><\/header>$/);
	// Same inner structure as the main site: text in span.txt, arrow button for items with sub menu.
	assert.match(h, /<span class="txt">Kurs A<\/span>/);
	assert.match(h, /<\/a><button class="expand"[^>]*><svg[^>]*>.*?<\/svg><\/button><ul class="sub">/);
	assert.doesNotMatch(h, /<li><a[^>]*>[^<]*<\/a><button/);
	assert.match(h, /<ul id="wbk-main-nav" class="wbk-nav">/);
	assert.match(h, /<li class="hasChildren wbk-x activeParent"><a class="top"/);
	assert.match(h, /<li class="active"><a href="https:\/\/haupt\.example\/kurse\/a\.html" aria-current="page"><span class="txt">Kurs A/);
	assert.doesNotMatch(h, /<li class="active"><a[^>]*><span class="txt">Start/);
	assert.match(h, /<span class="txt">Kurse &amp; Mehr<\/span>/);
	const other = renderSiteHeader(d, "https://anders.example/seite.html");
	assert.doesNotMatch(other, /class="active/);
	assert.doesNotThrow(() => renderSiteHeader(d, ""));
});

function fetcherOf(files: Record<string, string>, calls: string[] = []): ExternalFetcher {
	return {
		fetch: async (url) => {
			calls.push(url);
			const body = files[url];
			if (body === undefined) {
				throw new Error("HTTP 404");
			}
			return { bytes: new TextEncoder().encode(body), contentType: "text/plain" };
		},
	};
}

function memCache(): MainSiteCache & { store: Map<string, MainSiteData> } {
	const store = new Map<string, MainSiteData>();
	return { store, get: (u) => store.get(u), set: (u, d) => void store.set(u, d) };
}

test("laden: frisch -> Cache füllen; Ausfall -> Cache mit Warnung; sonst null", async () => {
	const cache = memCache();
	const warns: string[] = [];
	const ok = await loadMainSite(BASE, fetcherOf({ [BASE]: MAIN_HTML }), cache, (m) => warns.push(m));
	assert.ok(ok);
	assert.equal(warns.length, 0);
	assert.ok(cache.store.has(BASE));

	const fromCache = await loadMainSite(BASE, fetcherOf({}), cache, (m) => warns.push(m));
	assert.equal(fromCache?.items.length, 4);
	assert.match(warns[0], /Zwischenspeicher/);

	const none = await loadMainSite(BASE, fetcherOf({}), memCache(), (m) => warns.push(m));
	assert.equal(none, null);
	assert.match(warns[1], /ohne Hauptseiten-Menü/);

	const bad = await loadMainSite("ftp://x", undefined, undefined, (m) => warns.push(m));
	assert.equal(bad, null);
});

const FONT_CSS = `@font-face{font-family:A;src:url("fonts/a.woff2") format("woff2"),url(/fonts/a.ttf)}`;
const MAIN_CSS = `body{background:url(img/bg.png)}@import "extra.css";`;

test("CSS: Fremd-Hosts werden erkannt", () => {
	assert.deepEqual(foreignRefs(`@import url(https://fonts.example/c.css); a{b:url(x.png)}`, "https://haupt.example/a.css", "https://haupt.example"), ["https://fonts.example"]);
});

test("CSS link-Modus: eigene Sheets verlinkt, Sheet mit Fremd-Host verworfen", async () => {
	const warns: string[] = [];
	const res = await prepareSiteStyles(
		["https://haupt.example/css/font.css?v=1", "https://haupt.example/css/bad.css"],
		"link",
		fetcherOf({
			"https://haupt.example/css/font.css?v=1": FONT_CSS,
			"https://haupt.example/css/bad.css": "@font-face{src:url(https://fonts.gstatic.com/x.woff2)}",
		}),
		(m) => warns.push(m),
	);
	assert.deepEqual(res.hrefs, ["https://haupt.example/css/font.css?v=1"]);
	assert.equal(res.files.length, 0);
	assert.match(warns.join("\n"), /fonts\.gstatic\.com.*NICHT/);
});

test("CSS kopie-Modus: Schriften kopiert, andere Verweise absolut", async () => {
	const warns: string[] = [];
	const res = await prepareSiteStyles(
		["https://haupt.example/css/font.css", "https://haupt.example/css/main.css"],
		"copy",
		fetcherOf({
			"https://haupt.example/css/font.css": FONT_CSS,
			"https://haupt.example/css/fonts/a.woff2": "W2",
			"https://haupt.example/fonts/a.ttf": "TT",
			"https://haupt.example/css/main.css": MAIN_CSS,
		}),
		(m) => warns.push(m),
	);
	assert.deepEqual(res.hrefs, ["site-css/font.css", "site-css/main.css"]);
	const paths = res.files.map((f) => f.path).sort();
	assert.deepEqual(paths, ["site-css/font.css", "site-css/fonts/a-2.ttf".replace("a-2.ttf", "a.ttf"), "site-css/fonts/a.woff2", "site-css/main.css"].sort());
	const font = res.files.find((f) => f.path === "site-css/font.css")?.text as string;
	assert.match(font, /url\("fonts\/a\.woff2"\)/);
	assert.match(font, /url\("fonts\/a\.ttf"\)/);
	const main = res.files.find((f) => f.path === "site-css/main.css")?.text as string;
	assert.match(main, /url\("https:\/\/haupt\.example\/css\/img\/bg\.png"\)/);
	assert.match(main, /@import "https:\/\/haupt\.example\/css\/extra\.css"/);
	assert.equal(warns.length, 0);
});

test("Hauptseite: Body- und Inhaltsklassen werden übernommen (ohne Menüzustand)", () => {
	const html = MAIN_HTML.replace("<body>", '<body class="wbk-mnav-opened wbk-no-logo wbk-has-mainnav">').replace(
		'<div id="wbk-content">',
		'<div id="wbk-content" class="ct cm">',
	);
	const d = parseMainSite(html, BASE);
	assert.equal(d.bodyClass, "wbk-no-logo wbk-has-mainnav");
	assert.equal(d.contentClass, "ct cm");
});
