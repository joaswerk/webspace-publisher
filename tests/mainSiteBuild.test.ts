import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSite, PageRenderer } from "../src/export/siteBuilder";
import { SiteInfo } from "../src/discovery/siteScanner";
import { MainSiteData } from "../src/site/mainSite";
import { MemIO, MemTarget, minimalPng, yaml } from "./fixtures";
import { MAIN_HTML } from "./mainSite.test";

const BASE = "_WebPublish/sites/s";
const site = (): SiteInfo => ({
	sitePath: BASE,
	id: "s",
	siteConfigPath: `${BASE}/_site.md`,
	series: [{ seriesPath: `${BASE}/r`, name: "r", indexPath: `${BASE}/r/index.md`, hasIndexFile: true, parentPath: null }],
});
const TEMPLATE =
	'<html lang="{{LANG}}"><head><title>{{TITLE}}</title>{{STYLESHEET_HREF}}</head><body><header class="aip-header">{{MENU}}</header><main class="aip-main"><article>{{META_INFO}}{{CONTENT}}{{PREV_NEXT}}</article></main>{{FOOTER}}</body></html>';

function vault(siteExtra: string, noteExtra = "", body = "Text"): MemIO {
	const io = new MemIO();
	io.files.set(
		`${BASE}/_site.md`,
		`---\nsite_name: "S"\nsite_id: "s"\npublic_base_url: "https://haupt.example/kurse/"\nremote_path: "/x/"\n${siteExtra}---\n`,
	);
	io.files.set(`${BASE}/r/index.md`, "---\ntitle: R\n---\n\nSERIES_LIST\n");
	io.files.set(`${BASE}/r/a.md`, `---\ntitle: A\norder: 1\n${noteExtra}---\n\n${body}\n`);
	io.files.set("_WebPublish/_templates/default/template.html", TEMPLATE);
	io.files.set("_WebPublish/_templates/default/style.css", "body{}");
	io.files.set("img/banner.png", minimalPng());
	io.files.set("img/bg.png", minimalPng());
	return io;
}

