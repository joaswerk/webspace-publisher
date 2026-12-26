import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSite, PageRenderer } from "../src/export/siteBuilder";
import { findMissingIndexPages, indexPageTemplate, prettifyFolderName, scanSites } from "../src/discovery/siteScanner";
import { MemIO, MemTarget, yaml } from "./fixtures";

const B = "_WebPublish/sites/s";
const TEMPLATE =
	'<html lang="{{LANG}}"><head><title>{{TITLE}}</title>{{STYLESHEET_HREF}}</head><body><header class="aip-header">{{MENU}}</header><main class="aip-main"><article>{{META_INFO}}{{CONTENT}}{{PREV_NEXT}}</article></main>{{FOOTER}}</body></html>';

function vault(files: Record<string, string>, siteExtra = ""): MemIO {
	const io = new MemIO();
	io.files.set(`${B}/_site.md`, `---\nsite_name: "S"\nsite_id: "s"\npublic_base_url: "https://a.example/s/"\nremote_path: "/x/"\n${siteExtra}---\n`);
	io.files.set("_WebPublish/_templates/default/template.html", TEMPLATE);
	io.files.set("_WebPublish/_templates/default/style.css", "body{}");
	for (const [p, c] of Object.entries(files)) {
		io.files.set(`${B}/${p}`, c);
	}
	return io;
}
const note = (title: string, order = 1, extra = "") => `---\ntitle: ${title}\norder: ${order}\n${extra}---\n\nText ${title}\n`;
const renderer: PageRenderer = { render: async (md) => `<div>${md}</div>` };
async function run(io: MemIO) {
	const md = [...io.files.keys()].filter((p) => p.endsWith(".md"));
	const { sites } = scanSites({ listMarkdownFiles: () => md });
	const out = new MemTarget();
	const report = await buildSite(
		{ site: sites[0], markdownFiles: md, allFiles: [...io.files.keys()] },
		io,
		out,
		renderer,
		{ parseYaml: yaml, legalDefaults: { impressum: "https://x.de", datenschutz: "https://x.de" } },
	);
	return { out, report, site: sites[0] };
}

test("Scanner: beliebig tiefe Ordner, ohne index.md, %-Ordner und template/ ausgeschlossen", () => {
	const { sites } = scanSites({
		listMarkdownFiles: () => [
			`${B}/_site.md`,
			`${B}/a/n1.md`,
			`${B}/a/b/n2.md`,
			`${B}/a/b/c/n3.md`,
			`${B}/%geheim/n4.md`,
			`${B}/a/%entwurf/n5.md`,
			`${B}/template/vorlage.md`,
			`${B}/lose-notiz.md`,
		],
	});
	const s = sites[0].series;
	assert.deepEqual(s.map((x) => x.seriesPath.slice(B.length + 1)), ["a", "a/b", "a/b/c"]);
	assert.deepEqual(s.map((x) => x.parentPath?.slice(B.length + 1) ?? null), [null, "a", "a/b"]);
	assert.ok(s.every((x) => !x.hasIndexFile));
});

test("fehlende Indexseiten werden gefunden, Vorlage und Ordnernamen", () => {
	const missing = findMissingIndexPages({
		listMarkdownFiles: () => [`${B}/_site.md`, `${B}/a/index.md`, `${B}/a/b/n.md`, `${B}/%x/n.md`, `${B}/a/b/c/n.md`],
	});
	assert.deepEqual(missing.map((m) => m.indexPath.slice(B.length + 1)), ["a/b/index.md", "a/b/c/index.md"]);
	assert.equal(prettifyFolderName("reihe-a"), "Reihe A");
	assert.equal(prettifyFolderName("01_einstieg"), "Einstieg");
	assert.equal(indexPageTemplate("reihe-a"), '---\ntitle: "Reihe A"\noverview: true\n---\n\nSERIES_LIST\n');
});

const TREE = {
	"reihe-a/01-start.md": note("Start"),
	"reihe-a/unter/02-tief.md": note("Tief"),
	"reihe-a/unter/innen/03-innen.md": note("Innen"),
	"reihe-b/01-b.md": note("B1"),
	"%privat/geheim.md": note("Geheim"),
};

