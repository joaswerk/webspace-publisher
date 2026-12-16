import { test } from "node:test";
import assert from "node:assert/strict";
import { injectHeadingIds, replaceSeriesList } from "../src/render/postprocess";
import { replaceTemplatePlaceholders } from "../src/render/placeholder";
import { CollisionError } from "../src/errors";

test("heading ids use the shared slug function", () => {
	const html = injectHeadingIds("<h2>Über den Start</h2>", "x.md");
	assert.match(html, /<h2 id="ueber-den-start">/);
});

test("heading collision aborts the build", () => {
	assert.throws(
		() => injectHeadingIds("<h2>Grüße</h2><h3>Gruesse</h3>", "x.md"),
		CollisionError,
	);
});

test("SERIES_LIST marker replaced, missing marker reported", () => {
	const [replaced, present] = replaceSeriesList("<p>SERIES_LIST</p>", [
		{ title: "Teil 1", url: "01.html" },
	]);
	assert.match(replaced, /<li><a href="01\.html">Teil 1<\/a><\/li>/);
	assert.equal(present, true);

	const [noMarker, present2] = replaceSeriesList("<p>kein Marker</p>", []);
	assert.equal(noMarker, "<p>kein Marker</p>");
	assert.equal(present2, false);
});

test("template placeholders are escaped except CONTENT", () => {
	const out = replaceTemplatePlaceholders(
		"<title>{{TITLE}}</title><div>{{CONTENT}}</div>",
		{
			TITLE: { escaped: 'A "<b>" & B' },
			CONTENT: { raw: "<p>gerendert</p>" },
		},
	);
	assert.match(out, /<title>A &quot;&lt;b&gt;&quot; &amp; B<\/title>/);
	assert.match(out, /<div><p>gerendert<\/p><\/div>/);
});

import {
	neutralizeLocalUrls,
	replacePdfMarkers,
	stripObsidianChrome,
	wrapTables,
} from "../src/render/postprocess";

test("SERIES_LIST alone in a paragraph replaces the paragraph (no <ul> inside <p>)", () => {
	const [out] = replaceSeriesList('<p dir="auto">SERIES_LIST</p>', [
		{ title: "Teil 1", url: "01.html" },
	]);
	assert.doesNotMatch(out, /<p/);
	assert.match(out, /^<ul class="aip-series-list">/);
});

test("PDF token alone in a paragraph becomes a link paragraph", () => {
	const out = replacePdfMarkers(
		'<p dir="auto">@@AIP-PDF-pdf0@@</p>',
		() => ({ url: "assets/x.1234abcd.pdf", title: "x.pdf" }),
		false,
	);
	assert.match(out, /^<p><a class="aip-pdf-link" href="assets\/x\.1234abcd\.pdf" target="_blank" rel="noopener">/);
});

test("PDF token becomes iframe with fallback link when pdf_embed is on", () => {
	const out = replacePdfMarkers(
		"<p>@@AIP-PDF-pdf1@@</p>",
		() => ({ url: "assets/x.pdf", title: "x.pdf" }),
		true,
	);
	assert.match(out, /<iframe src="assets\/x\.pdf" title="x\.pdf">/);
	assert.match(out, /rel="noopener">x\.pdf öffnen<\/a>/);
});

test("Obsidian UI chrome is removed", () => {
	const html =
		'<pre><button class="copy-code-button">Kopieren</button><code>x</code></pre>' +
		'<h2>T<div class="heading-collapse-indicator collapse-indicator collapse-icon"><svg></svg></div></h2>' +
		'<div class="callout"><div class="callout-title"><div class="callout-fold"><svg></svg></div></div></div>';
	const out = stripObsidianChrome(html);
	assert.doesNotMatch(out, /copy-code-button|collapse-indicator|callout-fold/);
	assert.match(out, /<code>x<\/code>/);
	assert.match(out, /callout-title/);
});

test("tables are wrapped for horizontal scrolling", () => {
	const out = wrapTables("<table><tr><td>1</td></tr></table>");
	assert.match(out, /^<div class="aip-table-wrapper"><table>/);
	assert.match(out, /<\/table><\/div>$/);
});

test("local app:// and file:// URLs are removed and reported", () => {
	const warnings: string[] = [];
	const out = neutralizeLocalUrls(
		'<img src="app://local/C:/Users/x/bild.png?123" alt="a"><a href="file:///etc/passwd">l</a><img src="assets/ok.png">',
		(m) => warnings.push(m),
	);
	assert.doesNotMatch(out, /app:|file:/);
	assert.match(out, /<img alt="a">/);
	assert.match(out, /src="assets\/ok\.png"/);
	assert.equal(warnings.length, 2);
	assert.doesNotMatch(warnings.join(" "), /Users/);
});

import { findUnrenderedPluginBlocks } from "../src/render/postprocess";

test("unrendered plugin code blocks are detected, ordinary code is not", () => {
	const html =
		'<pre><code class="language-mermaid">graph TD</code></pre>' +
		'<pre><code class="language-js">let x</code></pre>' +
		'<pre class="language-dataview"><code class="language-dataview is-loaded">TABLE</code></pre>';
	assert.deepEqual(findUnrenderedPluginBlocks(html).sort(), ["dataview", "mermaid"]);
});
