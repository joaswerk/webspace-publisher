import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSite, PageRenderer } from "../src/export/siteBuilder";
import { SiteInfo } from "../src/discovery/siteScanner";
import { MemIO, MemTarget, minimalPng, yaml } from "./fixtures";

const SITE = "einfuehrung";
const BASE = `_WebPublish/sites/${SITE}`;
const series = (): SiteInfo => ({
	sitePath: BASE,
	id: SITE,
	siteConfigPath: `${BASE}/_site.md`,
	series: [
		{
			seriesPath: `${BASE}/reihe-a`,
			name: "reihe-a",
			indexPath: `${BASE}/reihe-a/index.md`, hasIndexFile: true, parentPath: null,
		},
	],
});

function setupVault(): MemIO {
	const io = new MemIO();
	io.files.set(
		`${BASE}/_site.md`,
		`---\nsite_name: "Einführungsprojekt"\nsite_id: "${SITE}"\nlanguage: "de"\npublic_base_url: "https://wissen.example.com/"\nremote_path: "/www/htdocs/acct/wissen/"\nimpressum_url: "https://projekt.example/impressum"\n---\n`,
	);
	io.files.set(
		`${BASE}/reihe-a/index.md`,
		"---\ntitle: \"Reihe A\"\n---\n\n# Reihe A\n\nSERIES_LIST\n",
	);
	io.files.set(
		`${BASE}/reihe-a/01-einstieg.md`,
		'---\ntitle: "Teil 1: Der Einstieg"\ndescription: "Erster Teil"\norder: 1\ndraft: false\n---\n\n# Teil 1\n\n[[01-einstieg#Details|zu den Details]] und [[entwurf]] sowie ![[bild.png]]\n',
	);
	io.files.set(
		`${BASE}/reihe-a/02-weiter.md`,
		'---\ntitle: "Teil 2"\norder: 2\n---\n\n# Teil 2\n\n| A | B |\n|---|---|\n| 1 | 2 |\n',
	);
	io.files.set(
		`${BASE}/reihe-a/99-entwurf.md`,
		'---\ntitle: "Entwurf"\norder: 99\ndraft: true\n---\n\n# Entwurf\n',
	);
	io.files.set(
		"_WebPublish/_templates/default/template.html",
		"<html><head><title>{{TITLE}}</title><meta name=\"robots\" content=\"{{ROBOTS}}\">{{STYLESHEET_HREF}}</head><body>{{MENU}} {{CONTENT}} {{PREV_NEXT}} {{FOOTER}}</body></html>",
	);
	io.files.set(
		"_WebPublish/_templates/default/style.css",
		"body { margin: 0; }",
	);
	io.files.set("bibliothek/bild.png", minimalPng());
	return io;
}

const renderer: PageRenderer = {
	render: async (md) => `<div>${md}</div>`,
};

const options = () => ({
	parseYaml: yaml,
	legalDefaults: { impressum: "https://joaswerk.de", datenschutz: "https://joaswerk.de" },
});

test("site build: pages, order, draft filter, SERIES_LIST, assets, style", async () => {
	const io = setupVault();
	const out = new MemTarget();
	const report = await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);

	assert.deepEqual(
		report.excludedDrafts,
		[`${BASE}/reihe-a/99-entwurf.md`],
	);
	assert.ok(report.warnings.some((w) => /Unaufgelöster Wikilink/.test(w.message)));
	const written = report.written;
	assert.ok(written.includes("einfuehrung/reihe-a/index.html"));
	assert.ok(written.includes("einfuehrung/reihe-a/01-einstieg.html"));
	assert.ok(written.includes("einfuehrung/reihe-a/02-weiter.html"));
	assert.ok(written.includes("einfuehrung/style.css"));
	assert.ok(written.some((p) => /^einfuehrung\/assets\/bild\.[0-9a-f]{8}\.png$/.test(p)));

	const index = out.text("einfuehrung/reihe-a/index.html");
	assert.doesNotMatch(index, /SERIES_LIST/);
	assert.match(index, /01-einstieg\.html/);
	assert.doesNotMatch(index, /99-entwurf/);

	const article = out.text("einfuehrung/reihe-a/01-einstieg.html");
	assert.match(
		article,
		/\[zu den Details\]\(\.\.\/reihe-a\/01-einstieg\.html#details\)/,
	);
	assert.match(article, /entwurf/);
	assert.match(article, /assets\/bild\.[0-9a-f]{8}\.png/);

	const sitemap = out.text("einfuehrung/sitemap.xml");
	assert.match(sitemap, /https:\/\/wissen\.example\.com\/reihe-a\/index\.html/);
	assert.doesNotMatch(sitemap, /entwurf/);

	const projectImpressum = article.match(/Impressum/);
	assert.ok(projectImpressum);
	assert.match(article, /projekt\.example\/impressum/);
});

