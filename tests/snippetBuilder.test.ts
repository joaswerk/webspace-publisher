import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSnippet, prefixClasses, assertFragment, SnippetInput } from "../src/export/snippetBuilder";
import { PageRenderer } from "../src/export/siteBuilder";
import { ValidationError } from "../src/errors";
import { MemIO, minimalPng, yaml } from "./fixtures";

const NOTE = "Wissen/Tipp.md";
const renderer: PageRenderer = {
	render: async (md) =>
		`<div class="markdown-rendered note"><p class="x y">${md.replace(/!\[([^\]]*)\]\(([^)]*)\)/g, '<img alt="$1" src="$2">')}</p></div>`,
};
const opts = { parseYaml: yaml };

function setup(body: string): { io: MemIO; base: SnippetInput } {
	const io = new MemIO();
	io.files.set(NOTE, `---\ntitle: "Tipp"\n---\n\n${body}\n`);
	io.files.set("bilder/foto.png", minimalPng());
	return {
		io,
		base: {
			notePath: NOTE,
			noteRaw: io.files.get(NOTE) as string,
			allFiles: [...io.files.keys()],
			assetBaseUrl: "https://example.com/assets/",
			includeStyle: true,
			wrapperTemplate: null,
		},
	};
}

test("snippet: reines Fragment ohne Dokumentgerüst", async () => {
	const { io, base } = setup("Hallo");
	const r = await buildSnippet(base, io, renderer, opts);
	assert.doesNotMatch(r.html, /<!doctype|<html|<head|<body/i);
	assert.match(r.html, /^<style>/);
	assert.match(r.html, /<div class="aip-snippet-root">/);
});

test("snippet: alle Klassen tragen das Präfix aip-snippet-", async () => {
	const { io, base } = setup("Hallo");
	const r = await buildSnippet(base, io, renderer, opts);
	const classes = [...r.html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/));
	assert.ok(classes.length >= 3);
	for (const c of classes) {
		assert.match(c, /^aip-snippet-/, `Klasse ohne Präfix: ${c}`);
	}
});

test("snippet: prefixClasses ersetzt aip- und fügt Präfix hinzu, ist idempotent", () => {
	const once = prefixClasses('<p class="aip-x foo">a</p>');
	assert.equal(once, '<p class="aip-snippet-x aip-snippet-foo">a</p>');
	assert.equal(prefixClasses(once), once);
});

test("snippet: Asset-URLs sind absolut, keine relativen Pfade", async () => {
	const { io, base } = setup("![[foto.png]]");
	const r = await buildSnippet(base, io, renderer, opts);
	assert.equal(r.assets.length, 1);
	assert.ok(r.html.includes(`src="https://example.com/assets/${r.assets[0].name}"`), r.html);
	assert.doesNotMatch(r.html, /src="(?!https:\/\/)/);
});

test("snippet: Basis-URL ohne Schrägstrich wird ergänzt", async () => {
	const { io, base } = setup("![[foto.png]]");
	const r = await buildSnippet({ ...base, assetBaseUrl: "https://example.com/a" }, io, renderer, opts);
	assert.ok(r.html.includes(`https://example.com/a/${r.assets[0].name}`));
});

test("snippet: fehlende Asset-URL bei genutzten Dateien ist ein Fehler vor dem Kopieren", async () => {
	const { io, base } = setup("![[foto.png]]");
	await assert.rejects(
		buildSnippet({ ...base, assetBaseUrl: "" }, io, renderer, opts),
		(e: Error) => e instanceof ValidationError && /Asset-URL/.test(e.message),
	);
});

test("snippet: ohne Assets ist keine Asset-URL nötig", async () => {
	const { io, base } = setup("nur Text");
	const r = await buildSnippet({ ...base, assetBaseUrl: "" }, io, renderer, opts);
	assert.equal(r.assets.length, 0);
});

test("snippet: relative oder nicht-http Basis-URL wird abgelehnt", async () => {
	const { io, base } = setup("![[foto.png]]");
	await assert.rejects(
		buildSnippet({ ...base, assetBaseUrl: "../assets/" }, io, renderer, opts),
		ValidationError,
	);
	await assert.rejects(
		buildSnippet({ ...base, assetBaseUrl: "javascript:alert(1)//" }, io, renderer, opts),
		ValidationError,
	);
});

test("snippet: Stil lässt sich abschalten", async () => {
	const { io, base } = setup("x");
	const r = await buildSnippet({ ...base, includeStyle: false }, io, renderer, opts);
	assert.doesNotMatch(r.html, /<style>/);
});

test("snippet: Wrapper braucht {{CONTENT}} und darf kein Dokument sein", async () => {
	const { io, base } = setup("x");
	await assert.rejects(
		buildSnippet({ ...base, wrapperTemplate: "<div>ohne</div>" }, io, renderer, opts),
		ValidationError,
	);
	await assert.rejects(
		buildSnippet({ ...base, wrapperTemplate: "<html>{{CONTENT}}</html>" }, io, renderer, opts),
		ValidationError,
	);
	const ok = await buildSnippet(
		{ ...base, wrapperTemplate: "<section>{{STYLE}}<h2>{{TITLE}}</h2>{{CONTENT}}</section>" },
		io,
		renderer,
		opts,
	);
	assert.match(ok.html, /^<section><style>/);
	assert.match(ok.html, /<h2>Tipp<\/h2>/);
});

test("snippet: Links auf andere Notizen werden Text", async () => {
	const { io, base } = setup("Siehe [[Andere Notiz]].");
	io.files.set("Wissen/Andere Notiz.md", "x");
	const r = await buildSnippet({ ...base, allFiles: [...io.files.keys()] }, io, renderer, opts);
	assert.doesNotMatch(r.html, /href=/);
});

test("snippet: assertFragment", () => {
	assert.throws(() => assertFragment("<!DOCTYPE html><p>"), ValidationError);
	assert.throws(() => assertFragment("<body>x</body>"), ValidationError);
	assert.doesNotThrow(() => assertFragment("<div>ok</div>"));
});
