import { test } from "node:test";
import assert from "node:assert/strict";
import {
	downloadExternalAssets,
	ExternalFetcher,
	isPrivateHost,
	withExternalAssets,
} from "../src/assets/externalAssets";
import { createAssetLookup } from "../src/assets/assetManager";
import { mediaKindOf } from "../src/assets/fileTypes";
import { MemIO, MemTarget, minimalPng, yaml } from "./fixtures";
import { buildSite, PageRenderer } from "../src/export/siteBuilder";
import { SiteInfo } from "../src/discovery/siteScanner";

const bytes = (n: number) => new Uint8Array(n).fill(7);

function fetcherFor(map: Record<string, { bytes: Uint8Array; contentType: string } | Error>): ExternalFetcher & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		fetch: async (url) => {
			calls.push(url);
			const r = map[url];
			if (!r) {
				throw new Error("HTTP 404");
			}
			if (r instanceof Error) {
				throw r;
			}
			return r;
		},
	};
}

test("fileTypes: Medienarten, Query und unbekannte Endungen", () => {
	assert.equal(mediaKindOf("a/b/Foto.JPG"), "image");
	assert.equal(mediaKindOf("https://x/y.mp3?dl=1#t"), "audio");
	assert.equal(mediaKindOf("v.webm"), "video");
	assert.equal(mediaKindOf("d.pdf"), "pdf");
	assert.equal(mediaKindOf("d.docx"), "file");
	assert.equal(mediaKindOf("seite.html"), null);
	assert.equal(mediaKindOf("setup.exe"), null);
	assert.equal(mediaKindOf("noext"), null);
});

test("isPrivateHost: eigener Rechner und private Netze", () => {
	for (const h of ["localhost", "127.0.0.1", "10.1.2.3", "192.168.0.5", "172.20.0.1", "169.254.1.1", "[::1]", "nas.local"]) {
		assert.equal(isPrivateHost(h), true, h);
	}
	for (const h of ["example.com", "8.8.8.8", "172.32.0.1"]) {
		assert.equal(isPrivateHost(h), false, h);
	}
});

test("download: Erfolg, HTML-Antwort, zu groß, privat, Fehler, unbekannter Typ", async () => {
	const warnings: string[] = [];
	const f = fetcherFor({
		"https://cdn.example.com/ok.png": { bytes: bytes(10), contentType: "image/png" },
		"https://cdn.example.com/login": { bytes: bytes(10), contentType: "text/html; charset=utf-8" },
		"https://cdn.example.com/big.png": { bytes: bytes(2000), contentType: "image/png" },
		"https://cdn.example.com/kaputt.png": new Error("Zeitüberschreitung"),
		"https://cdn.example.com/blob": { bytes: bytes(5), contentType: "application/octet-stream" },
		"https://cdn.example.com/bild": { bytes: bytes(5), contentType: "image/jpeg" },
	});
	const res = await downloadExternalAssets(
		[
			"https://cdn.example.com/ok.png",
			"https://cdn.example.com/login",
			"https://cdn.example.com/big.png",
			"https://cdn.example.com/kaputt.png",
			"https://cdn.example.com/blob",
			"https://cdn.example.com/bild",
			"http://192.168.1.1/x.png",
			"https://cdn.example.com/ok.png",
		],
		f,
		(_p, m) => warnings.push(m),
		{ maxFileBytes: 1000, maxTotalBytes: 100000, maxFiles: 10 },
	);
	assert.deepEqual([...res.virtualByUrl.keys()], ["https://cdn.example.com/ok.png", "https://cdn.example.com/bild"]);
	assert.match(res.virtualByUrl.get("https://cdn.example.com/bild") as string, /\.jpg$/);
	assert.equal(f.calls.filter((c) => c.endsWith("ok.png")).length, 1, "doppelte URL nur einmal laden");
	assert.ok(!f.calls.some((c) => c.includes("192.168")), "private Adresse nie anfragen");
	assert.equal(warnings.length, 5);
	assert.ok(warnings.some((w) => /HTML-Seite/.test(w)));
	assert.ok(warnings.some((w) => /größer als/.test(w)));
	assert.ok(warnings.some((w) => /privates Netz/.test(w)));
	assert.ok(warnings.some((w) => /fehlgeschlagen.*Zeitüberschreitung/.test(w)));
	assert.ok(warnings.some((w) => /nicht erkennbar/.test(w)));
});

test("download: Gesamtgrenze und Dateianzahl", async () => {
	const warnings: string[] = [];
	const f = fetcherFor({
		"https://a.example/1.png": { bytes: bytes(60), contentType: "image/png" },
		"https://a.example/2.png": { bytes: bytes(60), contentType: "image/png" },
		"https://a.example/3.png": { bytes: bytes(1), contentType: "image/png" },
	});
	const res = await downloadExternalAssets(Object.keys({ "https://a.example/1.png": 1, "https://a.example/2.png": 1, "https://a.example/3.png": 1 }), f, (_p, m) => warnings.push(m), {
		maxFileBytes: 100,
		maxTotalBytes: 100,
		maxFiles: 2,
	});
	assert.deepEqual([...res.virtualByUrl.keys()], ["https://a.example/1.png", "https://a.example/3.png"]);
	assert.equal(warnings.length, 1);
});

test("download ohne Fetcher: Warnung, URLs bleiben", async () => {
	const warnings: string[] = [];
	const res = await downloadExternalAssets(["https://a.example/1.png"], undefined, (_p, m) => warnings.push(m));
	assert.equal(res.virtualByUrl.size, 0);
	assert.match(warnings[0], /kein Download möglich/);
});

