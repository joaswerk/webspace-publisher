# Webspace Publisher (Obsidian-Plugin)

Statischer HTML-Export ausdrücklich ausgewählter Vault-Inhalte nach dem Projektplan v5
(`Projektplan_Obsidian_AllInkl_Publisher_v5.md`).

## Stand: Phase 1 + 2 — Lokaler Export, Shares, Snippets (Version 0.8.0)

### Phase 1 (implementiert und getestet)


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

- Bild-Metadaten: EXIF/GPS wird für JPEG, PNG und WebP entfernt; Bilder, bei denen das nicht sicher geht (z. B. TIFF), werden **nicht exportiert** und gemeldet (abschaltbar in den Einstellungen)
- Blockreferenzen `[[Notiz#^id]]` werden Text mit Warnung; nicht gerenderte Plugin-Blöcke (Dataview, Tasks, Mermaid, …) werden gemeldet

### Phase 2 (implementiert, Tests grün, **noch nicht in echtem Obsidian erprobt**)

- **Share einer einzelnen Notiz** (Befehl „Aktuelle Notiz als Share exportieren (lokal)“): `shares/s/<token>/index.html` mit eigenem `style.css`, eigenen `assets/` und `.htaccess` (`Options -Indexes`, `X-Robots-Tag: noindex, nofollow` in `<IfModule mod_headers.c>`); `noindex` im HTML, keine Navigation
- Token: 20 Zeichen, kryptografisch zufällig (ohne verwechselbare Zeichen), pro Notiz stabil, nicht aus Titel oder Inhalt abgeleitet
- Pro Share ein JSON im Plugin-Datenordner (`shares/<id>.json`, kein Sammelindex), atomar geschrieben; beschädigte Dateien werden nie überschrieben und erzeugen keinen neuen Token. Gespeichert wird erst nach erfolgreichem Export
- `expires_at` (Frontmatter, optional) ist nur eine Marke: Übersicht und Startprüfung zeigen „abgelaufen“, gelöscht wird nie automatisch
- Footer Impressum/Datenschutz standardmäßig an; Vorrang Notiz (`legal_footer: false`) → Site (`_site.md`, falls die Notiz in einer Site liegt) → Plugin-Standard; Abschaltung und fehlende URLs stehen im Bericht
- Befehl „Freigaben anzeigen“ (URL, Token, Daten, Ablauf, beschädigte Einträge)
- **HTML-Snippet** (Befehl „HTML-Snippet der aktuellen Notiz kopieren“): reines Fragment ohne `<!doctype>/<html>/<head>/<body>`, alle Klassen `aip-snippet-*`, absolute Asset-URLs; fehlt die öffentliche Asset-URL, gibt es vor dem Kopieren einen Fehler. Optionaler Wrapper `_WebPublish/_templates/snippet/snippet-wrapper.html` (mit `{{CONTENT}}`, optional `{{STYLE}}`, `{{TITLE}}`)
- `snippet_only: true` in einer Notiz: kein Seitenexport, nur als Snippet nutzbar

### Namensschema der Freigaben (Desktop und Mobil)

Einstellung „Namensschema neuer Freigaben“:
- **Token** (Standard): zufälliger, nicht erratbarer Ordnername, der Link ist das Geheimnis
- **Dateiname**: lesbarer Link aus dem Notiznamen (`/s/ueber-uns/index.html`), aber **erratbar**. Der Bericht warnt dabei jedes Mal. Gleiche Namen zweier Notizen brechen ab (kein automatisches Suffix)
- Ein Wechsel gilt beim nächsten Export der Notiz und erzeugt einen neuen Link; der alte Ordner bleibt liegen (der Export löscht nie, Aufräumen folgt in Phase 4)

### Mobilversion (iOS/Android, abgespeckt)

