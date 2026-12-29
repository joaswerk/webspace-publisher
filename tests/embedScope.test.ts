import { test } from "node:test";
import assert from "node:assert/strict";
import { EmbedElement, removeUnpublishedEmbeds } from "../src/render/embedScope";

class El implements EmbedElement {
	parentElement: El | null = null;
	removed = false;
	constructor(readonly src: string, readonly children: El[] = []) {
		for (const c of children) {
			c.parentElement = this;
		}
	}
	getAttribute(): string {
		return this.src;
	}
	remove(): void {
		this.removed = true;
	}
	all(): El[] {
		return this.children.flatMap((c) => [c, ...c.all()]);
	}
	querySelectorAll(): El[] {
		return this.all();
	}
}

function run(root: El, files: Record<string, string>, published: string[]): string[] {
	const warnings: string[] = [];
	removeUnpublishedEmbeds(root, "s/kurs.md", (t, from) => files[`${from}>${t}`] ?? files[t] ?? null, (p) => published.includes(p), (m) => warnings.push(m));
	return warnings;
}

test("private note inside an embedded note is removed and reported once", () => {
	const deep = new El("geheim2");
	const diary = new El("Tagebuch", [deep]);
	const exercise = new El("Übung", [diary]);
	const warnings = run(new El("", [exercise]), { "Übung": "s/uebung.md", Tagebuch: "Privat/Tagebuch.md", geheim2: "s/uebung.md" }, ["s/uebung.md"]);
	assert.equal(exercise.removed, false);
	assert.equal(diary.removed, true);
	assert.equal(warnings.length, 1);
	assert.match(warnings[0], /s\/kurs\.md.*s\/uebung\.md.*Tagebuch/);
	assert.doesNotMatch(warnings[0], /Privat\//);
});

test("published notes stay at every depth; targets resolve from the note that contains them", () => {
	const inner = new El("b#Teil");
	const outer = new El("a", [inner]);
	const files = { a: "s/a.md", "s/a.md>b": "s/b.md", b: "Privat/b.md" };
	assert.deepEqual(run(new El("", [outer]), files, ["s/a.md", "s/b.md"]), []);
	assert.equal(inner.removed, false);
});

test("same-named private note, missing notes and canvas/base files are removed, media is left alone", () => {
	const els = ["a", "fehlt", "tafel.canvas", "bild.png", "#Abschnitt"].map((s) => new El(s));
	run(new El("", els), { a: "Privat/a.md", "tafel.canvas": "tafel.canvas", "bild.png": "bild.png" }, ["s/a.md", "s/kurs.md"]);
	assert.deepEqual(els.map((e) => e.removed), [true, true, true, false, false]);
});
