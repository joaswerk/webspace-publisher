import { test } from "node:test";
import assert from "node:assert/strict";
import { buildShare, SHARE_HTACCESS, ShareBuildInput } from "../src/share/shareBuilder";
import { ShareRecord, shareUrlFor } from "../src/share/shareManager";
import { PageRenderer } from "../src/export/siteBuilder";
import { ValidationError } from "../src/errors";
import { MemIO, MemTarget, minimalPng, yaml } from "./fixtures";

const TOKEN = "abcdefghjkmnpqrstuvw";
const BASE_URL = "https://share.example.com";
const NOTE = "Notizen/Idee.md";
const FOLDER = `shares/s/${TOKEN}`;

const record = (): ShareRecord => ({
	formatVersion: 1,
	id: "0123456789abcdef",
	notePath: NOTE,
	token: TOKEN,
	url: shareUrlFor(BASE_URL, TOKEN),
	createdAt: "2026-01-01T00:00:00.000Z",
	updatedAt: "2026-01-01T00:00:00.000Z",
	targetProfile: "",
});

const renderer: PageRenderer = {
	render: async (md) => `<div>${md.replace(/!\[([^\]]*)\]\(([^)]*)\)/g, '<img alt="$1" src="$2">')}</div>`,
};

function vault(noteBody: string, extraFront = ""): MemIO {
	const io = new MemIO();
	io.files.set(NOTE, `---\ntitle: "Meine Idee"\n${extraFront}---\n\n${noteBody}\n`);
	io.files.set(
		"_WebPublish/_templates/default/template.html",
		'<html><head><title>{{TITLE}}</title><meta name="robots" content="{{ROBOTS}}">{{STYLESHEET_HREF}}</head><body>{{MENU}}{{CONTENT}}{{PREV_NEXT}}{{FOOTER}}</body></html>',
	);
	io.files.set("_WebPublish/_templates/default/style.css", "body { margin: 0; }");
	io.files.set("bilder/foto.png", minimalPng());
	return io;
}

function input(io: MemIO, over: Partial<ShareBuildInput> = {}): ShareBuildInput {
	return {
		notePath: NOTE,
		noteRaw: io.files.get(NOTE) as string,
		record: record(),
		allFiles: [...io.files.keys()],
		language: "de",
		legalFooterEnabled: true,
		impressumUrl: "https://joaswerk.de/impressum",
		datenschutzUrl: "https://joaswerk.de/datenschutz",
		...over,
	};
}

const opts = { parseYaml: yaml };

test("share: autarke Ausgabe unter s/<token>/ mit eigenem style.css und .htaccess", async () => {
	const io = vault("Hallo Welt");
	const out = new MemTarget();
	const report = await buildShare(input(io), io, out, renderer, opts);
	assert.equal(report.folder, FOLDER);
	assert.ok(out.files.has(`${FOLDER}/index.html`));
	assert.equal(out.text(`${FOLDER}/style.css`), "body { margin: 0; }");
	assert.equal(out.text(`${FOLDER}/.htaccess`), SHARE_HTACCESS);
	assert.match(SHARE_HTACCESS, /Options -Indexes/);
	assert.match(SHARE_HTACCESS, /Header set X-Robots-Tag "noindex, nofollow"/);
	// nothing is written outside the share folder except the local record, which is never uploaded
	for (const key of out.files.keys()) {
		assert.ok(key.startsWith(`${FOLDER}/`) || key.startsWith(".webspace-publisher/"), `Datei außerhalb des Share-Ordners: ${key}`);
	}
});

test("share: noindex, keine Navigation, relative Stylesheet-URL", async () => {
	const io = vault("Hallo");
	const out = new MemTarget();
	await buildShare(input(io), io, out, renderer, opts);
	const html = out.text(`${FOLDER}/index.html`);
	assert.match(html, /content="noindex, nofollow"/);
	assert.match(html, /href="style\.css"/);
	assert.doesNotMatch(html, /<nav/i);
});