Verfügbar: Serie/Site in den Vault exportieren (`_WebPublish/_build/`), Share, Freigaben anzeigen, HTML-Snippet kopieren, EXIF-Entfernung. Nicht verfügbar: freier Exportordner außerhalb des Vaults (Einstellung wird mobil ignoriert, es wird in den Vault exportiert) und später der Upload/die Serververwaltung. Technisch ohne Node-Module: SHA-256 in reinem JavaScript, Zufall über Web Crypto, `fs`/`path` nur lazy am Desktop. Geprüft im emulierten Mobilmodus von Obsidian 1.15.1; **auf einem echten Handy noch nicht getestet**.

Bekannte Grenzen: Die Share-ID hängt am Notizpfad (Umbenennen = neuer Token); Wikilinks auf andere Notizen werden in Shares und Snippets zu Text; ob `.htaccess` auf dem Server wirkt, lässt sich erst beim Upload (Phase 3) prüfen; ein Share-Link ist bis dahin noch nicht erreichbar; Terminlisten/Event-Index fehlen.

Noch nicht implementiert (Phase 3–4): SFTP/FTPS-Upload, Manifest-Sync, Serververwaltung/Löschen.

## Neu in 0.8.3 (nur Fehlerkorrekturen)

- **Seitenbeschreibung:** enthält nur noch sichtbaren Text. Kommentare (`%%…%%`, `<!-- … -->`) und Linkziele samt Ordnerpfaden kommen nicht mehr hinein. Ein nicht richtig geschlossener Kommentar wird gemeldet.
- **Dateien:** Exportiert wird nur, was auf der Seite sichtbar ist, nicht mehr, was nur in Kommentaren, Properties oder Codebeispielen steht.
- **Entwürfe:** `draft: true` gilt auch in der `index.md` (die Übersichtsseite entfällt, der Ordner bleibt als Überschrift, seine übrigen Notizen erscheinen weiter). Andere Werte als `true` und `false` zählen als Entwurf und stehen im Bericht.
- **Exportordner:** Der Export entfernt eigene, nicht mehr aktuelle Dateien. Welche das sind, steht in `.webspace-publisher/` neben den Exportordnern (wird nie hochgeladen). Fremde Dateien bleiben liegen und werden nicht hochgeladen. Nach dem Update ist einmal „Site exportieren“ nötig, bei Freigaben „Als Share exportieren“.
- **Einbettungen:** Private Notizen und Entwürfe bleiben auch dann draußen, wenn sie in einer eingebetteten Notiz stecken (`Kurs` bettet `Übung` ein, `Übung` bettet `Tagebuch` ein). Der Bericht nennt sie. Notizen und Canvas-Dateien werden nie als Originaldatei exportiert, auch nicht über `![](Notiz.md)`. Properties eingebetteter Notizen stehen nicht mehr im Quelltext.
- **Upload:** stoppt, wenn eine Notiz seit dem Export Entwurf geworden, gelöscht oder verschoben ist. Auf dem Server wird weiterhin nichts gelöscht.
- **Upload-Liste auf dem Server** (`.publish-manifest.json`): enthält keinen Servernamen, keine Kontokennung und keinen Serverpfad mehr. Die alte Fassung wird beim nächsten Upload der Site bzw. der Freigabe ersetzt, auch wenn sonst nichts zu übertragen ist. Dateinamen, Prüfsummen, Größen und Uploadzeiten bleiben lesbar. Das Plugin sollte auf allen Rechnern aktualisiert werden: 0.8.2 schreibt die alten Angaben sonst wieder hinein.
- **Standortdaten:** AVIF wird wie TIFF nicht exportiert (außer der unveränderte Export ist in den Einstellungen erlaubt), bei Videos warnt der Bericht.
- **Sicherheitsfilter:** prüft nur noch innerhalb von HTML-Befehlen; Text wie „Kurs online = kostenlos“ bleibt vollständig.
- **Tabellen:** Links und Bilder mit `\|` funktionieren.

## Neu in 0.8.0 (Ordnerbaum, Indexseiten, Anleitung)

