import { test } from "node:test";
import assert from "node:assert/strict";
import { minimalPng, pngChunk } from "./fixtures";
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
	const content = minimalPng();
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

test("images whose metadata cannot be removed are excluded with a warning (unless allowed)", async () => {
	const lookup = createAssetLookup({ listAllFiles: () => ["scan.tif"] });
	const tif = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]);
	const warnings: string[] = [];
	const excluded = await buildAssetManifest(["scan.tif"], lookup, async () => tif, (_s, m) =>
		warnings.push(m),
	);
	assert.equal(excluded.size, 0);
	assert.match(warnings[0], /NICHT exportiert/);

	const allowedWarnings: string[] = [];
	const allowed = await buildAssetManifest(
		["scan.tif"],
		lookup,
		async () => tif,
		(_s, m) => allowedWarnings.push(m),
		{ allowUnstrippableImages: true },
	);
	assert.equal(allowed.size, 1);
	assert.match(allowedWarnings[0], /trotzdem/);
});

test("exported PNG assets carry no metadata and the hash covers the published bytes", async () => {
	const withText = minimalPng([pngChunk("tEXt", [65, 0, 66])]);
	const lookup = createAssetLookup({ listAllFiles: () => ["a.png", "b.png"] });
	const manifest = await buildAssetManifest(
		["a.png", "b.png"],
		lookup,
		async (p) => (p === "a.png" ? withText : minimalPng()),
		() => {},
	);
	const a = manifest.get("a.png");
	const b = manifest.get("b.png");
	assert.ok(a && b);
	assert.equal(a.hash, b.hash, "same published bytes -> same hash");
	assert.doesNotMatch(Buffer.from(a.content).toString("latin1"), /tEXt/);
});

test("SVG assets are sanitized and the change is reported", async () => {
	const svg =
		'<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>alert(1)</script><foreignObject><div>hi</div></foreignObject><rect width="1" height="1"/></svg>';
	const lookup = createAssetLookup({ listAllFiles: () => ["logo.svg"] });
	const warnings: string[] = [];
	const manifest = await buildAssetManifest(
		["logo.svg"],
		lookup,
		async () => new TextEncoder().encode(svg),
		(_s, m) => warnings.push(m),
	);
	const out = new TextDecoder().decode(manifest.get("logo.svg")?.content);
	assert.doesNotMatch(out, /script|foreignObject|onload/);
	assert.match(out, /<rect/);
	assert.match(warnings[0], /aktive Inhalte/);
});
