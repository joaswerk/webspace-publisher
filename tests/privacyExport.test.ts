import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSite, PageRenderer } from "../src/export/siteBuilder";
import { addSnippetFiles, parseRecord, readRecord, recordPath, withdrawnNotes } from "../src/export/exportRecord";
import { collectExportFiles, LocalDirIO } from "../src/upload/uploadPlan";
import { scanSites } from "../src/discovery/siteScanner";
import { MemIO, MemTarget, minimalPng, yaml } from "./fixtures";

const BASE = "_WebPublish/sites/s";
const renderer: PageRenderer = { render: async (md) => `<div>${md}</div>` };

function vault(notes: Record<string, string>): MemIO {
	const io = new MemIO();
	io.files.set(`${BASE}/_site.md`, `---\nsite_name: "S"\nsite_id: "s"\npublic_base_url: "https://x.example/"\nremote_path: "/www/s/"\n---\n`);
	io.files.set("_WebPublish/_templates/default/template.html", '<html><head><meta name="description" content="{{DESCRIPTION}}"></head><body>{{MENU}}{{CONTENT}}</body></html>');
	io.files.set("_WebPublish/_templates/default/style.css", "body{}");
	for (const [p, text] of Object.entries(notes)) {
		io.files.set(`${BASE}/${p}`, text);
	}
	return io;
}

async function run(io: MemIO, out = new MemTarget(), only?: string[]) {
	const all = [...io.files.keys()];
	const markdownFiles = all.filter((p) => p.endsWith(".md"));
	const report = await buildSite(
		{ site: scanSites({ listMarkdownFiles: () => markdownFiles }).sites[0], markdownFiles, allFiles: all, onlySeriesPaths: only?.map((o) => `${BASE}/${o}`) },
		io,
		out,
		renderer,
		{ parseYaml: yaml, legalDefaults: { impressum: "", datenschutz: "" } },
	);
	return { report, out };
}
const has = (out: MemTarget, re: RegExp) => [...out.files.keys()].some((p) => re.test(p));
const png = (n: number) => new Uint8Array([...minimalPng([[0, 0, 0, 1, 0x61, 0x62, 0x43, 0x64, n, 0, 0, 0, 0]])]);

test("Nur sichtbare Dateien werden exportiert, nicht die aus Kommentaren, Properties und Code", async () => {
	const io = vault({
		"a/index.md": "SERIES_LIST",
		"a/n.md": "---\nquelle: \"[[intern.pdf]]\"\n---\n%%![[geheim.png]]%%\n<!-- ![x](auch.png) -->\n`![[code.png]]`\n\n![[offen.png]]\n",
	});
	["geheim", "auch", "code", "offen"].forEach((n, i) => io.files.set(`f/${n}.png`, png(i)));
	io.files.set("f/intern.pdf", "%PDF");
	const { out } = await run(io);
	const assets = [...out.files.keys()].filter((p) => p.startsWith("s/assets/"));
	assert.equal(assets.length, 1);
	assert.match(assets[0], /offen/);
	assert.doesNotMatch(out.text("s/a/n.html"), /geheim|auch\.png/);
});

test("Entwurf: index.md und unbekannte Werte bleiben offline und stehen im Bericht", async () => {
	const { report, out } = await run(
		vault({
			"a/index.md": "---\ntitle: Ordner A\ndraft: true\n---\nInterner Text\n\nSERIES_LIST",
			"a/ja.md": "---\ndraft: ja\n---\nx",
			"a/offen.md": "---\ndraft:\n---\n[[a/index]] ok",
			"a/nein.md": "---\ndraft: false\n---\nx",
		}),
	);
	assert.ok(!has(out, /s\/a\/(index|ja)\.html/));
	assert.ok(has(out, /s\/a\/offen\.html/) && has(out, /s\/a\/nein\.html/));
	assert.deepEqual(report.excludedDrafts.sort(), [`${BASE}/a/index.md`, `${BASE}/a/ja.md`]);
	assert.ok(report.warnings.some((w) => w.sourcePath.endsWith("ja.md") && /weder true noch false/.test(w.message)));
	assert.doesNotMatch(out.text("s/sitemap.xml"), /index\.html|ja\.html/);
});

