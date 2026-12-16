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
		if (v instanceof Uint8Array) return v;
		if (typeof v === "string") return new TextEncoder().encode(v);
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
		if (!m) continue;
		let v: unknown = m[2].trim().replace(/^["']|["']$/g, "");
		if (v === "true") v = true;
		else if (v === "false") v = false;
		else if (v !== "" && !Number.isNaN(Number(v))) v = Number(v);
		out[m[1]] = v;
	}
	return out;
};

const SITE = "tief";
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
		`---\nsite_name: "Tief"\nsite_id: "${SITE}"\nlanguage: "de"\npublic_base_url: "https://tief.example.com/"\nremote_path: "/www/htdocs/acct/tief/"\n---\n`,
	);
	io.files.set(
		`${BASE}/reihe-a/index.md`,
		"---\ntitle: \"Reihe A\"\n---\n\n# Reihe A\n\nSERIES_LIST\n",
	);
	io.files.set(
		`${BASE}/reihe-a/01-einstieg.md`,
		'---\ntitle: "Teil 1"\norder: 1\n---\n\n# Teil 1\n\n[[kapitel-2/03-tief|ins Kapitel 2]]\n',
	);
	io.files.set(
		`${BASE}/reihe-a/kapitel-2/03-tief.md`,
		'---\ntitle: "Teil 3 (tief)"\norder: 3\n---\n\n# Teil 3\n',
	);
	io.files.set(
		`${BASE}/reihe-a/kapitel-2/unter/04-ganz-tief.md`,
		'---\ntitle: "Teil 4"\norder: 4\n---\n\n# Teil 4\n',
	);
	io.files.set(
		"_WebPublish/_templates/default/template.html",
		"<html><head>{{STYLESHEET_HREF}}</head><body>{{MENU}} {{CONTENT}} {{PREV_NEXT}} {{FOOTER}}</body></html>",
	);
	io.files.set("_WebPublish/_templates/default/style.css", "body{}");
	return io;
}

const renderer: PageRenderer = { render: async (md) => `<div>${md}</div>` };
const options = () => ({
	parseYaml: yaml,
	legalDefaults: { impressum: "https://joaswerk.de", datenschutz: "https://joaswerk.de" },
});

function buildInput(io: MemIO) {
	return {
		site: series(),
		markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")),
		allFiles: [...io.files.keys()],
		buildRoot: "_WebPublish/_build",
	};
}

test("nested subfolders are exported with mirrored paths", async () => {
	const io = setupVault();
	const report = await buildSite(buildInput(io), io, renderer, options());
	assert.ok(report.written.includes("_WebPublish/_build/tief/reihe-a/kapitel-2/03-tief.html"));
	assert.ok(report.written.includes("_WebPublish/_build/tief/reihe-a/kapitel-2/unter/04-ganz-tief.html"));

	const top = (await io.readText("_WebPublish/_build/tief/reihe-a/01-einstieg.html")) as string;
	assert.match(top, /\[ins Kapitel 2\]\((\.\.\/reihe-a\/)?kapitel-2\/03-tief\.html\)/);

	const deep = (await io.readText("_WebPublish/_build/tief/reihe-a/kapitel-2/unter/04-ganz-tief.html")) as string;
	assert.match(deep, /href="\.\.\/\.\.\/\.\.\/style\.css"/);

	const index = (await io.readText("_WebPublish/_build/tief/reihe-a/index.html")) as string;
	assert.match(index, /kapitel-2\/03-tief\.html/);
	assert.match(index, /kapitel-2\/unter\/04-ganz-tief\.html/);
});

test("same base name in different subfolders does not collide", async () => {
	const io = setupVault();
	io.files.set(
		`${BASE}/reihe-a/kapitel-2/intro.md`,
		'---\ntitle: "Intro 2"\n---\n\nInhalt\n',
	);
	io.files.set(
		`${BASE}/reihe-a/kapitel-2/unter/intro.md`,
		'---\ntitle: "Intro tief"\n---\n\nInhalt\n',
	);
	const report = await buildSite(buildInput(io), io, renderer, options());
	assert.ok(report.written.includes("_WebPublish/_build/tief/reihe-a/kapitel-2/intro.html"));
	assert.ok(report.written.includes("_WebPublish/_build/tief/reihe-a/kapitel-2/unter/intro.html"));
});

test("output path collision aborts before writing", async () => {
	const io = setupVault();
	io.files.set(
		`${BASE}/reihe-a/kapitel-2/03-tief-dupel.md`,
		'---\ntitle: "Duplikat"\nslug: "03-tief"\n---\n\nInhalt\n',
	);
	await assert.rejects(
		() => buildSite(buildInput(io), io, renderer, options()),
		/Kollisionen bei Ausgabedateien/,
	);
	assert.ok(!io.files.has("_WebPublish/_build/tief/reiha-a/kapitel-2/03-tief.html"));
});
