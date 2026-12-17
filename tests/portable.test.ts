import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { sha256Hex } from "../src/util/sha256";
import { secureRandomInt } from "../src/util/random";
import { shareIdFor } from "../src/share/shareManager";

test("sha256: bekannte Testvektoren", () => {
	assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
	assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
	assert.equal(
		sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
		"248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
	);
});

test("sha256: identisch mit Node für alle Längen um die Blockgrenzen", () => {
	for (let n = 0; n <= 300; n++) {
		const data = randomBytes(n);
		assert.equal(sha256Hex(data), createHash("sha256").update(data).digest("hex"), `Länge ${n}`);
	}
});

test("sha256: große Datei (1 MiB) und UTF-8-Text stimmen mit Node überein", () => {
	const big = randomBytes(1024 * 1024);
	assert.equal(sha256Hex(big), createHash("sha256").update(big).digest("hex"));
	const text = "Notizen/Über uns – größer ✓.md";
	assert.equal(sha256Hex(text), createHash("sha256").update(text, "utf8").digest("hex"));
});

test("shareIdFor bleibt kompatibel zu bereits gespeicherten Ids", () => {
	const p = "Notizen/Idee.md";
	assert.equal(shareIdFor(p), createHash("sha256").update(p, "utf8").digest("hex").slice(0, 16));
});

test("secureRandomInt: Bereich, Verteilung grob gleichmäßig, ungültige Grenzen", () => {
	const counts = new Array<number>(31).fill(0);
	for (let i = 0; i < 31000; i++) {
		const v = secureRandomInt(31);
		assert.ok(Number.isInteger(v) && v >= 0 && v < 31);
		counts[v]++;
	}
	for (const c of counts) {
		assert.ok(c > 700 && c < 1300, `ungleichmäßig: ${c}`);
	}
	assert.equal(secureRandomInt(1), 0);
	assert.throws(() => secureRandomInt(0), RangeError);
	assert.throws(() => secureRandomInt(1.5), RangeError);
});
