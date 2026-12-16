import { test } from "node:test";
import assert from "node:assert/strict";
import {
	buildAssetManifest,
	createAssetLookup,
	assetUrlFor,
} from "../src/assets/assetManager";

const files = ["assets/foto.png", "bilder/foto.png", "doc.pdf"];

test("asset lookup resolves by basename or path, ambiguous lists both", () => {
	const lookup = createAssetLookup({ listAllFiles: () => files });
	assert.deepEqual(lookup.resolve("assets/foto.png"), ["assets/foto.png"]);
	assert.equal(lookup.resolve("foto.png").length, 2);
	assert.deepEqual(lookup.resolve("doc.pdf"), ["doc.pdf"]);
	assert.deepEqual(lookup.resolve("unbekannt.png"), []);
});

test("manifest uses content-hash names and dedupes identical content", async () => {
	const lookup = createAssetLookup({ listAllFiles: () => ["a.png", "b.png"] });
	const content = new Uint8Array([1, 2, 3, 4]);
	const manifest = await buildAssetManifest(
		["a.png", "b.png"],
		lookup,
		async (p) => (p === "a.png" ? content : content),
		() => {},
	);
	const a = manifest.get("a.png");
	const b = manifest.get("b.png");
	assert.ok(a && b);
	assert.equal(a.hash, b.hash);
	assert.match(a.targetName, /^a\.[0-9a-f]{8}\.png$/);
	assert.match(b.targetName, /^b\.[0-9a-f]{8}\.png$/);
});

test("missing asset produces a warning, not a crash", async () => {
	const lookup = createAssetLookup({ listAllFiles: () => [] });
	const warnings: string[] = [];
	const manifest = await buildAssetManifest(
		["fehlt.png"],
		lookup,
		async () => null,
		(_s, m) => warnings.push(m),
	);
	assert.equal(manifest.size, 0);
	assert.match(warnings[0], /nicht gefunden/);
});

test("asset URL is percent-encoded and depth-aware", () => {
	assert.equal(
		assetUrlFor("foto.a1b2c3d4.jpg", "..", "assets"),
		"../assets/foto.a1b2c3d4.jpg",
	);
	assert.equal(
		assetUrlFor("grüße b.png", "", "assets"),
		"assets/gr%C3%BC%C3%9Fe%20b.png",
	);
});

test("asset lookup tolerates path-like references", () => {
	const lookup = createAssetLookup({
		listAllFiles: () => ["Archiv/attachments/pic.png", "andere/pic2.png"],
	});
	assert.deepEqual(lookup.resolve("attachments/pic.png"), ["Archiv/attachments/pic.png"]);
	assert.deepEqual(lookup.resolve("../../attachments/pic.png"), ["Archiv/attachments/pic.png"]);
	assert.deepEqual(lookup.resolve("irgendwo/pic2.png"), ["andere/pic2.png"]);
});