test("share: Bild-URL passt zum tatsächlichen Speicherort (assets/<name> neben index.html)", async () => {
	const io = vault("Bild: ![[foto.png]]");
	const out = new MemTarget();
	const report = await buildShare(input(io), io, out, renderer, opts);
	assert.equal(report.assets.length, 1);
	const name = report.assets[0].target;
	assert.match(name, /^foto\.[0-9a-f]{8}\.png$/);
	const html = out.text(`${FOLDER}/index.html`);
	// Referenz im HTML ist relativ zu index.html ...
	assert.ok(html.includes(`src="assets/${name}"`), html);
	assert.doesNotMatch(html, /\.\.\//);
	// ... und die Datei liegt genau dort
	assert.ok(out.files.get(`${FOLDER}/assets/${name}`) instanceof Uint8Array);
});

test("share: nur genutzte Assets, kein gemeinsamer Asset-Ordner", async () => {
	const io = vault("kein Bild");
	io.files.set("bilder/ungenutzt.png", minimalPng());
	const out = new MemTarget();
	const report = await buildShare(input(io), io, out, renderer, opts);
	assert.equal(report.assets.length, 0);
	assert.ok(![...out.files.keys()].some((k) => k.includes("/assets/")));
});

test("share: Footer standardmäßig an, Links aus den Eingaben", async () => {
	const io = vault("x");
	const out = new MemTarget();
	const report = await buildShare(input(io), io, out, renderer, opts);
	assert.equal(report.footerEnabled, true);
	const html = out.text(`${FOLDER}/index.html`);
	assert.match(html, /https:\/\/joaswerk\.de\/impressum/);
	assert.match(html, /https:\/\/joaswerk\.de\/datenschutz/);
});

test("share: globale Abschaltung des Footers wird im Bericht sichtbar", async () => {
	const io = vault("x");
	const out = new MemTarget();
	const report = await buildShare(input(io, { legalFooterEnabled: false }), io, out, renderer, opts);
	assert.equal(report.footerEnabled, false);
	assert.ok(report.notices.some((n) => /ABGESCHALTET/.test(n) && /globale/.test(n)));
	assert.doesNotMatch(out.text(`${FOLDER}/index.html`), /impressum/i);
});

test("share: legal_footer: false in der Notiz schaltet ab und nennt den Grund", async () => {
	const io = vault("x", "legal_footer: false\n");
	const out = new MemTarget();
	const report = await buildShare(input(io), io, out, renderer, opts);
	assert.equal(report.footerEnabled, false);
	assert.ok(report.notices.some((n) => /legal_footer: false/.test(n)));
});

test("share: fehlende Impressum-/Datenschutz-URL erzeugt Warnungen", async () => {
	const io = vault("x");
	const out = new MemTarget();
	const report = await buildShare(
		input(io, { impressumUrl: "", datenschutzUrl: " " }),
		io,
		out,
		renderer,
		opts,
	);
	assert.ok(report.warnings.some((w) => /Impressum-URL fehlt/.test(w.message)));
	assert.ok(report.warnings.some((w) => /Datenschutz-URL fehlt/.test(w.message)));
});

test("share: Bericht enthält Hinweis zur .htaccess-Wirksamkeit", async () => {
	const io = vault("x");
	const report = await buildShare(input(io), io, new MemTarget(), renderer, opts);
	assert.ok(report.notices.some((n) => /\.htaccess/.test(n) && /Phase 3/.test(n)));
});

test("share: Entwurf und _site.md werden abgelehnt", async () => {
	const draft = vault("x", "draft: true\n");
	await assert.rejects(
		buildShare(input(draft), draft, new MemTarget(), renderer, opts),
		ValidationError,
	);
	const io = vault("x");
	await assert.rejects(
		buildShare(input(io, { notePath: "_WebPublish/sites/a/_site.md" }), io, new MemTarget(), renderer, opts),
		ValidationError,
	);
});

test("share: Links auf andere Notizen werden zu Text, nichts verweist auf andere Seiten", async () => {
	const io = vault("Siehe [[Andere Notiz]] und [[Andere Notiz|Label]].");
	io.files.set("Notizen/Andere Notiz.md", "---\ntitle: A\n---\nx");
	const out = new MemTarget();
	await buildShare(input(io), io, out, renderer, opts);
	const html = out.text(`${FOLDER}/index.html`);
	assert.doesNotMatch(html, /href="[^"]*andere/i);
	assert.match(html, /Label/);
});
