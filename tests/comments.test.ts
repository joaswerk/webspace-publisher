import { test } from "node:test";
import assert from "node:assert/strict";
import { stripComments, stripHtmlComments } from "../src/render/comments";
import { descriptionFrom } from "../src/export/pagePipeline";
import { parseArticleFrontmatter } from "../src/config/siteConfig";
import { yaml } from "./fixtures";

const describe = (raw: string) => {
	const fm = parseArticleFrontmatter(raw, yaml);
	return descriptionFrom(fm.description, fm.cautiousBody);
};

test("Kommentare: im Satz, als Block, als HTML; Code bleibt", () => {
	assert.equal(stripComments("a %%geheim%% b").text, "a  b");
	assert.equal(stripComments("a <!-- geheim --> b").text, "a  b");
	assert.equal(stripComments("vor\n\n%%\ngeheim\n\nnoch mehr\n%%\n\nnach").text, "vor\n\nnach");
	assert.equal(stripComments("%%geheim%%\nText").text, "Text");
	const code = "`%%kein Kommentar%%`\n\n```\n%% auch nicht %%\n<!-- x -->\n```\n";
	assert.deepEqual(stripComments(code), { text: code, cautious: code, unclear: false });
	assert.equal(stripComments("%%a `b` c%%d").text, "d");
	assert.equal(stripHtmlComments("<p>a<!-- geheim --></p>"), "<p>a</p>");
});

test("Kommentare: Prozentzeichen im Text sind keiner", () => {
	for (const s of ["100% sicher, 50% Rabatt", "genau 100%% sicher", "a <!-- b"]) {
		assert.deepEqual(stripComments(s), { text: s, cautious: s, unclear: false });
	}
});

test("Kommentare: unklare Stellen bleiben im Text, aber nicht in der vorsichtigen Fassung", () => {
	const open = stripComments("sichtbar\n\n%%nie geschlossen\n\nmehr");
	assert.equal(open.text, "sichtbar\n\n%%nie geschlossen\n\nmehr");
	assert.equal(open.cautious, "sichtbar\n\n");
	assert.equal(open.unclear, true);
	const late = stripComments("a %%geheim\n\nauch%% b");
	assert.equal(late.text, "a %%geheim\n\nauch%% b");
	assert.equal(late.cautious, "a  b");
	assert.equal(late.unclear, true);
});

test("Beschreibung: weder Kommentare noch Pfade, nur sichtbarer Text", () => {
	assert.equal(describe("%%Teilnehmerin anrufen%%\nHallo Welt"), "Hallo Welt");
	assert.equal(describe("---\ntitle: x\n---\n[[Privat/Personen/Notiz|Freund]] kommt"), "Freund kommt");
	assert.equal(describe("[[Privat/Personen/Notiz]] und [[Privat/N#Teil]]"), "Notiz und Teil");
	assert.equal(describe("![[Privat/foto.png|300]]![x](Privat/b.png) Text [hier](<Privat/a b.pdf>)"), "Text hier");
	assert.equal(describe("| [[Privat/N\\|Text]] |").replace(/\|/g, "").trim(), "Text");
	assert.equal(describe("> [!note]- Titel\n> <b class=\"x\">Inhalt</b>").replace(/\s+/g, " "), "Titel Inhalt");
	// The cut must not fall into the middle of a link and leave its path behind.
	assert.doesNotMatch(describe(`${"wort ".repeat(78)}[[Privat/Personen/Notiz|Freund]]`), /Privat/);
	assert.doesNotMatch(describe("Text\n\n%%geheim ohne Ende"), /geheim/);
});
