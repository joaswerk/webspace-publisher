/**
 * Single source for the property documentation: the block in every `_site.md`
 * and the central `_WebPublish/Anleitung.md` are generated from here.
 */
export type PropScope = "site" | "folder" | "note";

export interface PropDoc {
	name: string;
	scope: PropScope[];
	purpose: string;
	defaultValue: string;
	example: string;
}

export const PROPERTY_DOCS: PropDoc[] = [
	// --- site (_site.md) ---
	{ name: "site_name", scope: ["site"], purpose: "Anzeigename der Site (Pflicht)", defaultValue: "–", example: "Mein Projekt" },
	{ name: "site_id", scope: ["site"], purpose: "Kurzname, wird im Ausgabepfad verwendet (Pflicht)", defaultValue: "–", example: "meinprojekt" },
	{ name: "public_base_url", scope: ["site"], purpose: "Öffentliche Adresse der Site, mit / am Ende (Pflicht)", defaultValue: "–", example: "https://example.com/kurs/" },
	{ name: "remote_path", scope: ["site"], purpose: "Zielordner auf dem Server für den Upload (Pflicht)", defaultValue: "–", example: "/www/htdocs/w0123/kurs/" },
	{ name: "remote_host", scope: ["site"], purpose: "Server, falls abweichend von den Plugin-Einstellungen", defaultValue: "leer", example: "ssh.example.com" },
	{ name: "language", scope: ["site"], purpose: "Sprache der Seiten (HTML lang)", defaultValue: "de", example: "de" },
	{ name: "main_site", scope: ["site"], purpose: "Adresse der Hauptwebsite: Menü, Footer und Stylesheets werden bei jedem Export von dort übernommen", defaultValue: "leer (aus)", example: "https://example.com/" },
	{ name: "css_mode", scope: ["site"], purpose: "link = Stylesheets der Hauptseite verlinken; copy = CSS und Schriften in den Export kopieren (Stylesheets mit fremden Hosts werden nie übernommen)", defaultValue: "link", example: "copy" },
	{ name: "content_width", scope: ["site"], purpose: "Breite des Textbereichs (Standard: feste Lesebreite)", defaultValue: "720px", example: "1000px" },
	{ name: "nav_layout", scope: ["site", "folder"], purpose: "Ordnernavigation: bar = Leiste unter dem Hauptmenü, sidebar = Seitenleiste, none = keine. Im Index eines Ordners gilt es für diesen Ordner und alles darunter", defaultValue: "bar", example: "sidebar" },
	{ name: "show_series_index", scope: ["site"], purpose: "Ordnernavigation anzeigen", defaultValue: "true", example: "true" },
	{ name: "series_index_label", scope: ["site"], purpose: "Beschriftung des Links zur Ordnerübersicht unter den Artikeln", defaultValue: "Serienübersicht", example: "Übersicht" },
	{ name: "domain_home_url", scope: ["site"], purpose: "Zusätzlicher Menülink zur Hauptdomain", defaultValue: "leer", example: "https://example.com/" },
	{ name: "domain_home_label", scope: ["site"], purpose: "Beschriftung dieses Links", defaultValue: "Startseite", example: "Zur Hauptseite" },
	{ name: "resource_url", scope: ["site"], purpose: "Zusätzlicher Menülink zu einer Ressourcenseite", defaultValue: "leer", example: "https://example.com/material/" },
	{ name: "resource_label", scope: ["site"], purpose: "Beschriftung dieses Links", defaultValue: "Ressourcen", example: "Material" },
	{ name: "impressum_url", scope: ["site"], purpose: "Impressum-Link im Standard-Footer (ersetzt, wenn main_site einen Footer liefert)", defaultValue: "Plugin-Einstellung", example: "https://example.com/impressum" },
	{ name: "datenschutz_url", scope: ["site"], purpose: "Datenschutz-Link im Standard-Footer", defaultValue: "Plugin-Einstellung", example: "https://example.com/datenschutz" },
	{ name: "robots", scope: ["site"], purpose: "Robots-Meta-Angabe", defaultValue: "index, follow", example: "noindex, nofollow" },
	{ name: "indexed", scope: ["site"], purpose: "false = keine sitemap.xml", defaultValue: "true", example: "true" },
	{ name: "template_dir", scope: ["site"], purpose: "Eigenes Template (Ordner mit template.html und style.css)", defaultValue: "leer (template/ der Site oder Standard)", example: "_WebPublish/_templates/mein" },
	{ name: "favicon", scope: ["site"], purpose: "Favicon-Datei (Pfad relativ zum Site-Ordner)", defaultValue: "leer", example: "favicon.png" },
	{ name: "include_meta_line", scope: ["site"], purpose: "Zeile mit „Stand“ (und Lesezeit) über dem Artikel", defaultValue: "true", example: "true" },
	{ name: "export_external_assets", scope: ["site"], purpose: "Externe Bilder/Dateien (https://…) herunterladen und mit exportieren (nur mit Rechten daran)", defaultValue: "false", example: "false" },
	// --- site, folder and note ---
	{ name: "pdf_embed", scope: ["site", "note"], purpose: "PDFs im Text einbetten statt nur zu verlinken", defaultValue: "false", example: "true" },
	{ name: "banner", scope: ["site", "folder", "note"], purpose: "Banner-Bild direkt unter dem Menü (Pfad im Vault). Seite überschreibt Site", defaultValue: "leer", example: "bilder/banner.jpg" },
	{ name: "banner_width", scope: ["site", "folder", "note"], purpose: "full = ganze Browserbreite, content = Inhaltsbreite", defaultValue: "full", example: "content" },
	{ name: "background_color", scope: ["site", "folder", "note"], purpose: "Seitenhintergrund (CSS-Farbe)", defaultValue: "leer", example: "#f7f3ec" },
	{ name: "background_image", scope: ["site", "folder", "note"], purpose: "Hintergrundbild (Pfad im Vault)", defaultValue: "leer", example: "bilder/hintergrund.jpg" },
	{ name: "reading_time", scope: ["site", "folder", "note"], purpose: "true = „ca. x Min. Lesezeit“ anzeigen", defaultValue: "false", example: "true" },
	// --- folder index.md ---
	{ name: "overview", scope: ["folder"], purpose: "false = keine Übersichtsseite; der Ordner erscheint im Menü nur als Überschrift", defaultValue: "true", example: "false" },
	// --- folder and note ---
	{ name: "title", scope: ["folder", "note"], purpose: "Titel der Seite bzw. Menüname des Ordners", defaultValue: "Dateiname bzw. Ordnername", example: "Teil 1: Der Einstieg" },
	{ name: "order", scope: ["folder", "note"], purpose: "Reihenfolge (kleine Zahl zuerst); ohne Angabe alphabetisch", defaultValue: "leer", example: "2" },
	// --- note ---
	{ name: "description", scope: ["note", "folder"], purpose: "Kurzbeschreibung für Suchmaschinen", defaultValue: "Anfang des Textes", example: "Worum es geht" },
	{ name: "draft", scope: ["note"], purpose: "true = wird nicht exportiert; andere Werte als true/false zählen als Entwurf und werden gemeldet", defaultValue: "false", example: "true" },
	{ name: "slug", scope: ["note"], purpose: "Dateiname der exportierten Seite (ohne .html)", defaultValue: "aus dem Dateinamen", example: "einstieg" },
	{ name: "updated", scope: ["note"], purpose: "Datum für die Zeile „Stand“", defaultValue: "leer", example: "2026-12-19" },
	{ name: "snippet_only", scope: ["note"], purpose: "true = nur als Snippet nutzbar, nicht als Seite exportiert", defaultValue: "false", example: "true" },
	{ name: "legal_footer", scope: ["note"], purpose: "false = Footer mit Impressum/Datenschutz bei dieser Seite weglassen (Share/Snippet)", defaultValue: "true", example: "false" },
	{ name: "expires_at", scope: ["note"], purpose: "Ablaufdatum eines Shares (der Link wird danach zum Aufräumen vorgeschlagen)", defaultValue: "leer", example: "2027-01-31" },
];