test("Ordnerbaum: Seiten und Übersichten entstehen auch ohne index.md, verschachtelte Pfade", async () => {
	const { out, report } = await run(vault(TREE));
	for (const f of [
		"s/reihe-a/index.html",
		"s/reihe-a/01-start.html",
		"s/reihe-a/unter/index.html",
		"s/reihe-a/unter/02-tief.html",
		"s/reihe-a/unter/innen/index.html",
		"s/reihe-a/unter/innen/03-innen.html",
		"s/reihe-b/index.html",
	]) {
		assert.ok(out.files.has(f), f);
	}
	assert.ok(![...out.files.keys()].some((k) => /privat|geheim/i.test(k)), "%-Ordner wird nie exportiert");
	assert.deepEqual(report.series.map((x) => x.name), ["reihe-a", "reihe-a/unter", "reihe-a/unter/innen", "reihe-b"]);
	const idx = out.text("s/reihe-a/index.html");
	assert.match(idx, /<title>Reihe A<\/title>/);
	assert.match(idx, /<a href="\.\.\/reihe-a\/01-start\.html">Start<\/a>/);
	assert.match(idx, /<li class="aip-series-folder"><a href="\.\.\/reihe-a\/unter\/index\.html">Unter<\/a>/);
	assert.match(out.text("s/reihe-a/unter/innen/03-innen.html"), /href="\.\.\/\.\.\/\.\.\/style\.css"/);
	assert.match(out.text("s/reihe-a/unter/innen/03-innen.html"), /href="\.\.\/\.\.\/\.\.\/assets|href="\.\.\/\.\.\/\.\.\/style\.css"/);
	assert.match(out.text("s/sitemap.xml"), /reihe-a\/unter\/innen\/03-innen\.html/);
});

test("Navigation: verschachtelte Liste, aktiv/Eltern markiert, Standard Leiste", async () => {
	const { out } = await run(vault(TREE));
	const p = out.text("s/reihe-a/unter/02-tief.html");
	assert.match(p, /<div class="aip-nav aip-nav--bar"/);
	assert.match(p, /<li class="aip-tree-item aip-tree-item--parent aip-tree-item--has-children"><a href="\.\.\/\.\.\/reihe-a\/index\.html">Reihe A<\/a><ul>/);
	assert.match(p, /<li class="aip-tree-item aip-tree-item--active aip-tree-item--has-children"><a href="\.\.\/\.\.\/reihe-a\/unter\/index\.html">Unter<\/a>/);
	assert.match(p, /<li class="aip-tree-item"><a href="\.\.\/\.\.\/reihe-b\/index\.html">Reihe B<\/a><\/li>/);
	assert.doesNotMatch(p, /aria-current/, "Artikel ist nicht die Übersicht");
	assert.match(out.text("s/reihe-a/unter/index.html"), /aria-current="page">Unter<\/a>/);
	assert.match(p, /\.aip-nav--bar \.aip-tree ul/, "CSS wird eingefügt");
});

test("overview: false -> keine Seite, Ordner nur als Überschrift, Inhalte bleiben erreichbar", async () => {
	const io = vault({
		...TREE,
		"reihe-a/unter/index.md": "---\ntitle: Unterthemen\noverview: false\n---\n\nSERIES_LIST\n",
	});
	const { out } = await run(io);
	assert.ok(!out.files.has("s/reihe-a/unter/index.html"));
	assert.ok(out.files.has("s/reihe-a/unter/02-tief.html"));
	assert.doesNotMatch(out.text("s/sitemap.xml"), /unter\/index\.html/);
	const a = out.text("s/reihe-a/index.html");
	assert.match(a, /<li class="aip-series-folder"><strong>Unterthemen<\/strong>\n<ul class="aip-series-list">[\s\S]*unter\/02-tief\.html">Tief<\/a>/);
	const nav = out.text("s/reihe-a/01-start.html");
	assert.match(nav, /<span class="aip-tree-heading">Unterthemen<\/span>/);
	assert.doesNotMatch(out.text("s/reihe-a/unter/02-tief.html"), /aip-series-home/);
});

test("nav_layout: Site-Standard, Überschreiben im Index (vererbt), none", async () => {
	const side = await run(vault(TREE, 'nav_layout: "sidebar"\n'));
	const p = side.out.text("s/reihe-b/01-b.html");
	assert.match(p, /<article><div class="aip-nav aip-nav--sidebar"/);
	assert.doesNotMatch(p, /<header class="aip-header"><div class="aip-menu"[^>]*><\/div><div class="aip-nav/);

	const mixed = await run(
		vault({ ...TREE, "reihe-a/index.md": "---\ntitle: A\nnav_layout: none\n---\n\nSERIES_LIST\n" }, 'nav_layout: "sidebar"\n'),
	);
	assert.doesNotMatch(mixed.out.text("s/reihe-a/unter/02-tief.html"), /aip-nav/, "none wird an Unterordner vererbt");
	assert.match(mixed.out.text("s/reihe-b/01-b.html"), /aip-nav--sidebar/);
	await assert.rejects(run(vault(TREE, 'nav_layout: "links"\n')), /nav_layout/);
});
