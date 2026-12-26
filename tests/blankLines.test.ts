import assert from "node:assert/strict";
import { GAP_HTML, preserveBlankLines } from "../src/render/blankLines";
import { test } from "node:test";

test("ein normaler Absatzabstand bleibt unverändert", () => {
	assert.equal(preserveBlankLines("A\n\nB"), "A\n\nB");
});

test("jede zusätzliche Leerzeile ergibt einen Abstandhalter", () => {
	assert.equal(preserveBlankLines("A\n\n\nB"), `A\n\n${GAP_HTML}\n\nB`);
	assert.equal(preserveBlankLines("A\n\n\n\nB"), `A\n\n${GAP_HTML}\n\n${GAP_HTML}\n\nB`);
});

test("Leerzeilen in Codeblöcken bleiben unverändert", () => {
	const src = "A\n\n```\nx\n\n\ny\n```\n\nB";
	assert.equal(preserveBlankLines(src), src);
});

test("Leerzeilen am Anfang und am Ende werden nicht verändert", () => {
	assert.equal(preserveBlankLines("\n\n\nA"), "\n\n\nA");
	assert.equal(preserveBlankLines("A\n\n\n"), "A\n\n\n");
});

test("Listen, Zitate und Tabellen, die über die Leerzeilen weiterlaufen, bleiben unverändert", () => {
	assert.equal(preserveBlankLines("- a\n\n\n- b"), "- a\n\n\n- b");
	assert.equal(preserveBlankLines("> a\n\n\n> b"), "> a\n\n\n> b");
	assert.equal(preserveBlankLines("| a |\n\n\n| b |"), "| a |\n\n\n| b |");
});

test("Ende einer Liste mit zusätzlichen Leerzeilen davor ergibt Abstand", () => {
	assert.equal(preserveBlankLines("- a\n\n\nText"), `- a\n\n${GAP_HTML}\n\nText`);
});

test("Überschrift und Absatz mit zusätzlicher Leerzeile", () => {
	assert.equal(preserveBlankLines("# T\n\n\nText"), `# T\n\n${GAP_HTML}\n\nText`);
});