test("site build: missing _site.md aborts with clear error", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.delete(`${BASE}/_site.md`);
	await assert.rejects(
		() =>
			buildSite(
				{
					site: series(),
					markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
					allFiles: [...io.files.keys()],
				},
				io,
				out,
				renderer,
				options(),
			),
		/_site\.md/,
	);
});

test("site build: slug collision aborts before writing", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.set(
		`${BASE}/reihe-a/02-weiter.md`,
		'---\ntitle: "Weiter"\nslug: "01-einstieg"\n---\n\nInhalt\n',
	);
	await assert.rejects(
		() =>
			buildSite(
				{
					site: series(),
					markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
					allFiles: [...io.files.keys()],
				},
				io,
				out,
				renderer,
				options(),
			),
		/Slug-Kollision/,
	);
	assert.equal(out.files.size, 0);
});

test("site build: out-of-scope transclusion is omitted and warned", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.set(
		`${BASE}/reihe-a/02-weiter.md`,
		'---\ntitle: "Teil 2"\norder: 2\n---\n\nVorher ![[geheim]] Nachher\n',
	);
	const report = await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	assert.ok(report.warnings.some((w) => /ausgelassen/.test(w.message)));
	const page = out.text("einfuehrung/reihe-a/02-weiter.html");
	assert.match(page, /Vorher\s+Nachher/);
});

test("site build: output goes to the target only, never into the source vault", async () => {
	const io = setupVault();
	const out = new MemTarget();
	const before = [...io.files.keys()].sort();
	await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	assert.deepEqual([...io.files.keys()].sort(), before);
	assert.ok(out.files.has("einfuehrung/reihe-a/index.html"));
});

function twoSeriesSetup(): { io: MemIO; site: SiteInfo } {
	const io = setupVault();
	io.files.set(
		`${BASE}/reihe-b/index.md`,
		'---\ntitle: "Reihe B"\n---\n\n# Reihe B\n\nSERIES_LIST\n',
	);
	// same file name as in reihe-a: must NOT collide across series
	io.files.set(
		`${BASE}/reihe-b/01-einstieg.md`,
		'---\ntitle: "B: Einstieg"\norder: 1\n---\n\n# B1\n',
	);
	const site = series();
	site.series.push({
		seriesPath: `${BASE}/reihe-b`,
		name: "reihe-b",
		indexPath: `${BASE}/reihe-b/index.md`, hasIndexFile: true, parentPath: null,
	});
	return { io, site };
}

