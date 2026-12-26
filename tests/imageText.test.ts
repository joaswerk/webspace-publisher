import { test } from "node:test";
import assert from "node:assert/strict";
import { linkImagePairs, transformImageTextCallouts } from "../src/render/imageText";
import { buildMetaLine } from "../src/export/pagePipeline";
import { parseSiteConfig } from "../src/config/siteConfig";
import { yaml } from "./fixtures";

const callout = (meta: string, inner: string) =>
	`<div data-callout-metadata="${meta}" data-callout="bild-text" class="callout"><div class="callout-title"><div class="callout-title-inner">Bild-text</div></div><div class="callout-content">${inner}</div></div>`;

test("Bild neben Text: Bild links, Text rechts, Titel entfällt", () => {
	const out = transformImageTextCallouts(
		`<p>vorher</p>${callout("", `<p><img src="a.png" alt=""></p><p>Text <b>fett</b></p>`)}<p>nachher</p>`,
	);
	assert.match(out, /<div class="aip-imgtext"><div class="aip-imgtext-img"><img src="a\.png" alt=""><\/div><div class="aip-imgtext-text"><p>Text <b>fett<\/b><\/p><\/div><\/div>/);
	assert.doesNotMatch(out, /callout|Bild-text/);
	assert.match(out, /^<p>vorher<\/p>.*<p>nachher<\/p>$/);
});

test("Bild neben Text: rechts, verlinktes Bild, mehrere Blöcke, ohne Bild", () => {
	const out = transformImageTextCallouts(
		callout("rechts", `<p><a href="https://x.de"><img src="a.png"></a></p><p>T</p>`) +
			callout("", `<p>nur Text</p>`),
	);
	assert.match(out, /aip-imgtext aip-imgtext--right"><div class="aip-imgtext-img"><a href="https:\/\/x\.de"><img src="a\.png"><\/a>/);
	assert.match(out, /aip-imgtext--noimg/);
});

test("Bild-Link: Bild direkt vor Link wird verlinktes Bild", () => {
	assert.equal(
		linkImagePairs("![Alt](bild.png)[Zur Seite](https://x.de)"),
		'[![Alt](bild.png)](https://x.de "Zur Seite")',
	);
	assert.equal(linkImagePairs("![[foto.jpg]][Ziel](<https://x.de/a b>)"), '[![[foto.jpg]]](<https://x.de/a b> "Ziel")');
	assert.equal(linkImagePairs('![](<mein bild.png> "T")[](https://x.de)'), '[![](<mein bild.png> "T")](https://x.de)');
});

test("Bild-Link: Leerzeichen/Zeilenumbruch dazwischen und Code bleiben unverändert", () => {
	const keep = "![a](b.png) [c](https://x.de)\n\n![a](b.png)\n[c](https://x.de)\n\n`![a](b.png)[c](d)`\n\n```\n![a](b.png)[c](d)\n```\n";
	assert.equal(linkImagePairs(keep), keep);
});

test("Lesezeit: Standard aus, nur mit reading_time: true", () => {
	assert.equal(buildMetaLine(undefined, "ein zwei drei"), "");
	assert.equal(buildMetaLine("2026-01-01", "x"), '<p class="aip-meta">Stand: 2026-01-01</p>');
	assert.match(buildMetaLine(undefined, "x", true), /Min\. Lesezeit/);
});

test("_site.md: neue Felder, Standardwerte und Fehler", () => {
	const base = `site_name: "S"\nsite_id: "s"\npublic_base_url: "https://a.de/"\nremote_path: "/x/"\n`;
	const def = parseSiteConfig(`---\n${base}---\n`, "f", yaml);
	assert.equal(def.mainSiteUrl, "");
	assert.equal(def.cssMode, "link");
	assert.equal(def.contentWidth, "720px");
	assert.deepEqual(def.look, {});
	const full = parseSiteConfig(
		`---\n${base}main_site: "https://h.de/"\ncss_mode: "copy"\ncontent_width: "1000px"\nbanner: "b.png"\nbanner_width: "content"\nbackground_color: "#eef"\nbackground_image: "h.png"\nreading_time: true\n---\n`,
		"f",
		yaml,
	);
	assert.equal(full.cssMode, "copy");
	assert.equal(full.contentWidth, "1000px");
	assert.deepEqual(full.look, { banner: "b.png", bannerWidth: "content", backgroundColor: "#eef", backgroundImage: "h.png", readingTime: true });
	for (const bad of ['css_mode: "x"', 'content_width: "breit"', 'background_color: "url(x)"', 'banner_width: "halb"', 'main_site: "ftp://x"']) {
		assert.throws(() => parseSiteConfig(`---\n${base}${bad}\n---\n`, "f", yaml), /Ungültiges _site\.md/, bad);
	}
});

import { separateCalloutImages } from "../src/render/imageText";

test("bild-text Callout: Leerzeile nach Bild-Zeile, sonst unverändert", () => {
	assert.equal(
		separateCalloutImages("> [!bild-text]\n> ![](a.png)\n> Text **fett**\n\nNormal\n![](b.png)\nText"),
		"> [!bild-text]\n> ![](a.png)\n>\n> Text **fett**\n\nNormal\n![](b.png)\nText",
	);
	assert.equal(
		separateCalloutImages("> [!bild-text|rechts]\n> [![](a.png)](https://x.de)\n> Text"),
		"> [!bild-text|rechts]\n> [![](a.png)](https://x.de)\n>\n> Text",
	);
	const ok = "> [!bild-text]\n> ![](a.png)\n>\n> Text";
	assert.equal(separateCalloutImages(ok), ok);
	const other = "> [!note]\n> ![](a.png)\n> Text";
	assert.equal(separateCalloutImages(other), other);
});