- **Ordnerbaum statt `index.md`-Pflicht:** Jeder Ordner mit Notizen unter `_WebPublish/sites/<site>/` gehört zur Site, beliebig tief verschachtelt. Ausgabepfade folgen dem Baum (`reihe-a/unter/seite.html`). Ordner mit `%` am Anfang und der Ordner `template/` werden nie exportiert; ebenso Notizen mit `draft: true`.
- **Navigation aus dem Ordnerbaum:** Ordner = Menüpunkt, Unterordner = Untermenü (Leiste unter dem Hauptmenü, mobil einklappbar, ohne JavaScript bleibt sie offen). Mit `nav_layout: "sidebar"` als Seitenleiste, mit `"none"` ohne. `nav_layout` steht in `_site.md` (Standard `bar`) und kann in der `index.md` eines Ordners überschrieben werden (gilt für den Ordner und alles darunter). Das Hauptmenü kommt weiter von `main_site`.
- **Übersichtsseiten:** Jeder Ordner bekommt eine (Liste der Artikel und Unterordner über `SERIES_LIST`). `overview: false` in der `index.md` schaltet sie ab; der Ordner erscheint dann im Menü nur als Überschrift.
- **Indexseiten automatisch anlegen:** beim Hineinziehen eines Ordners und vor jedem Export (Einstellung „Indexseiten automatisch anlegen“), per Rechtsklick „Indexseite anlegen“ und per Befehl „Fehlende Indexseiten anlegen“ (mit Liste zur Bestätigung). Es werden nur neue Dateien angelegt, nie bestehende geändert; angelegte Dateien stehen im Exportbericht. Ordner ohne Notizen bekommen keine.
- **Anleitung:** `_WebPublish/Anleitung.md` (Abläufe und alle Properties) und ein Property-Block in jeder `_site.md` zwischen `wsp:properties`-Markierungen. Befehl „Anleitung und Property-Beschreibungen aktualisieren“ zeigt vorher die Liste und schreibt nur nach Bestätigung; in `_site.md` ändert sich nur der Block.
- **Umbenannt (ohne Alias, 0.7.0 war nur kurz verfügbar):** `hauptseite`→`main_site`, `css_modus`→`css_mode` (`kopie`→`copy`), `inhalt_breite`→`content_width`, `banner_breite`→`banner_width` (`voll`/`inhalt`→`full`/`content`), `hintergrund_farbe`→`background_color`, `hintergrund_bild`→`background_image`, `lesezeit`→`reading_time`. Alte Namen werden ignoriert, bitte in den `_site.md` und Notizen ersetzen.

## Neu in 0.7.0 (Anschluss an die Hauptwebsite)

Alles steht in `_site.md` (Site) bzw. im Frontmatter einer Notiz (Seite überschreibt Site):

| Schlüssel | Wirkung |
|---|---|
| `main_site: "https://…"` | Hauptmenü (mit Untermenüs, mobil klappbar), Footer und Stylesheets der Hauptseite werden bei **jedem Export** gelesen und übernommen. Gleiche IDs/Klassen (`#tpl-header`, `#wbk-main-nav`, `#wbk-content .wbk-inner-content`, `#wbk-footer`): die Breite und das Aussehen kommen aus dem CSS der Hauptseite, nichts ist fest eingetragen. Aktive Seite bzw. aktiver Bereich (Pfad-Präfix) wird markiert. Nicht erreichbar → letzter gespeicherter Stand, sonst Export ohne Menü (jeweils mit Warnung im Bericht). |
| `css_mode: "link"` (Standard) / `"copy"` | link: Stylesheets der Hauptseite werden verlinkt (URLs samt `?v=` jedes Mal neu gelesen). kopie: CSS und Schriftdateien liegen im Export unter `site-css/` (Export braucht die Hauptseite nicht mehr). Stylesheets, die auf **fremde Hosts** verweisen (z. B. Google Fonts), werden nie übernommen. |
| `content_width: "1000px"` | Optional: überschreibt die Breite der Hauptseite (`px`, `rem`, `em`, `%`, `vw`, `ch`). |
| `banner: "pfad/bild.jpg"`, `banner_width: "full"` / `"content"` | Banner direkt unter dem Menü (volle Browserbreite oder Inhaltsbreite). Bild liegt im Vault und wird wie andere Bilder exportiert. |
| `background_color`, `background_image` | Seitenhintergrund (Farbe und/oder Vault-Bild). |
| `reading_time: true` | Zeigt „ca. x Min. Lesezeit“. **Standard ist jetzt aus** (vorher immer an). |