test("site build: identical article names in different series do not collide", async () => {
	const { io, site } = twoSeriesSetup();
	const out = new MemTarget();
	await buildSite(
		{
			site,
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	assert.ok(out.files.has("einfuehrung/reihe-a/index.html"));
	assert.ok(out.files.has("einfuehrung/reihe-b/index.html"));
	assert.ok(out.files.has("einfuehrung/reihe-a/01-einstieg.html"));
	assert.ok(out.files.has("einfuehrung/reihe-b/01-einstieg.html"));
});

test("site build: slug collision inside one series still aborts and names the series", async () => {
	const { io, site } = twoSeriesSetup();
	io.files.set(
		`${BASE}/reihe-b/02-x.md`,
		'---\ntitle: "X"\nslug: "01-einstieg"\n---\n\nX\n',
	);
	const out = new MemTarget();
	await assert.rejects(
		() =>
			buildSite(
				{
					site,
					markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
					allFiles: [...io.files.keys()],
				},
				io,
				out,
				renderer,
				options(),
			),
		/Serie "reihe-b".*Slug-Kollision/s,
	);
	assert.equal(out.files.size, 0);
});

test("site build: partial export writes one series but keeps full menu and sitemap", async () => {
	const { io, site } = twoSeriesSetup();
	const out = new MemTarget();
	const report = await buildSite(
		{
			site,
			onlySeriesPaths: [`${BASE}/reihe-b`],
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	assert.ok(out.files.has("einfuehrung/reihe-b/index.html"));
	assert.ok(out.files.has("einfuehrung/reihe-b/01-einstieg.html"));
	assert.ok(!out.files.has("einfuehrung/reihe-a/index.html"));
	assert.deepEqual(report.series.map((s) => s.name), ["reihe-b"]);

	const page = out.text("einfuehrung/reihe-b/01-einstieg.html");
	assert.match(page, /reihe-a\/index\.html/, "Menü enthält die nicht exportierte Serie");
	assert.match(page, /reihe-b\/index\.html/);

	const sitemap = out.text("einfuehrung/sitemap.xml");
	assert.match(sitemap, /reihe-a\/index\.html/);
	assert.match(sitemap, /reihe-b\/index\.html/);
});

test("site build: robots noindex writes no sitemap", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.set(
		`${BASE}/_site.md`,
		`---\nsite_name: "X"\nsite_id: "${SITE}"\npublic_base_url: "https://wissen.example.com/"\nremote_path: "/w/"\nrobots: "noindex, nofollow"\n---\n`,
	);
	await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	assert.ok(!out.files.has("einfuehrung/sitemap.xml"));
});

test("site build: markdown image is exported as asset and tables are wrapped", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.set(
		`${BASE}/reihe-a/02-weiter.md`,
		'---\ntitle: "Teil 2"\norder: 2\n---\n\n![Foto](bibliothek/bild.png)\n',
	);
	const tableRenderer: PageRenderer = {
		render: async (md) =>
			`<p>${md}</p><table><tr><td>1</td></tr></table>`,
	};
	const report = await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		tableRenderer,
		options(),
	);
	assert.ok(report.written.some((p) => /assets\/bild\.[0-9a-f]{8}\.png$/.test(p)));
	const page = out.text("einfuehrung/reihe-a/02-weiter.html");
	assert.match(page, /\.\.\/assets\/bild\.[0-9a-f]{8}\.png/);
	assert.match(page, /<div class="aip-table-wrapper"><table>/);
});

test("site build: description fallback comes from the body, not the front matter", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.set(
		`${BASE}/reihe-a/02-weiter.md`,
		'---\ntitle: "Teil 2"\norder: 2\n---\n\nErster Satz des Artikels.\n',
	);
	io.files.set(
		"_WebPublish/_templates/default/template.html",
		'<html><head><meta name="description" content="{{DESCRIPTION}}"></head><body>{{CONTENT}}</body></html>',
	);
	await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	const page = out.text("einfuehrung/reihe-a/02-weiter.html");
	assert.match(page, /content="Erster Satz des Artikels\./);
	assert.doesNotMatch(page, /title:/);
});

test("site build: snippet_only notes are not published as pages and are reported", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.set(
		`${BASE}/reihe-a/03-nur-snippet.md`,
		'---\ntitle: "Nur Snippet"\norder: 3\nsnippet_only: true\n---\n\nText\n',
	);
	const report = await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	assert.ok(!out.files.has("einfuehrung/reihe-a/03-nur-snippet.html"));
	assert.deepEqual(report.excludedSnippetOnly, [`${BASE}/reihe-a/03-nur-snippet.md`]);
	assert.doesNotMatch(out.text("einfuehrung/reihe-a/index.html"), /Nur Snippet/);
	assert.doesNotMatch(out.text("einfuehrung/sitemap.xml"), /nur-snippet/);
});

test("site build: image without removable metadata is not exported", async () => {
	const io = setupVault();
	const out = new MemTarget();
	io.files.set("bibliothek/bild.png", new Uint8Array([1, 2, 3, 4]));
	const report = await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
		},
		io,
		out,
		renderer,
		options(),
	);
	assert.ok(!report.written.some((p) => /assets\/bild\./.test(p)));
	assert.ok(report.warnings.some((w) => /NICHT exportiert/.test(w.message)));
});
