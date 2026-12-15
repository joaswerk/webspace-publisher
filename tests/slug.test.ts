import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, assignSlugs } from "../src/slug";
import { CollisionError } from "../src/errors";

test("slugify: German umlauts and ß", () => {
	assert.equal(slugify("Teil 1: Der Einstieg"), "teil-1-der-einstieg");
	assert.equal(slugify("Änderungen Übersicht"), "aenderungen-uebersicht");
	assert.equal(slugify("Fußnote"), "fussnote");
	assert.equal(slugify("Grüße & Co."), "gruesse-co");
});

test("slugify: NFC, collapse and trim", () => {
	assert.equal(slugify("A\u0308  multiple   spaces--x-"), "ae-multiple-spaces-x");
	assert.equal(slugify("  --Rand--  "), "rand");
});

test("slugify: empty result is empty string (caller must fail)", () => {
	assert.equal(slugify("***"), "");
});

test("assignSlugs: collision aborts with message, no suffixing", () => {
	assert.throws(
		() =>
			assignSlugs([
				{ key: "a", label: "Grüße" },
				{ key: "b", label: "Gruesse" },
			]),
		(e: unknown) => {
			assert.ok(e instanceof CollisionError);
			assert.match((e as CollisionError).message, /Slug-Kollision/);
			assert.match((e as CollisionError).message, /keine automatische Suffix-Vergabe/);
			return true;
		},
	);
});

test("assignSlugs: distinct slugs map back to keys", () => {
	const map = assignSlugs([
		{ key: "a", label: "Reihe A" },
		{ key: "b", label: "Reihe B" },
	]);
	assert.equal(map.get("a"), "reihe-a");
	assert.equal(map.get("b"), "reihe-b");
});
