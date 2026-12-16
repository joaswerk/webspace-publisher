import { test } from "node:test";
import assert from "node:assert/strict";
import { stripExif } from "../src/assets/exif";
import { minimalPng, minimalWebp, pngChunk } from "./fixtures";

function jpegWithApp1(payload: string): Uint8Array {
	const app1Body = `Exif\0\0${payload}`;
	const len = app1Body.length + 2;
	const bytes: number[] = [0xff, 0xd8, 0xff, 0xe1, (len >> 8) & 0xff, len & 0xff];
	for (const c of app1Body) {
		bytes.push(c.charCodeAt(0));
	}
	// SOS marker plus some entropy-coded data
	bytes.push(0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0x33);
	return new Uint8Array(bytes);
}

test("JPEG APP1 (Exif/GPS) segment is removed", () => {
	const input = jpegWithApp1("GPS-DATA");
	const result = stripExif(input, "foto.jpg");
	assert.equal(result.stripped, true);
	assert.equal(result.strippable, true);
	const text = Buffer.from(result.bytes).toString("latin1");
	assert.doesNotMatch(text, /GPS-DATA/);
	assert.match(text, /\xff\xd8/);
});

test("JPEG APP13 (IPTC) segment is removed as well", () => {
	const b = new Uint8Array([0xff, 0xd8, 0xff, 0xed, 0x00, 0x06, 73, 80, 84, 67, 0xff, 0xda, 0x00, 0x02, 1]);
	const r = stripExif(b, "x.jpg");
	assert.equal(r.stripped, true);
	assert.doesNotMatch(Buffer.from(r.bytes).toString("latin1"), /IPTC/);
});

test("PNG text/exif/time chunks are removed, image chunks stay", () => {
	const input = minimalPng([
		pngChunk("eXIf", [71, 80, 83]),
		pngChunk("tEXt", [65, 117, 116, 104, 111, 114, 0, 74, 111, 97]),
		pngChunk("iTXt", [88, 77, 80]),
		pngChunk("tIME", [7, 234, 1, 1, 0, 0, 0]),
	]);
	const r = stripExif(input, "bild.png");
	assert.equal(r.strippable, true);
	assert.equal(r.stripped, true);
	const text = Buffer.from(r.bytes).toString("latin1");
	assert.doesNotMatch(text, /eXIf|tEXt|iTXt|tIME|Author/);
	assert.match(text, /IHDR/);
	assert.match(text, /IDAT/);
	assert.match(text, /IEND/);
	assert.deepEqual([...stripExif(r.bytes, "bild.png").bytes], [...r.bytes], "idempotent");
});

test("clean PNG is passed through unchanged", () => {
	const input = minimalPng();
	const r = stripExif(input, "bild.png");
	assert.equal(r.strippable, true);
	assert.equal(r.stripped, false);
	assert.deepEqual([...r.bytes], [...input]);
});

test("WebP EXIF/XMP chunks are removed and header stays consistent", () => {
	const input = minimalWebp(true);
	const r = stripExif(input, "bild.webp");
	assert.equal(r.strippable, true);
	assert.equal(r.stripped, true);
	const text = Buffer.from(r.bytes).toString("latin1");
	assert.doesNotMatch(text, /EXIF|XMP |GPS-DATA/);
	const riffSize = r.bytes[4] | (r.bytes[5] << 8) | (r.bytes[6] << 16) | (r.bytes[7] << 24);
	assert.equal(riffSize, r.bytes.length - 8);
	const vp8xFlags = r.bytes[20];
	assert.equal(vp8xFlags & 0x0c, 0, "EXIF/XMP flags cleared");
	assert.equal(stripExif(minimalWebp(false), "x.webp").stripped, false);
});

test("damaged PNG/WebP, TIFF and signature mismatches are not strippable", () => {
	assert.equal(stripExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), "b.png").strippable, false);
	assert.equal(stripExif(new Uint8Array([1, 2, 3, 4]), "b.png").strippable, false);
	assert.equal(stripExif(new Uint8Array([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]), "b.tif").strippable, false);
	assert.equal(stripExif(new Uint8Array([1, 2, 3, 4]), "b.jpg").strippable, false);
	assert.equal(stripExif(new TextEncoder().encode("GIF89a...."), "a.gif").strippable, true);
});