function table(rows: PropDoc[]): string {
	const esc = (s: string) => s.replace(/\|/g, "\\|");
	return (
		"| Property | Zweck | Standard | Beispiel |\n|---|---|---|---|\n" +
		rows
			.map((r) => `| \`${r.name}\` | ${esc(r.purpose)} | ${esc(r.defaultValue)} | \`${esc(r.example)}\` |`)
			.join("\n")
	);
}

const forScope = (scope: PropScope) => PROPERTY_DOCS.filter((p) => p.scope.includes(scope));

export const SITE_BLOCK_START = "<!-- wsp:properties:start -->";
export const SITE_BLOCK_END = "<!-- wsp:properties:end -->";

/** Block for the body of `_site.md`; only the part between the markers is ever rewritten. */
export function sitePropertyBlock(): string {
	return (
		`${SITE_BLOCK_START}\n` +
		`## Properties dieser Site\n\n` +
		`Dieser Block wird vom Plugin verwaltet („Anleitung und Property-Beschreibungen aktualisieren“). Schreibe eigene Notizen außerhalb der Markierungen. Die Werte stehen oben im Frontmatter. Ausführliche Anleitung: [[Anleitung]]\n\n` +
		`${table(forScope("site"))}\n` +
		`${SITE_BLOCK_END}`
	);
}

