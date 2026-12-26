import { test } from "node:test";
import assert from "node:assert/strict";
import {
	LinkContext,
	NoteTarget,
	resolveWikilinksInSource,
} from "../src/render/linkResolver";

function makeContext(
	targets: Record<string, NoteTarget>,
	exported: Set<string>,
): { ctx: LinkContext; warnings: string[] } {
	const warnings: string[] = [];
	const targetsLower = new Map<string, NoteTarget[]>();
	for (const t of Object.values(targets)) {
		const key = t.path.split("/").pop()!.replace(/\.md$/, "").toLowerCase();
		targetsLower.set(key, [...(targetsLower.get(key) ?? []), t]);
	}
	const ctx: LinkContext = {
		sourcePath: "test.md",
		pdfEmbed: false,
		relPrefix: "..",
		resolveNote: (target) => {
			const list = targetsLower.get(target.toLowerCase());
			if (!list || list.length === 0) {
				return [];
			}
			return list.length > 1 ? "ambiguous" : list;
		},
		isExported: (p) => exported.has(p),
		assetUrl: () => null,
		warn: (m) => warnings.push(m),
		registerPdf: () => "pdf0",
	};
	return { ctx, warnings };
}

const targets = {
	note1: {
		path: "_WebPublish/sites/s/reihe-a/01-einstieg.md",
		title: "Einstieg",
		outputFile: "reihe-a/01-einstieg.html",
	},
	note2: {
		path: "_WebPublish/sites/s/reihe-a/02-weiter.md",
		title: "Weiter",
		outputFile: "reihe-a/02-weiter.html",
	},
};

test("wikilink with alias uses only the alias as link text", () => {
	const { ctx } = makeContext(targets, new Set(Object.values(targets).map((t) => t.path)));
	const out = resolveWikilinksInSource("[[01-einstieg|Mein Text]]", ctx);
	assert.match(out, /\[Mein Text\]\(\.\.\/reihe-a\/01-einstieg\.html\)/);
});

