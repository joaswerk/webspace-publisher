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