/** `_site.md` content with the property block inserted or refreshed; everything outside the markers is kept. */
export function applyPropertyBlock(raw: string): string {
	const start = raw.indexOf(SITE_BLOCK_START);
	const end = raw.indexOf(SITE_BLOCK_END);
	const block = sitePropertyBlock();
	if (start !== -1 && end !== -1 && end > start) {
		return raw.slice(0, start) + block + raw.slice(end + SITE_BLOCK_END.length);
	}
	return `${raw.replace(/\s+$/, "")}\n\n${block}\n`;
}

/** Complete text of `_WebPublish/Anleitung.md` (owned by the plugin, replaced after confirmation). */
export function anleitungText(version: string): string {
	return `# Anleitung Webspace Publisher

Diese Datei wird vom Plugin erzeugt (Version ${version}) und über „Anleitung und Property-Beschreibungen aktualisieren“ erneuert. Sie liegt außerhalb von \`sites/\` und wird nie exportiert.

## Die wichtigsten Abläufe

1. **Ordner hineinziehen:** Jeder Ordner mit Notizen unter \`_WebPublish/sites/<site>/\` gehört zur Site, beliebig tief verschachtelt. Der Ordnerbaum ist die Navigation (Unterordner = Untermenü).
2. **Indexseite:** Fehlt in einem Ordner die \`index.md\`, legt das Plugin eine an (beim Hineinziehen und vor jedem Export; neue Dateien stehen im Bericht). Von Hand: Rechtsklick auf den Ordner → „Indexseite anlegen“ oder Befehl „Fehlende Indexseiten anlegen“. Bestehende Dateien werden nie verändert. Eigener Text über der Zeile \`SERIES_LIST\` bleibt erhalten.
3. **Ausschließen:** Ordner, deren Name mit \`%\` beginnt, werden nie exportiert (auch nicht alles darunter). Ebenso Notizen mit \`draft: true\`. In der \`index.md\` gilt das nur für die Übersichtsseite: Der Ordner bleibt als Überschrift im Menü, seine übrigen Notizen werden veröffentlicht. Andere Werte als \`true\` und \`false\` (zum Beispiel \`ja\`) zählen als Entwurf und stehen im Bericht. Kommentare (\`%%…%%\`) und Dateien, die nur darin oder in Properties stehen, werden nicht veröffentlicht.
4. **Übersichtsseite abschalten:** In der \`index.md\` des Ordners \`overview: false\`. Der Ordner erscheint dann im Menü nur als Überschrift.
5. **Reihenfolge:** \`order\` im Frontmatter (Notizen und Ordner-Index); ohne Angabe alphabetisch.
6. **Exportieren:** Rechtsklick auf Notiz/Ordner oder Befehle „Aktuelle Serie/Site lokal exportieren“. Der Export entfernt aus dem Exportordner nur Dateien, die das Plugin selbst erzeugt hat und die nicht mehr aktuell sind. Im Vault löscht er nichts.
7. **Hochladen:** Befehl „Aktuelle Site hochladen (SFTP)“ mit Vorschau; ersetzte Serverdateien werden vorher gesichert. Hochgeladen wird nur, was zum letzten Export gehört. Ist eine Notiz seitdem Entwurf geworden, gelöscht oder verschoben, musst du zuerst neu exportieren. Auf dem Server wird nichts gelöscht.
8. **Hauptwebsite anbinden:** \`main_site\` in der \`_site.md\` setzen. Menü, Footer und Stylesheets kommen dann von dort.
9. **Bild neben Text:** Callout \`> [!bild-text]\` (oder \`> [!bild-text|rechts]\`): erstes Bild in einer Spalte, Text in der anderen.
10. **Verlinktes Bild:** \`![](bild.png)[Text](https://ziel)\` direkt hintereinander ergibt ein anklickbares Bild.

## Properties der Site (\`_site.md\`)

${table(forScope("site"))}

## Properties eines Ordners (\`index.md\`)

${table(forScope("folder"))}

## Properties einer Notiz

${table(forScope("note"))}
`;
}