test("Neuer Export entfernt eigene alte Seiten und Bilder, fremde Dateien bleiben", async () => {
	const io = vault({ "a/index.md": "SERIES_LIST", "a/n.md": "![[b.png]]", "a/m.md": "x" });
	io.files.set("f/b.png", png(1));
	const out = new MemTarget();
	await run(io, out);
	out.files.set("s/fremd.md", "meins");
	io.files.set(`${BASE}/a/n.md`, "---\ndraft: true\n---\n![[b.png]]");
	const { report } = await run(io, out);
	assert.equal(report.removed.length, 2);
	assert.ok(!has(out, /n\.html|assets\/b\./));
	assert.ok(out.files.has("s/fremd.md") && out.files.has("s/a/m.html"));
	assert.ok(!Object.keys((await readRecord(out, "s"))?.files ?? {}).some((f) => /fremd|n\.html/.test(f)));
});

test("Teil-Export: andere Ordner bleiben, deren neue Entwürfe verschwinden", async () => {
	const io = vault({ "a/index.md": "x", "a/n.md": "n", "b/index.md": "x", "b/p.md": "![[p.png]]", "b/q.md": "![[q.png]]" });
	io.files.set("f/p.png", png(1));
	io.files.set("f/q.png", png(2));
	const out = new MemTarget();
	await run(io, out, ["a"]);
	assert.equal((await readRecord(out, "s"))?.complete, false, "nur ein Ordner exportiert");
	await run(io, out);
	io.files.set(`${BASE}/b/q.md`, "---\ndraft: true\n---\n![[q.png]]");
	await run(io, out, ["a"]);
	assert.ok(has(out, /b\/p\.html/) && has(out, /assets\/p\./));
	assert.ok(!has(out, /b\/q\.html/) && !has(out, /assets\/q\./));
	assert.equal((await readRecord(out, "s"))?.complete, true);
});

test("Dateien eines Snippets überstehen den nächsten Export", async () => {
	const io = vault({ "a/index.md": "x" });
	const out = new MemTarget();
	await run(io, out);
	out.files.set("s/assets/x.png", "x");
	await addSnippetFiles(out, "s", [{ rel: "assets/x.png", source: "f/x.png" }]);
	await run(io, out);
	assert.ok(out.files.has("s/assets/x.png"));
	assert.equal((await readRecord(out, "s"))?.files["assets/x.png"].snippet, true);
});

test("Vor dem Upload: seit dem Export zurückgezogene Notizen werden erkannt", async () => {
	const io = vault({ "a/index.md": "x", "a/n.md": "n", "a/m.md": "m", "a/o.md": "o" });
	const { out } = await run(io);
	const record = await readRecord(out, "s");
	assert.ok(record);
	const check = () => withdrawnNotes(record, (p) => io.readText(p), yaml, false);
	assert.deepEqual(await check(), []);
	io.files.set(`${BASE}/a/n.md`, "---\ndraft: ja\n---\nn");
	io.files.set(`${BASE}/a/index.md`, "---\ndraft: true\n---\nn");
	io.files.delete(`${BASE}/a/m.md`);
	assert.deepEqual(await check(), ["index", "m", "n"].map((n) => `${BASE}/a/${n}.md`));
});

test("Exportliste: liegt neben dem Exportordner, unsichere Pfade fallen weg", () => {
	assert.equal(recordPath("shares/s/abc"), ".webspace-publisher/shares__s__abc.json");
	const r = parseRecord('{"version":1,"files":{"../x":{"kind":"page"},"/y":{"kind":"page"},"a/b.html":{"kind":"page"}}}');
	assert.deepEqual(Object.keys(r?.files ?? {}), ["a/b.html"]);
	assert.equal(parseRecord("kaputt"), null);
});

test("Upload nimmt nur Dateien des Exports; andere Schreibweise am Mac wird erkannt", () => {
	const tree: Record<string, Array<{ name: string; isDir: boolean; isSymlink: boolean }>> = {
		"/r": [
			{ name: "Bild.png", isDir: false, isSymlink: false },
			{ name: "notiz.md", isDir: false, isSymlink: false },
			{ name: "link", isDir: false, isSymlink: true },
			{ name: "a", isDir: true, isSymlink: false },
		],
		"/r/a": [{ name: "x.html", isDir: false, isSymlink: false }],
	};
	const io: LocalDirIO = { list: (d) => tree[d], read: () => new Uint8Array([1]) };
	const r = collectExportFiles("/r/", ["a/x.html", "bild.png", "fehlt.html", "link"], io);
	assert.deepEqual(r.files.map((f) => f.rel), ["a/x.html", "bild.png"]);
	assert.deepEqual(r.missing, ["fehlt.html", "link"]);
	assert.deepEqual(r.foreign, ["notiz.md"]);
});