Im Text:

- **Bild neben Text**: Callout `> [!bild-text]` (Bild links) bzw. `> [!bild-text|rechts]`. Das erste Bild steht in einer Spalte, der übrige Text in der anderen; mobil untereinander.
- **Verlinktes Bild**: `![Alt](bild.png)[Linktext](https://ziel)` direkt hintereinander (ohne Leerzeichen/Zeilenumbruch) wird ein einziges verlinktes Bild; der Linktext wird zum Titel.

Hinweise: Das Menü-JavaScript ist klein und steckt in jeder Seite; ohne JavaScript bleibt das Menü eine normale Linkliste. Die Serien-Navigation des Plugins steht unterhalb des Hauptmenüs im Inhaltsbereich. Das Aussehen des Hauptseiten-Menüs auf dem Handy hängt vom CSS der Hauptseite ab und muss mit der echten Seite geprüft werden.

## Neu in 0.6.0 (Phase 3 vervollständigt)

- **Host-Key-Pinning:** Beim ersten Kontakt zeigt das Plugin den Fingerprint des Servers; erst nach deiner ausdrücklichen Bestätigung wird er gespeichert. Danach wird bei jeder Verbindung streng gegen genau diesen Schlüssel geprüft. Weicht er ab, bricht der Upload ab; es gibt kein automatisches Neu-Vertrauen.
- **Zielmarker und erlaubte Zielwurzeln:** Einstellungen → Upload (SFTP) → „Erlaubte Zielwurzeln“ (eine pro Zeile). Befehl „Server-Zielwurzel einrichten (Marker anlegen)“ legt `.allinkl-publisher` dort an. Ohne Marker und ohne passende Wurzel wird nichts hochgeladen.
- **Sicherung vor dem Überschreiben:** Die ersetzten Serverdateien (und das Remote-Manifest) werden lokal gesichert unter `~/.webspace-publisher/backups/<Ziel>/<Zeitstempel>/` (außerhalb des Vaults, Standard 10 Stände je Ziel). Schlägt die Sicherung fehl, wird nichts überschrieben.
- **Wiederherstellen:** Befehle „Letzten Stand der aktuellen Site wiederherstellen (SFTP)“ und „… des Shares der aktuellen Notiz …“: Sicherung wählen, Vorschau, bestätigen.
- **Atomarer Upload:** Jede Datei geht erst auf einen temporären Namen und wird dann umbenannt; bei Abbruch bleibt die alte Datei heil, temporäre Reste werden entfernt.
- **Remote-Manifest** `.publish-manifest.json` im Zielordner (zuletzt, atomar). Es gilt als Wahrheit darüber, was auf dem Server liegt; fehlt es, gilt alles als neu.
- **Publish-Log** (nur anhängen, ohne Geheimnisse): `~/.webspace-publisher/publish.log` mit Export-ID, Plugin-Version, Ergebnis und Dateilisten.

## Neu in 0.5.0 (Phase 3: Upload)