const renderer: PageRenderer = { render: async (md) => `<div>${md}</div>` };
const opts = (extra: Record<string, unknown> = {}) => ({
	parseYaml: yaml,
	legalDefaults: { impressum: "https://joaswerk.de", datenschutz: "https://joaswerk.de" },
	...extra,
});
const run = async (io: MemIO, extra: Record<string, unknown> = {}) => {
	const out = new MemTarget();
	const report = await buildSite(
		{ site: site(), markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")), allFiles: [...io.files.keys()] },
		io,
		out,
		renderer,
		opts(extra),
	);
	return { out, report };
};
const fetcher = (files: Record<string, string>) => ({
	fetch: async (url: string) => {
		if (files[url] === undefined) {
			throw new Error("HTTP 404");
		}
		return { bytes: new TextEncoder().encode(files[url]), contentType: "" };
	},
});
const FILES = {
	"https://haupt.example/": MAIN_HTML,
	"https://haupt.example/css/font.css?v=11": "@font-face{src:url(fonts/a.woff2)}",
	"https://haupt.example/css/fonts/a.woff2": "W",
	"https://haupt.example/css/main.css?v=12": "body{}",
};

test("Hauptseite: Seite hat Menü, Footer, Stylesheets, Wrapper und Skript", async () => {
	const { out, report } = await run(vault('main_site: "https://haupt.example/"\n'), { externalFetcher: fetcher(FILES) });
	const page = out.text("s/r/a.html");
	assert.match(page, /<header id="tpl-header">/);
	assert.doesNotMatch(page, /<header class="aip-header">/);
	assert.match(page, /<li class="hasChildren wbk-x activeParent"><a class="top" href="https:\/\/haupt\.example\/kurse\/"/, "Menüpunkt über der Unterseite markiert");
	assert.match(page, /<link rel="stylesheet" href="https:\/\/haupt\.example\/css\/font\.css\?v=11">/);
	assert.match(page, /href="https:\/\/haupt\.example\/css\/main\.css\?v=12"/);
	assert.doesNotMatch(page, /fremd\.example/);
	assert.match(page, /<main class="aip-main"><div id="wbk-content" class="ct cm"><div class="wbk-inner-content"><div class="wbk-widget wbk-widget-text"><div class="wbk-widget-content wbk-widget-content-text"><div><article>/);
	assert.match(page, /<script>\(function\(\)/);
	assert.match(page, /<div id="wbk-footer">.*Datenschutz<\/a><\/div><\/div>/s);
	assert.doesNotMatch(page, /projekt\.example|joaswerk\.de/, "Hauptseiten-Footer ersetzt den Standard-Footer");
	assert.ok(page.indexOf('href="https://haupt.example/css/main.css') < page.indexOf("</head>"));
	assert.deepEqual(report.warnings.map((w) => w.message.replace(/:.*/, "")), [
		"Stylesheets anderer Hosts auf der Hauptseite wurden ignoriert",
	]);
	assert.match(page, /--aip-max-width:720px/, "feste Standardbreite 720 px");
	assert.match(page, /body #wbk-content \.wbk-inner-content\{max-width:720px !important/, "Breite schlägt die Regel der Hauptseite");
	assert.match(page, /<footer><div id="wbk-footer">/, "Footer in <footer>-Hülle");
	assert.match(page, /<html lang="de" class="nojs">/);
	assert.match(page, /<body class="wbk-mnav-closed [^"]*wbk-has-mainnav/, "Body-Klassen der Hauptseite");
	assert.match(page, /id="wbk-mnav-button"/);
});

test("Hauptseite: Unterordner-Seite verlinkt style.css relativ, Kopie-Modus schreibt site-css", async () => {
	const { out, report } = await run(vault('main_site: "https://haupt.example/"\ncss_mode: "copy"\n'), { externalFetcher: fetcher(FILES) });
	const page = out.text("s/r/a.html");
	assert.match(page, /<link rel="stylesheet" href="\.\.\/site-css\/font\.css">/);
	assert.ok(out.files.has("s/site-css/font.css"));
	assert.ok(out.files.has("s/site-css/fonts/a.woff2"));
	assert.ok(report.written.includes("s/site-css/main.css"));
	assert.doesNotMatch(page, /haupt\.example\/css\//);
});

test("Hauptseite nicht erreichbar: Cache oder Export ohne Menü mit Warnung", async () => {
	const none = await run(vault('main_site: "https://haupt.example/"\n'), { externalFetcher: fetcher({}) });
	assert.match(none.out.text("s/r/a.html"), /aip-header/);
	assert.ok(none.report.warnings.some((w) => /ohne Hauptseiten-Menü/.test(w.message)));

	let cached: MainSiteData | undefined;
	await run(vault('main_site: "https://haupt.example/"\n'), {
		externalFetcher: fetcher(FILES),
		mainSiteCache: { get: () => cached, set: (_u: string, d: MainSiteData) => void (cached = d) },
	});
	assert.ok(cached);
	const fallback = await run(vault('main_site: "https://haupt.example/"\n'), {
		externalFetcher: fetcher({}),
		mainSiteCache: { get: () => cached, set: () => undefined },
	});
	assert.match(fallback.out.text("s/r/a.html"), /<header id="tpl-header">/);
	assert.ok(fallback.report.warnings.some((w) => /Zwischenspeicher/.test(w.message)));
});

test("ohne main_site: unverändert, Lesezeit aus, nur das kleine Navigations-Skript", async () => {
	const { out } = await run(vault(""));
	const page = out.text("s/r/a.html");
	assert.match(page, /<header class="aip-header"><div class="aip-menu"/);
	assert.doesNotMatch(page, /Lesezeit|wbk-content/);
	assert.equal((page.match(/<script/g) ?? []).length, 1, "nur das Navigations-Skript");
});

test("Lesezeit per Seite und Site, Seite überschreibt Site", async () => {
	const siteOn = await run(vault("reading_time: true\n"));
	assert.match(siteOn.out.text("s/r/a.html"), /Min\. Lesezeit/);
	const pageOff = await run(vault("reading_time: true\n", "reading_time: false\n"));
	assert.doesNotMatch(pageOff.out.text("s/r/a.html"), /Lesezeit/);
	const pageOn = await run(vault("", "reading_time: true\n"));
	assert.match(pageOn.out.text("s/r/a.html"), /Min\. Lesezeit/);
});

test("Banner (voll/inhalt), Hintergrund und Breite", async () => {
	const full = await run(vault('banner: "img/banner.png"\nbackground_color: "#eef"\nbackground_image: "img/bg.png"\ncontent_width: "1000px"\n'));
	const p = full.out.text("s/r/a.html");
	assert.match(p, /<div class="aip-banner aip-banner--full"><img src="\.\.\/assets\/banner\.[0-9a-f]{8}\.png"/);
	assert.match(p, /body\{background-color:#eef;background-image:url\("\.\.\/assets\/bg\.[0-9a-f]{8}\.png"\)/);
	assert.match(p, /--aip-max-width:1000px/);
	assert.ok(full.report.assets.some((a) => /banner\.png/.test(a.source)) && full.report.assets.some((a) => /bg\.png/.test(a.source)));

	const content = await run(vault('banner: "img/banner.png"\nbanner_width: "content"\n'));
	assert.match(content.out.text("s/r/a.html"), /<article><div class="aip-banner aip-banner--content">/);

	const pageLevel = await run(vault('banner: "img/banner.png"\n', 'banner: "img/bg.png"\nbackground_color: "red"\n'));
	assert.match(pageLevel.out.text("s/r/a.html"), /assets\/bg\.[0-9a-f]{8}\.png"/);
	assert.match(pageLevel.out.text("s/r/a.html"), /body\{background-color:red\}/);

	const missing = await run(vault('banner: "img/fehlt.png"\n'));
	assert.ok(missing.report.warnings.some((w) => /Banner "img\/fehlt\.png"/.test(w.message)));
});

test("Bild-neben-Text und Bild-Link im Seitenaufbau", async () => {
	const body = "![A](img/bg.png)[Ziel](https://x.de)";
	const { out } = await run(vault("", "", body));
	assert.match(out.text("s/r/a.html"), /\[<img[^>]*>\]\(https:\/\/x\.de "Ziel"\)/);
});
