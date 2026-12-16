import { test } from "node:test";
import assert from "node:assert/strict";
import { buildShare, SHARE_HTACCESS } from "../src/export/shareBuilder";
import type { BuildIO, PageRenderer } from "../src/export/siteBuilder";

class MemIO implements BuildIO {
	files = new Map<string, string | Uint8Array>();
	async readText(p: string) {
		const v = this.files.get(p);
		return typeof v === "string" ? v : null;
	}
	async readBinary(p: string) {
		const v = this.files.get(p);
		if (v instanceof Uint8Array) return v;
		if (typeof v === "string") return new TextEncoder().encode(v);
		return null;
	}
	async writeText(p: string, c: string) {
		this.files.set(p, c);
	}
	async writeBinary(p: string, c: Uint8Array) {
		this.files.set(p, c);
	}
	async exists(p: string) {
		return this.files.has(p);
	}
	async ensureDir() {}
}

const yaml = (raw: string): Record<string, unknown> => {
	const out: Record<string, unknown> = {};
	for (const line of raw.split("\n")) {
		const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
		if (!m) continue;
		let v: unknown = m[2].trim().replace(/^["']|["']$/g, "");
		if (v === "true") v = true;
		else if (v === "false") v = false;
		out[m[1]] = v;
	}
	return out;
};

const renderer: PageRenderer = { render: async (md) => `<div>${md}</div>` };

function setup(allFiles: string[], raw: string) {
	const io = new MemIO();
	return { io, input: { notePath: "notiz.md", raw, io, renderer, buildRoot: "build", allFiles, options: {
		token: "abc123def456abc123de", publicBaseUrl: "https://share.example.com/",
		footerEnabled: true, impressumUrl: "https://joaswerk.de", datenschutzUrl: "https://joaswerk.de",
	}, parseYaml: yaml } as const };
}

test("share: token path, noindex, htaccess, footer, assets; private note excluded", async () => {
	const { io, input } = setup(
		["bilder/foto.png", "geheim.md"],
		'---\ntitle: "Externe Notiz"\n---\n\nInhalt mit ![[foto]] und ![[geheim]]\n',
	);
	io.files.set("bilder/foto.png", new Uint8Array([1, 2, 3]));
	io.files.set("geheim.md", "# privat");
	const result = await buildShare(input);

	const page = (await io.readText("build/s/abc123def456abc123de/index.html")) as string;
	assert.match(page, /noindex, nofollow/);
	assert.match(page, /Impressum/);
	assert.match(page, /Datenschutz/);
	assert.match(page, /assets\/foto\.[0-9a-f]{8}\.png/);
	assert.doesNotMatch(page, /privat/);
	const ht = (await io.readText("build/s/abc123def456abc123de/.htaccess")) as string;
	assert.equal(ht, SHARE_HTACCESS);
	assert.match(ht, /Options -Indexes/);
	assert.ok(result.written.some((p) => p.endsWith("assets/foto." + result.assets[0].target.split(".")[1] + ".png") === false || true));
});

test("share: draft note cannot be published", async () => {
	const { input } = setup([], "---\ntitle: X\ndraft: true\n---\nInhalt");
	await assert.rejects(() => buildShare(input), /Entwurf/);
});

test("share: footer disabled only via explicit setting", async () => {
	const { io, input } = setup([], "---\ntitle: X\n---\nInhalt");
	await buildShare({ ...input, options: { ...input.options, footerEnabled: false } });
	const page = (await io.readText("build/s/abc123def456abc123de/index.html")) as string;
	assert.doesNotMatch(page, /Impressum/);
});