- **Upload per SFTP** (nur Desktop): Befehle „Aktuelle Site hochladen (SFTP)“ und „Share der aktuellen Notiz hochladen (SFTP)“ (nur der Ordner dieser einen Notiz), auch im Rechtsklickmenü; nach „Als Share exportieren“ gibt es dort „Jetzt hochladen“. Genutzt wird das SFTP-Programm des Rechners (OpenSSH), Anmeldung nur mit SSH-Schlüssel (kein Passwort, kein Passwort im Vault).
- **Einstellungen:** Plugin-Einstellungen → „Upload (SFTP)“: Server, Benutzer, Port, Schlüsseldatei (Auswählen-Button öffnet den Finder). Zielordner pro Site: `remote_path` in der `_site.md` (optional `remote_host`). Freigaben: Remote-Pfad unter „Freigaben (Share)“; dort entsteht `s/<Token>/`.
- **Vorschau und Bestätigung:** Vor jedem Upload zeigt ein Fenster neu / geändert / unverändert. Erst nach Klick wird übertragen.
- **Manifest:** `_WebPublish/_upload/<ziel>.json` merkt sich Hashwerte; nur Neues und Geändertes wird übertragen. Es wird auf dem Server **nie** etwas gelöscht (Phase 4). Bei Fehler wird das Manifest nicht fortgeschrieben.
- **Bericht** je Upload in `_WebPublish/_reports/`.
- **Ordner-Auswahl:** Button „Auswählen…“ beim eigenen Exportordner.
- **Menüs:** Rechtsklick zeigt einen ausklappbaren Eintrag „Webspace Publisher“ (mobil flach). Auf Ordnern (Site, Serie, `_WebPublish/sites`) und Notizen kontextabhängig; bei `draft: true` ohne Share/Snippet.
- Ein Share-Upload überträgt nur den Ordner `shares/s/<Token>/` der einen Notiz.
- **Noch nicht umgesetzt:** FTPS als Ausweichweg (nur nötig, falls SFTP nicht verfügbar ist), Serveransicht und Löschen (Phase 4).

## Neu in 0.4.0

- **Bilder:** `![](<Ordner/Mein Bild.png>)` und `![x](bild.png "Titel")` werden jetzt exportiert.
- **Audio, Video, Dateien:** Einbettung (`![[ton.mp3]]`), Wikilink (`[[ton.mp3]]`) und Markdown-Link (`[Text](ton.mp3)`) exportieren die Datei als Asset (`<audio>`/`<video>`/Download-Link). Erlaubte Endungen: Audio mp3 m4a wav ogg oga opus flac aac; Video mp4 webm mov m4v ogv; pdf, txt, csv, zip, docx, xlsx, pptx, odt, ods, odp, rtf.
- **Externe Bilder/Dateien (optional je Site):** `export_external_assets: true` in `_site.md` lädt https-Bilder und Links auf Dateien herunter und exportiert sie mit. Normale Seitenlinks bleiben. Grenzen: 25 MB je Datei, 150 MB gesamt, 100 Dateien; private Adressen und HTML-Antworten werden abgelehnt; bei Fehlern bleibt die Original-URL stehen (Warnung im Bericht). Nur für Material mit passenden Rechten.
- **Standard-Exportordner (Desktop):** `~/Downloads/WebPublish` (wird angelegt). Bestehende Einstellung „Vault“ wird einmalig auf Downloads umgestellt; Einstellung bleibt änderbar. Mobil immer im Vault.
- **Berichte als Datei:** `_WebPublish/_reports/<Zeitstempel>_….md` im Vault (abschaltbar), zusätzlich zum Fenster.
- **Bessere Erreichbarkeit:** Ribbon-Symbol mit Menü, Statusleiste „Publisher“ (Desktop), Rechtsklick-Einträge bei Notizen.

## Entwicklung

```bash
npm install
npm run test     # Typecheck + Tests (node:test, 219 Tests)
npm run lint     # ESLint
npm run check    # Lint + Tests + Produktions-Build
npm run build    # installierbares Bundle in dist/ (main.js, manifest.json, styles.css)
npm run dev      # esbuild watch
```

Installation in Obsidian: `dist/main.js`, `dist/manifest.json`, `dist/styles.css` nach
`<Vault>/.obsidian/plugins/webspace-publisher/` kopieren. Das Plugin läuft auch mobil (`isDesktopOnly: false`), dort mit Einschränkungen (siehe unten).

## Struktur

Siehe `src/` – Modulaufbau folgt Abschnitt 11 des Projektplans (config, discovery, render, assets, templates, export, security). `share/` und `export/snippetBuilder.ts` gehören zu Phase 2; Deploy-Module (`deploy/`, `events/`) folgen in Phase 3–4.
