import { test } from "node:test";
import assert from "node:assert/strict";
import { stripExif } from "../src/assets/exif";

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

test("non-JPEG formats are reported as not strippable", () => {
	const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
	const result = stripExif(png, "bild.png");
	assert.equal(result.stripped, false);
});