test("wikilink without alias shows the note title", () => {
	const { ctx } = makeContext(targets, new Set(Object.values(targets).map((t) => t.path)));
	const out = resolveWikilinksInSource("[[01-einstieg]]", ctx);
	assert.match(out, /\[Einstieg\]\(/);
});

test("heading link gets slugified anchor", () => {
	const { ctx } = makeContext(targets, new Set(Object.values(targets).map((t) => t.path)));
	const out = resolveWikilinksInSource("[[01-einstieg#Über den Start|Start]]", ctx);
	assert.match(out, /#ueber-den-start\)/);
});

test("unresolved wikilink becomes plain text with warning", () => {
	const { ctx, warnings } = makeContext(targets, new Set());
	const out = resolveWikilinksInSource("[[fehlt|Alias]]", ctx);
	assert.equal(out, "Alias");
	assert.equal(warnings.length, 1);
	assert.match(warnings[0], /Unaufgelöster Wikilink/);
});

test("ambiguous wikilink is not guessed", () => {
	const dup = {
		a: { path: "x/a.md", title: "A", outputFile: "s/a.html" },
		b: { path: "y/a.md", title: "A", outputFile: "t/a.html" },
	};
	const { ctx, warnings } = makeContext(dup, new Set());
	const out = resolveWikilinksInSource("[[a]]", ctx);
	assert.equal(out, "a");
	assert.match(warnings[0], /Mehrdeutiger Wikilink/);
});

test("out-of-scope transclusion is omitted without private path", () => {
	const { ctx, warnings } = makeContext(targets, new Set());
	const out = resolveWikilinksInSource("Vorher ![[geheim]] Nachher", ctx);
	assert.equal(out, "Vorher  Nachher");
	assert.equal(warnings.length, 1);
	assert.match(warnings[0], /ausgelassen/);
	assert.doesNotMatch(warnings[0], /geheim\/geheim\.md/);
});

test("in-scope transclusion is kept for the renderer", () => {
	const { ctx } = makeContext(targets, new Set(Object.values(targets).map((t) => t.path)));
	const out = resolveWikilinksInSource("![[01-einstieg]]", ctx);
	assert.equal(out, "![[01-einstieg]]");
});

function withAssets(map: Record<string, string>) {
	const { ctx, warnings } = makeContext({}, new Set());
	ctx.assetUrl = (t) => map[t] ?? null;
	return { ctx, warnings };
}

test("markdown images are rewritten to the exported asset URL", () => {
	const { ctx } = withAssets({ "attachments/Mein Bild.png": "../assets/Mein-Bild.abcd1234.png" });
	const out = resolveWikilinksInSource(
		"Text ![Alt|300](attachments/Mein%20Bild.png) und ![ext](https://example.com/a.png)",
		ctx,
	);
	assert.ok(
		out.includes('<img data-aip-src="../assets/Mein-Bild.abcd1234.png" alt="Alt" width="300">'),
		out,
	);
	assert.match(out, /!\[ext\]\(https:\/\/example\.com\/a\.png\)/);
});

test("image embeds are emitted as raw HTML img (Obsidian keeps those verbatim)", () => {
	const { ctx } = withAssets({ "bild.png": "assets/bild.1234abcd.png" });
	assert.equal(
		resolveWikilinksInSource('![[bild.png|10x20]] ![a"b](bild.png)', ctx),
		'<img data-aip-src="assets/bild.1234abcd.png" alt="bild.png" width="10" height="20"> <img data-aip-src="assets/bild.1234abcd.png" alt="a&quot;b">',
	);
});

test("image embed with size alias keeps the size, not alt text", () => {
	const { ctx } = withAssets({ "bild.png": "../assets/bild.1234abcd.png" });
	const out = resolveWikilinksInSource("![[bild.png|300]] ![[bild.png|Ein Foto]]", ctx);
	assert.ok(out.includes('<img data-aip-src="../assets/bild.1234abcd.png" alt="bild.png" width="300">'), out);
	assert.ok(out.includes('alt="Ein Foto"'), out);
	assert.ok(!out.includes("![["), out);
});

test("PDF embed becomes a text token", () => {
	const { ctx } = withAssets({ "doc.pdf": "../assets/doc.1234abcd.pdf" });
	assert.equal(resolveWikilinksInSource("![[doc.pdf]]", ctx), "@@AIP-PDF-pdf0@@");
});

test("wikilinks and images inside code stay literal", () => {
	const { ctx, warnings } = makeContext(targets, new Set());
	const src = "`[[Unbekannt]]`\n\n```md\n[[Unbekannt]] ![[x.png]]\n```\n\n[[Unbekannt]]";
	const out = resolveWikilinksInSource(src, ctx);
	assert.match(out, /^`\[\[Unbekannt\]\]`/);
	assert.match(out, /```md\n\[\[Unbekannt\]\] !\[\[x\.png\]\]\n```/);
	assert.match(out, /\n\nUnbekannt$/);
	assert.equal(warnings.length, 1);
});

test("block references are plain text with a report entry", () => {
	const { ctx, warnings } = makeContext(targets, new Set());
	const out = resolveWikilinksInSource("Siehe [[Einstieg#^abc123]] und [[Weiter#^x|dort]].", ctx);
	assert.equal(out, "Siehe Einstieg und dort.");
	assert.equal(warnings.length, 2);
	assert.match(warnings[0], /Blockreferenz/);
});

test("anchor link inside the same note stays on the page", () => {
	const { ctx, warnings } = makeContext(targets, new Set());
	const out = resolveWikilinksInSource("Zurück zu [[#Über den Start]] oder [[#Details|hier]].", ctx);
	assert.equal(out, "Zurück zu [Über den Start](#ueber-den-start) oder [hier](#details).");
	assert.equal(warnings.length, 0);
});

test("Markdown-Bilder: spitze Klammern mit Leerzeichen und Titel werden exportiert", () => {
	const { ctx } = withAssets({
		"bilder/Mein Bild.png": "assets/Mein-Bild.1111aaaa.png",
		"bilder/foto.png": "assets/foto.2222bbbb.png",
	});
	const out = resolveWikilinksInSource(
		'![](<bilder/Mein Bild.png>) ![x](bilder/foto.png "Titel") ![y](bilder/foto.png \'T\')',
		ctx,
	);
	assert.ok(out.includes('<img data-aip-src="assets/Mein-Bild.1111aaaa.png" alt="">'), out);
	assert.equal((out.match(/foto\.2222bbbb\.png/g) ?? []).length, 2, out);
	assert.ok(!out.includes("!["), out);
});

test("Audio, Video und Dateien: Einbettung und Link werden als passende Elemente ausgegeben", () => {
	const { ctx } = withAssets({
		"aufnahmen/ton.mp3": "assets/ton.aaaa1111.mp3",
		"ton.mp3": "assets/ton.aaaa1111.mp3",
		"film.mp4": "assets/film.bbbb2222.mp4",
		"daten.xlsx": "assets/daten.cccc3333.xlsx",
		"x.pdf": "assets/x.dddd4444.pdf",
	});
	const out = resolveWikilinksInSource(
		"![[ton.mp3]]\n\n![[film.mp4|320]]\n\n![[daten.xlsx]]\n\n[[ton.mp3]] [Hör rein](aufnahmen/ton.mp3) [PDF](x.pdf) [Seite](https://example.com/seite.html)",
		ctx,
	);
	assert.ok(out.includes('<audio controls preload="none" data-aip-src="assets/ton.aaaa1111.mp3"></audio>'), out);
	assert.ok(out.includes('<video controls preload="metadata" data-aip-src="assets/film.bbbb2222.mp4" width="320"></video>'), out);
	assert.ok(out.includes('<a data-aip-href="assets/daten.cccc3333.xlsx">daten.xlsx</a>'), out);
	assert.ok(out.includes('<a data-aip-href="assets/ton.aaaa1111.mp3">ton.mp3</a>'), out);
	assert.ok(out.includes('<a data-aip-href="assets/ton.aaaa1111.mp3">Hör rein</a>'), out);
	assert.ok(out.includes('<a data-aip-href="assets/x.dddd4444.pdf">PDF</a>'), out);
	assert.ok(out.includes("[Seite](https://example.com/seite.html)"), out);
});

test("externe URL wird nur umgeschrieben, wenn sie geladen wurde (nie auf gleichnamige lokale Datei)", () => {
	const map: Record<string, string> = { "https://cdn.example.com/a.png": "assets/a.9999eeee.png" };
	const { ctx } = withAssets({ "a.png": "assets/lokal.0000ffff.png" });
	ctx.assetUrl = (t) => map[t] ?? (t === "a.png" ? "assets/lokal.0000ffff.png" : null);
	const out = resolveWikilinksInSource(
		"![](https://cdn.example.com/a.png) ![](https://other.example.com/a.png)",
		ctx,
	);
	assert.ok(out.includes("assets/a.9999eeee.png"), out);
	assert.ok(out.includes("![](https://other.example.com/a.png)"), out);
});

test("Bildausrichtung per Schlüsselwort: mitte, rechts, links, auch mit Größe und Alt-Text", () => {
	const { ctx } = withAssets({ "bild.png": "../assets/bild.1234abcd.png" });
	const out = resolveWikilinksInSource(
		"![[bild.png|mitte]] ![[bild.png|rechts|300]] ![[bild.png|Ein Foto|links]] ![Alt|center|200](bild.png)",
		ctx,
	);
	assert.ok(out.includes('alt="bild.png" class="aip-img-center">'), out);
	assert.ok(out.includes('alt="bild.png" width="300" class="aip-img-right">'), out);
	assert.ok(out.includes('alt="Ein Foto" class="aip-img-left">'), out);
	assert.ok(out.includes('alt="Alt" width="200" class="aip-img-center">'), out);
});
