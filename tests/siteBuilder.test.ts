import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSite, BuildIO, PageRenderer } from "../src/export/siteBuilder";
import { SiteInfo } from "../src/discovery/siteScanner";

class MemIO implements BuildIO {
	files = new Map<string, string | Uint8Array>();

	async readText(p: string): Promise<string | null> {
		const v = this.files.get(p);
		return typeof v === "string" ? v : null;
	}

	async readBinary(p: string): Promise<Uint8Array | null> {
		const v = this.files.get(p);
		if (v instanceof Uint8Array) {
			return v;
		}
		if (typeof v === "string") {
			return new TextEncoder().encode(v);
		}
		return null;
	}

	async writeText(p: string, c: string): Promise<void> {
		this.files.set(p, c);
	}

	async writeBinary(p: string, c: Uint8Array): Promise<void> {
		this.files.set(p, c);
	}

	async exists(p: string): Promise<boolean> {
		return this.files.has(p);
	}

	async ensureDir(): Promise<void> {}
}

const yaml = (raw: string): Record<string, unknown> => {
	const out: Record<string, unknown> = {};
	for (const line of raw.split("\n")) {
		const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
		if (!m) {
			continue;
		}
		let v: unknown = m[2].trim().replace(/^["']|["']$/g, "");
		if (v === "true") {
			v = true;
		} else if (v === "false") {
			v = false;
		} else if (v !== "" && !Number.isNaN(Number(v))) {
			v = Number(v);
		}
		out[m[1]] = v;
	}
	return out;
};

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
			indexPath: `${BASE}/reihe-a/index.md`,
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
	io.files.set("bibliothek/bild.png", new Uint8Array([137, 80, 78, 71, 1, 2, 3]));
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
	const report = await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
			buildRoot: "_WebPublish/_build",
		},
		io,
		renderer,
		options(),
	);

	assert.deepEqual(
		report.excludedDrafts,
		[`${BASE}/reihe-a/99-entwurf.md`],
	);
	assert.ok(report.warnings.some((w) => /Wikilink/.test(w.message)));
	const written = report.written;
	assert.ok(written.includes("_WebPublish/_build/einfuehrung/reihe-a/index.html"));
	assert.ok(written.includes("_WebPublish/_build/einfuehrung/reihe-a/01-einstieg.html"));
	assert.ok(written.includes("_WebPublish/_build/einfuehrung/reihe-a/02-weiter.html"));
	assert.ok(written.includes("_WebPublish/_build/einfuehrung/style.css"));
	assert.ok(written.some((p) => /^_WebPublish\/(_build\/)einfuehrung\/assets\/bild\.[0-9a-f]{8}\.png$/.test(p)));

	const index = (await io.readText("_WebPublish/_build/einfuehrung/reihe-a/index.html")) as string;
	assert.doesNotMatch(index, /SERIES_LIST/);
	assert.match(index, /01-einstieg\.html/);
	assert.doesNotMatch(index, /99-entwurf/);

	const article = (await io.readText("_WebPublish/_build/einfuehrung/reihe-a/01-einstieg.html")) as string;
	assert.match(
		article,
		/\[zu den Details\]\(\.\.\/reihe-a\/01-einstieg\.html#details\)/,
	);
	assert.match(article, /entwurf/);
	assert.match(article, /assets\/bild\.[0-9a-f]{8}\.png/);

	const sitemap = (await io.readText("_WebPublish/_build/einfuehrung/sitemap.xml")) as string;
	assert.match(sitemap, /https:\/\/wissen\.example\.com\/reihe-a\/index\.html/);
	assert.doesNotMatch(sitemap, /entwurf/);

	const projectImpressum = article.match(/Impressum/);
	assert.ok(projectImpressum);
	assert.match(article, /projekt\.example\/impressum/);
});

test("site build: missing _site.md aborts with clear error", async () => {
	const io = setupVault();
	io.files.delete(`${BASE}/_site.md`);
	await assert.rejects(
		() =>
			buildSite(
				{
					site: series(),
					markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
					allFiles: [...io.files.keys()],
					buildRoot: "_WebPublish/_build",
				},
				io,
				renderer,
				options(),
			),
		/_site\.md/,
	);
});

test("site build: slug collision aborts before writing", async () => {
	const io = setupVault();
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
					buildRoot: "_WebPublish/_build",
				},
				io,
				renderer,
				options(),
			),
		/Kollisionen bei Ausgabedateien/,
	);
	assert.ok(!io.files.has("_WebPublish/_build/einfuehrung/reihe-a/01-einstieg.html"));
});

test("site build: out-of-scope transclusion is omitted and warned", async () => {
	const io = setupVault();
	io.files.set(
		`${BASE}/reihe-a/02-weiter.md`,
		'---\ntitle: "Teil 2"\norder: 2\n---\n\nVorher ![[geheim]] Nachher\n',
	);
	const report = await buildSite(
		{
			site: series(),
			markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
			allFiles: [...io.files.keys()],
			buildRoot: "_WebPublish/_build",
		},
		io,
		renderer,
		options(),
	);
	assert.ok(report.warnings.some((w) => /ausgelassen/.test(w.message)));
	const page = (await io.readText("_WebPublish/_build/einfuehrung/reihe-a/02-weiter.html")) as string;
	assert.match(page, /Vorher\s+Nachher/);
});