test("Tabellen: Links und Bilder mit \\| funktionieren", async () => {
	const io = vault({
		"a/index.md": "x",
		"a/ziel.md": "z",
		"a/n.md": "| A | B | C |\n|---|---|---|\n| [[ziel\\|Text]] | ![[b.png\\|300]] | ![Alt\\|200](b.png) |",
	});
	io.files.set("f/b.png", png(1));
	const { report, out } = await run(io);
	const html = out.text("s/a/n.html");
	assert.match(html, /\| \[Text\]\(\.\.\/a\/ziel\.html\) \| <img src="[^"|]+" alt="b\.png" width="300"> \| <img src="[^"|]+" alt="Alt" width="200"> \|/);
	assert.deepEqual(report.warnings.filter((w) => w.sourcePath.endsWith("n.md")), []);
});

test("AVIF wird nicht exportiert, Videos mit Warnung", async () => {
	const io = vault({ "a/index.md": "x", "a/n.md": "![[b.avif]] ![[v.mp4]]" });
	io.files.set("f/b.avif", new Uint8Array([0, 0, 0, 28, 0x66, 0x74, 0x79, 0x70]));
	io.files.set("f/v.mp4", new Uint8Array([0, 0, 0, 28]));
	const { report, out } = await run(io);
	assert.ok(!has(out, /\.avif$/) && has(out, /\.mp4$/));
	assert.ok(report.warnings.some((w) => /NICHT exportiert/.test(w.message) && /avif/.test(w.message)));
	assert.ok(report.warnings.some((w) => /Aufnahmeort/.test(w.message) && /mp4/.test(w.message)));
});

test("Der Renderer erfährt genau, welche Notizen als Einbettung erscheinen dürfen", async () => {
	const io = vault({ "a/index.md": "SERIES_LIST", "a/n.md": "x", "a/m.md": "x", "a/e.md": "---\ndraft: true\n---\nx" });
	const paths = [`${BASE}/a/n.md`, `${BASE}/a/m.md`, `${BASE}/a/index.md`, `${BASE}/a/e.md`, "m.md", "Privat/m.md", "m"];
	const seen: boolean[][] = [];
	const probe: PageRenderer = {
		render: async (md, _path, _warn, isPublished) => {
			seen.push(paths.map((p) => isPublished?.(p) ?? false));
			return md;
		},
	};
	const markdownFiles = [...io.files.keys()].filter((p) => p.endsWith(".md"));
	await buildSite({ site: scanSites({ listMarkdownFiles: () => markdownFiles }).sites[0], markdownFiles, allFiles: markdownFiles }, io, new MemTarget(), probe, {
		parseYaml: yaml,
		legalDefaults: { impressum: "", datenschutz: "" },
	});
	assert.ok(seen.length >= 3);
	for (const s of seen) {
		assert.deepEqual(s, [true, true, true, false, false, false, false]);
	}
});

test("Notizen und Canvas werden nie als Originaldatei exportiert", async () => {
	const io = vault({
		"a/index.md": "SERIES_LIST",
		"a/m.md": "offen",
		"a/n.md": "![](Privat/Tagebuch.md) ![x](Mein%20Tag.md) ![](m.md) ![[Tafel.canvas]] ![](Tafel.canvas) ![[bild.png]]",
	});
	io.files.set("Privat/Tagebuch.md", "GEHEIM");
	io.files.set("Privat/Mein Tag.md", "GEHEIM");
	io.files.set("Privat/Tafel.canvas", "GEHEIM");
	io.files.set("f/bild.png", png(1));
	const { report, out } = await run(io);
	const assets = [...out.files.keys()].filter((p) => p.startsWith("s/assets/"));
	assert.equal(assets.length, 1);
	assert.match(assets[0], /bild/);
	const hits = report.warnings.filter((w) => /nicht als Datei exportiert/.test(w.message)).map((w) => w.sourcePath);
	assert.deepEqual([...new Set(hits)].sort(), ["Privat/Mein Tag.md", "Privat/Tafel.canvas", "Privat/Tagebuch.md"]);
	assert.ok(!report.warnings.some((w) => /m\.md" (ist|wurde)/.test(w.message)));
});

test("Eine früher als Datei exportierte Notiz gilt nicht mehr als Teil des Exports", () => {
	const files = { "assets/tagebuch.1.md": { kind: "asset", snippet: true }, "assets/b.1.png": { kind: "asset", snippet: true } };
	const record = parseRecord(JSON.stringify({ version: 1, complete: true, files }));
	assert.deepEqual(Object.keys(record?.files ?? {}), ["assets/b.1.png"]);
});
