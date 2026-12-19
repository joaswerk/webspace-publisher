import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	anleitungText,
	applyPropertyBlock,
	PROPERTY_DOCS,
	SITE_BLOCK_END,
	SITE_BLOCK_START,
} from "../src/docs/propertyDocs";

test("jede ausgewertete Property ist dokumentiert (und umgekehrt)", () => {
	const src = readFileSync("src/config/siteConfig.ts", "utf8");
	const used = new Set([...src.matchAll(/\bdata\.([a-z_]+)/g)].map((m) => m[1]));
	const documented = new Set(PROPERTY_DOCS.map((p) => p.name));
	assert.deepEqual([...used].filter((k) => !documented.has(k)).sort(), [], "nicht dokumentiert");
	assert.deepEqual([...documented].filter((k) => !used.has(k)).sort(), [], "dokumentiert, aber nirgends ausgewertet");
	assert.equal(documented.size, PROPERTY_DOCS.length, "keine doppelten Namen");
});

test("Property-Block: wird ergänzt, ist idempotent, ändert nichts außerhalb der Markierungen", () => {
	const raw = "---\nsite_name: x\n---\n\nMeine Notiz zur Site.\n";
	const once = applyPropertyBlock(raw);
	assert.ok(once.startsWith(raw.trimEnd()));
	assert.ok(once.includes(SITE_BLOCK_START) && once.includes(SITE_BLOCK_END));
	assert.equal(applyPropertyBlock(once), once);
	const edited = once.replace("Meine Notiz zur Site.", "Geändert.") + "\nNachtrag unter dem Block\n";
	const stale = edited.replace(/## Properties dieser Site[\s\S]*?(?=<!-- wsp:properties:end -->)/, "ALT\n");
	const refreshed = applyPropertyBlock(stale);
	assert.match(refreshed, /Geändert\./);
	assert.match(refreshed, /Nachtrag unter dem Block/);
	assert.doesNotMatch(refreshed, /ALT/);
	assert.match(refreshed, /`main_site`/);
});

test("Anleitung enthält Ablauf und alle Property-Tabellen", () => {
	const t = anleitungText("9.9.9");
	assert.match(t, /Version 9\.9\.9/);
	for (const h of ["## Properties der Site", "## Properties eines Ordners", "## Properties einer Notiz", "%"]) {
		assert.ok(t.includes(h), h);
	}
	assert.match(t, /`overview`/);
	assert.match(t, /`nav_layout`/);
});
