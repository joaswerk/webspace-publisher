# Webspace Publisher (Obsidian-Plugin)

Statischer HTML-Export ausdrücklich ausgewählter Vault-Inhalte nach dem Projektplan v5
(`Projektplan_Obsidian_AllInkl_Publisher_v5.md`).

## Stand: Phase 1 — Lokaler Export ohne Netzwerk

Implementiert und getestet:

- `_site.md`-Konfiguration mit Schema/Defaults, Legal-URL-Vorrang (Projekt → Plugin-Standard `https://joaswerk.de`)
- Site-/Serien-Erkennung unter `_WebPublish/sites/<site-id>/` (Serie = Unterordner mit `index.md`); fehlendes `_site.md` ist ein klarer Fehler
- Deterministischer Slug (`NFC`, Kleinschreibung, `ä/ö/ü → ae/oe/ue`, `ß → ss`); Kollisionen brechen den Export ab (keine Suffixe)
- Draft-Filter (`draft: true`), Sortierung nach `order`/Dateiname
- Wikilinks: Aliase, Heading-Anker mit gemeinsamer Slug-Funktion, unaufgelöste/mehrdeutige Ziele als einfacher Text mit Berichtswarnung
- Transklusionen nur innerhalb des Publikationsumfangs; außerhalb wird nichts ausgegeben (Warnung im Bericht)
- Assets mit Inhalts-Hash-Namen (`name.<hash8>.ext`), EXIF/GPS-Entfernung für JPEG
- PDF: mobiler Öffnen-Link (`target="_blank" rel="noopener"`) als Standard, `<iframe>` nur bei `pdf_embed: true`
- `SERIES_LIST` als Inhaltsmarker in `index.md` (kein ungefragtes Einfügen)
- Vorlage mit Platzhaltervertrag (`{{TITLE}}` … `{{CONTENT}}`), Escaping außerhalb des Contents, Sanitization (Skripte, Event-Handler, `javascript:`-URLs, iframes)
- Template-Auflösung: `template_dir` → `template/` im Site-Ordner → `_WebPublish/_templates/default/`
- `style.css` am Site-Root, relative Pfade aus der Seitentiefe, `sitemap.xml` für indexierbare Sites
- Exportpfad: Vault-Standard `_WebPublish/_build/<site-id>/` oder benutzerdefinierter lokaler Ordner `<Ordner>/<site-id>/` (nicht erreichbar/beschreibbar = Abbruch, kein Vault-Fallback); Quellen werden immer aus dem Vault gelesen, geschrieben wird nur ins Ziel
- Slug-Prüfung pro Serie (gleiche Artikelnamen in verschiedenen Serien sind erlaubt); Teilexport einer Serie baut Menü und Sitemap trotzdem aus allen Serien
- Markdown-Bilder `![](pfad.png)` und `![[bild.png|300]]` werden auf exportierte Assets umgeschrieben; Wikilinks in Code bleiben unverändert; `app://`-/`file://`-URLs werden entfernt und gemeldet
- Renderer lädt/entlädt seine Komponente und wartet auf Embeds (Timeout 5 s mit Warnung); Tabellen scrollbar, Obsidian-UI-Reste (Kopieren-Button, Fold-Icons) entfernt; `robots: noindex` erzeugt keine Sitemap
- Exportbericht als Modal (Warnungen, Entwürfe, geschriebene Dateien)

Noch nicht implementiert (Phase 2–4): Share-Links, HTML-Snippets, SFTP/FTPS-Upload, Manifest-Sync, Serververwaltung.

## Entwicklung

```bash
npm install
npm run test     # Typecheck + Tests (node:test, 61 Tests)
npm run build    # installierbares Bundle in dist/ (main.js, manifest.json, styles.css)
npm run dev      # esbuild watch
```

Installation in Obsidian: `dist/main.js`, `dist/manifest.json`, `dist/styles.css` nach
`<Vault>/.obsidian/plugins/webspace-publisher/` kopieren. `manifest.json` setzt `isDesktopOnly: true`.

## Struktur

Siehe `src/` – Modulaufbau folgt Abschnitt 11 des Projektplans (config, discovery, render, assets, templates, export, security). Deploy-Module (`deploy/`, `share/`, `events/`) folgen in Phase 2–4.