test("withExternalAssets: http(s) trifft nie lokale Dateien", async () => {
	const base = createAssetLookup({ listAllFiles: () => ["bilder/a.png"] });
	assert.deepEqual(base.resolve("https://x.example/a.png"), []);
	const res = await downloadExternalAssets(
		["https://x.example/a.png"],
		fetcherFor({ "https://x.example/a.png": { bytes: bytes(3), contentType: "image/png" } }),
		() => undefined,
	);
	const lookup = withExternalAssets(base, res);
	assert.equal(lookup.resolve("https://x.example/a.png").length, 1);
	assert.deepEqual(lookup.resolve("https://y.example/a.png"), []);
	assert.deepEqual(lookup.resolve("a.png"), ["bilder/a.png"]);
});

// ---- Integration über buildSite

const SITE = "ext";
const BASE = `_WebPublish/sites/${SITE}`;
const siteInfo = (): SiteInfo => ({
	sitePath: BASE,
	id: SITE,
	siteConfigPath: `${BASE}/_site.md`,
	series: [{ seriesPath: `${BASE}/s`, name: "s", indexPath: `${BASE}/s/index.md`, hasIndexFile: true, parentPath: null }],
});
function vault(flag: boolean): MemIO {
	const io = new MemIO();
	io.files.set(
		`${BASE}/_site.md`,
		`---\nsite_name: "Ext"\nsite_id: "${SITE}"\nlanguage: "de"\npublic_base_url: "https://e.example.com/"\nremote_path: "/x/"\nexport_external_assets: ${flag}\n---\n`,
	);
	io.files.set(`${BASE}/s/index.md`, "---\ntitle: S\n---\n\nSERIES_LIST\n");
	io.files.set(
		`${BASE}/s/01-a.md`,
		'---\ntitle: "A"\norder: 1\n---\n\n![](https://cdn.example.com/ok.png)\n\n[Hörprobe](https://cdn.example.com/ton.mp3)\n\n[Webseite](https://example.com/seite)\n\n![[ton-lokal.mp3]]\n',
	);
	io.files.set("audio/ton-lokal.mp3", bytes(20));
	io.files.set("_WebPublish/_templates/default/template.html", "<html><head><title>{{TITLE}}</title>{{STYLESHEET_HREF}}</head><body>{{CONTENT}}</body></html>");
	io.files.set("_WebPublish/_templates/default/style.css", "x{}");
	return io;
}
const passthrough: PageRenderer = { render: async (md) => `<div>${md}</div>` };
const opts = (fetcher?: ExternalFetcher) => ({
	parseYaml: yaml,
	legalDefaults: { impressum: "https://a", datenschutz: "https://b" },
	externalFetcher: fetcher,
});

test("site: export_external_assets true lädt Bild und Datei, schreibt sie und ersetzt die URLs", async () => {
	const io = vault(true);
	io.files.set("zusatz.png", minimalPng());
	const out = new MemTarget();
	const fetcher = fetcherFor({
		"https://cdn.example.com/ok.png": { bytes: minimalPng(), contentType: "image/png" },
		"https://cdn.example.com/ton.mp3": { bytes: bytes(30), contentType: "audio/mpeg" },
	});
	const report = await buildSite(
		{ site: siteInfo(), markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")), allFiles: [...io.files.keys()] },
		io,
		out,
		passthrough,
		opts(fetcher),
	);
	const html = out.text(`${SITE}/s/01-a.html`);
	assert.equal(report.externalAssets.length, 2);
	assert.ok(!html.includes("cdn.example.com"), html);
	assert.match(html, /<img src="\.\.\/assets\/ok-[0-9a-f]{6}\.[0-9a-f]{8}\.png"/);
	assert.match(html, /<a href="\.\.\/assets\/ton-[0-9a-f]{6}\.[0-9a-f]{8}\.mp3">Hörprobe<\/a>/);
	assert.ok(html.includes("[Webseite](https://example.com/seite)"), "normale Seitenlinks bleiben");
	assert.match(html, /<audio controls preload="none" src="\.\.\/assets\/ton-lokal\.[0-9a-f]{8}\.mp3">/);
	const assetFiles = [...out.files.keys()].filter((k) => k.includes("/assets/"));
	assert.equal(assetFiles.length, 3);
});

test("site: ohne Option bleiben externe URLs stehen und es wird nichts geladen", async () => {
	const io = vault(false);
	const out = new MemTarget();
	const fetcher = fetcherFor({});
	const report = await buildSite(
		{ site: siteInfo(), markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")), allFiles: [...io.files.keys()] },
		io,
		out,
		passthrough,
		opts(fetcher),
	);
	assert.equal(fetcher.calls.length, 0);
	assert.equal(report.externalAssets.length, 0);
	assert.ok(out.text(`${SITE}/s/01-a.html`).includes("https://cdn.example.com/ok.png"));
});

test("site: Download-Fehler bricht den Export nicht ab, URL bleibt, Warnung im Bericht", async () => {
	const io = vault(true);
	const out = new MemTarget();
	const report = await buildSite(
		{ site: siteInfo(), markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")), allFiles: [...io.files.keys()] },
		io,
		out,
		passthrough,
		opts(fetcherFor({})),
	);
	assert.equal(report.externalAssets.length, 0);
	assert.ok(report.warnings.some((w) => /Download von .* fehlgeschlagen/.test(w.message)));
	assert.ok(out.text(`${SITE}/s/01-a.html`).includes("https://cdn.example.com/ok.png"));
});
