# Übergabe: Webspace Publisher (Branch `uebergabe-0.8.3`)

Stand: 28.12.2026. Auftraggeber: jj (Joachim, "Joa", Joaswerk). Alle Gespräche mit jj sind auf **Deutsch**.
Dieser Branch enthält den vollständigen Stand von `main` (Commit `0d807af`) plus Dokumentation. Es gibt **keine unfertigen, nicht committeten Code-Änderungen**: Alles, was gebaut wurde, ist in `main` enthalten.

## 1. Worum es geht

Obsidian-Plugin (nur Desktop), das ausgewählte Vault-Notizen als statisches HTML exportiert und per `sftp` auf All-Inkl-Webspace lädt. Die erzeugten Seiten übernehmen Menü, Footer und CSS der Hauptseite (`https://vedantabus.de`, Webbaukasten mit `wbk-`-Klassen). Die Texte liegen auf `https://texte.vedantabus.de/`.

- Projektplan: `docs/projekt/Projektplan_Obsidian_AllInkl_Publisher_v5.md` (Stand 15.12.2026, Grundlage; teilweise überholt, siehe Abschnitt 6).
- Laufende Entscheidungen und Server-Einrichtung: `docs/projekt/Offene_Punkte_Mobil-Upload.md`.
- Testergebnisse 0.8.2 und Wünsche (hier steht die jüngste Abstimmung mit jj): `docs/projekt/Testergebnisse_0.8.2_und_Wuensche.md`.
- Prüfplan, den jj durchgegangen ist: `docs/projekt/Pruefplan_Version_0.8.2.md`.
- Testskripte (Browsertest im Container): `docs/uebergabe/harness/`.

## 2. Wie mit jj gearbeitet wird (verbindlich)

- **Erst klären, dann bauen.** Code wird nur nach seinem ausdrücklichen Go geändert. Keine Annahmen: bei Unklarheit fragen. Er hat mehrfach beanstandet, dass zu viel ohne Abstimmung gebaut wurde.
- **Jede Frage mit Kontext:** worum es geht (ein Satz, Beispiel aus seiner Seite), warum du fragst, dein Vorschlag, **eine Frage pro Nachricht**. Keine Kürzel wie "R6" oder "C11" ohne Erklärung. Er ist leicht überfordert, wenn Listen lang werden.
- **Technische Anleitungen: nur ein Schritt auf einmal.**
- **Code immer vollständig liefern**, nicht nur Ausschnitte.
- **Qualitätsregel (26.12.):** "Fertig heißt erst fertig, wenn alle Bedingungen erfüllt sind. Wenn das Ding funktioniert. Auch die Menüs." Vor "fertig" im Browser prüfen (Desktop 1200 px und Handy 390 px), `npm run check` muss grün sein.
- Testdokumente für jj: nur Tabellen mit einer Spalte für den Haken und einer für Bemerkungen. Property-Namen in `_site.md` englisch.
- Ton: leicht ironisch ist willkommen. Seine eigene Frage zuerst einfach beantworten.
- Commits enden mit den Attributionszeilen, die die jeweilige Sitzung vorgibt.

## 3. Sicherheit und Zugangsdaten (nichts davon gehört in das Repo)

- **Eingecheckt sind keine Passwörter, Zugangsdaten oder privaten Schlüssel.** Geprüft per Textsuche über alle neuen Dateien (kein `PRIVATE KEY`, keine Passwort-/Token-Zuweisung). Der private SSH-Schlüssel und seine Passphrase hat Claude nie gesehen und nie bekommen; jj hat sie nie zu schicken (das wurde ihm ausdrücklich gesagt). Fordere sie auch nicht an.
- jj hat **FileVault ausdrücklich nicht eingeschaltet** ("ich möchte filevault nicht einschalten"). Deshalb muss der Plugin-Schlüssel eine **Passphrase** haben, der private Schlüssel darf den Laptop nie verlassen (kein Cloud-Sync, nicht im Vault), nur der `.pub`-Teil gehört in das KAS.
- Der Zugang läuft über das System-`sftp` mit Schlüssel (`~/.ssh/webspace_publisher`, `~/.ssh/config` mit `AddKeysToAgent` und `UseKeychain`), Host-Key-Pinning (`pinnedHosts` in den Plugin-Einstellungen), Marker `.allinkl-publisher`, Erlaubnisliste `sftp.allowedRoots`.
- Server: All-Inkl, Webspace `/www/htdocs/w01b614f/`, SFTP-Login auf `w01b614f.kasserver.com` Port 22 (Benutzername und Hostname sind nach jjs Aussage nicht kritisch). Plugin-Site `vedantabus.de`: `remote_path` `/www/htdocs/w01b614f/vedantabus.de/sites/`, öffentliche Adresse `https://texte.vedantabus.de/`. Shares: `/www/htdocs/w01b614f/joaswerk.de/share/` → `https://share.joaswerk.de/`.
- **Offener Vorfall 26.12.2026:** Der ganze Ordner `~/.ssh` war auf jjs Mac verschwunden. Ursache **ungeklärt**. Der Plugin-Code löscht dort nichts (nur sein Temp-Verzeichnis `wsp-…` und eigene Sicherungen unter `~/.webspace-publisher/backups/`; das ist nur durch Code-Lesen belegt, kein Beweis). Neu eingerichtet mit neuem Schlüssel. jj wurde geraten, `~/.ssh` in Time Machine aufzunehmen.
- Das Plugin löscht auf dem Server derzeit **nichts** (Regel "Upload löscht nie").

## 4. Umfang 0.8.3

**Ehrlicher Hinweis zur Bezeichnung:** jj hat für 0.8.3 keinen Umfang formal freigegeben. Er hat am 28.12. entschieden, die Änderungen zu **sammeln** und mit der nächsten größeren Version zu veröffentlichen ("wir sammeln"). `manifest.json` und `package.json` stehen weiter auf **0.8.2**. Der Branchname ist nur die Bezeichnung für die nächste Version. Die folgende Liste ist das, was in der Abstimmung am 28.12. festgelegt wurde. **Ein Go zum Bauen gibt es nur für Nr. 1.**

### 4.1 Fertig (mit Go, in `main`)

1. **Mobile Seitenränder:** Das Plugin setzt keinen eigenen seitlichen Rand mehr am Artikel (`src/site/pageChrome.ts`, `body .aip-article{padding:0}` und `body .aip-main{…}`), es gilt der Rand der Hauptseite (16 px am Handy: 8 px `#wbk-content` plus 8 px Text-Widget). Commit `0d807af`. Im Container gemessen bei 390 px (Text beginnt bei 16 px, kein seitliches Scrollen), von jj noch nicht auf der echten Seite gesehen.

Davor fertig und veröffentlicht (Version 0.8.2, Commit `f99dcd3`): Layout wie Hauptseite (Menü mit allen Ebenen und Aufklapp-Pfeilen, Handymenü, Abstände samt zusätzlichen Leerzeilen, feste Textbreite 720 px, Footer-Hülle, Bildausrichtung `![[bild.png|mitte|300]]`). jj hat den Prüfplan durchgespielt; die Fehler daraus stehen in 5.

### 4.2 Beschlossen, Go zum Bauen fehlt (jede Einzelheit in `Testergebnisse_0.8.2_und_Wuensche.md`)

**Properties:**
- **Alle** Plugin-Properties bekommen die Vorsilbe `wp_` (auch Titel und Beschreibung: `wp_title`, `wp_description`, `wp_site_name`, …). Begründung: jj will sie zuordnen können. Bestehende Projekte sind egal (er erstellt sie neu), also keine Migration und kein Rückfall auf die alten Namen. Die Property-Liste liegt in `src/docs/propertyDocs.ts` (einzige Quelle für Anleitung und Kopfblock der `_site.md`).
- Reihenfolge beim Schreiben: **alphabetisch**.
- **Drei Befehle:** (a) aktuelle Datei ergänzen, (b) ganze Site ergänzen, (c) neues Projekt anlegen (legt gleich den ersten Themenordner mit `index.md` und allen Properties an). Ergänzt wird nur, was fehlt; **vorhandene Werte werden nie überschrieben**. Zusätzlich später eine abschaltbare Automatik (beim Anlegen oder Verschieben in den Ordner); zuerst Befehl und Maske, dann die Automatik.
- **Standardwerte stehen beim Ergänzen nur in der `_site.md`**, darunter (Indexseiten, Notizen) bleiben die Zeilen leer und erben. Begründung: Ein eigener Wert in jeder Indexseite würde einen Schalter in der `_site.md` unwirksam machen.
- Eingabemaske (Befehl mit Formular) mit Farbwähler, Auswahllisten für Properties mit festen Werten (Obsidian hat keinen Auswahltyp für Properties, daher nur in der Maske), Dateiauswahl (Finder-Picker, zum Beispiel Favicon; Vault-Picker, zum Beispiel Banner). Aussehen und Zuordnung der Picker sind noch nicht besprochen.
- Leere Werte gelten im Plugin als "nicht gesetzt" (leeres `content_width` ergibt 720 px).

**Zweites Menü (Plugin-Navigation, `src/site/folderNav.ts`):**
- Struktur: **ein Ordner pro Webseite**, darin beliebig tief verschachtelte Ordner, jeder mit `index.md`. Namen wie "Ressourcen" oder "Lehrer" sind nur Beispiele, das Werkzeug muss universell sein.
- Das zweite Menü zeigt den **Ordner der obersten Ebene, in dem man gerade ist**, mit seinen Unterordnern. Bisher zeigt es alle Ordner der Site gemischt (bei jjs einem Themenordner nur ein Link; der Entwurf war nie besprochen).
- Neue Property `wp_menu_content` (nur in der `index.md`, vererbt nach unten, Unterordner können überschreiben): leer = nur Ordner (wie heute); `pages` = Ordner und Seiten des Ordners; `pages_folders` = zusätzlich die Unterordner ohne deren Seiten; `pages_all` = alles, auch Seiten der Unterordner.
- Früher entschieden und noch gültig: ein ausgeblendeter Ordner (`in_menu: false`, künftig `wp_in_menu`) nimmt seine Unterordner mit; erreichbar bleiben sie über die Indexseite.

**Breadcrumbs:** Leiste `Start › Thema › Seite` (Stationen als Links, aktuelle Seite nur Text, eine Station je Ordnerebene). "Start" führt auf die Startseite der Hauptseite. Vier Werte: aus, oben, unten, oben und unten; Standard **oben** (steht nur in der `_site.md`); einstellbar auf jeder Ebene, vererbt. **Der Property-Name ist noch nicht festgelegt** (Vorschlag: `wp_breadcrumb`). Spätere Möglichkeit: Weg aus dem Hauptmenü des Webbaukastens, würde eine Angabe pro Themenordner brauchen.

**Silbentrennung:** CSS `hyphens:auto` mit der Sprache aus `language`; Property `wp_hyphenate`, Standard **aus**, einstellbar auf Site, Ordner, Notiz.

**Ausrichtung von Text und Bildern:** nichts zu bauen. jj setzt mittig und rechts per HTML in der Notiz (`<center>`, `align`, `style="text-align:…"`); der Bereinigungsschritt (`src/security/htmlSanitizer.ts`) lässt das stehen, im Browser geprüft. Ungeprüft: Bild als `![[x.png]]` innerhalb von HTML-Blöcken (Obsidian zeigt das dort evtl. nicht an).

**Weitere beschlossene Korrekturen aus dem Test (Beschluss, kein Go):** (F1) Callout/Zitat braucht Innenabstand links: Die Hauptseiten-Regel `.wbk-widget-content-text blockquote{padding:0;margin:16px 20px}` schlägt die Plugin-Regel, Plugin-Regel muss stärker werden. (F2) Überschriften: mehr Abstand davor als danach (die Regel `.wbk-widget-content-text h2{margin:16px 0}` überschreibt). Listenabstand wie in Obsidian. (F5) Upload-Fenster: Hauptknopf farbig hervorheben, Buttons weiter auseinander. Navigation unten (Zurück / Übersicht / Vorwärts) jeweils in eigener Zeile.

**Export und Upload in einem Befehl** (Go steht aus): Upload exportiert vorher selbst neu und zeigt dann die Vorschau; Exportfehler brechen vor dem Upload ab.

**Löschen auf dem Server (Version C, Go steht aus):** Alles im Zielordner, was nicht im Upload steckt, wird in der Vorschau in einer eigenen Liste "wird gelöscht" gezeigt, gelöscht nur nach ausdrücklicher Bestätigung; vorher lokale Sicherung; **zusätzliche Warnung bei mehr als 50 % der Dateien der Site**; Sicherungsordner einstellbar per Ordner-Auswahl (`pickFolderPath` existiert schon); jede Site bekommt auf dem Server einen **eigenen Unterordner** (`remote_path` und Subdomain-Ziel müssen von jj angepasst werden; Altlasten `index.htm` und Ordner `Einführung in Vedanta` räumt jj von Hand auf); **Teil-Uploads löschen nie**. Notizen, die lokal nicht mehr exportiert werden (`bilderprompts-1`), verschwinden dann auch vom Server.

### 4.3 Bewusst zurückgestellt (jj, 28.12.)

- **Share komplett:** Namensschema der Share-Properties, Share-Properties-Befehl, Freigaben löschen, `share_url` im YAML samt Zwischenablage (das frühere Go dafür ist aufgehoben). Später gilt: Share vereinfachen, Titel immer der Dateiname, `reading_time` entfällt beim Share.
- Schriften pro Site und Seite, Import der ganzen Website, Spalten (zwei bis drei Spalten, nur Desktop, mobil untereinander; Schreibweise offen), andere Systeme neben dem Webbaukasten (**WordPress zuerst**, später Webbaukasten IONOS und reines HTML), Property für einen Zurück-nach-oben-Knopf (`back_to_top`, Verhalten nicht besprochen), Teil-Upload (ab einem Thema oder einzelne Seiten), Upload vom Handy (zuerst Sync-App, siehe `Offene_Punkte_Mobil-Upload.md`), Phase 4 Serververwaltung, FTPS.
- `pdf_embed`: bleibt vorerst. Idee: die Obsidian-Schreibweise `![[x.pdf]]` (einbetten) gegenüber `[[x.pdf]]` (Link) entscheiden lassen; prüfen, was `![[x.pdf]]` heute tut. PDF-Behandlung muss bei Site-Uploads wie beim Share funktionieren.

## 5. Bekannte Fehler und offene Punkte

- **"Rücksprung"-Link oben:** jj sieht oben einen Link, der auf die Indexseite führt. Aus Code und aus dem Abruf der echten Seite (`https://texte.vedantabus.de/einfuehrung-in-vedanta/index.html`) ergibt sich nur eine Vermutung: der Eintrag "Einführung in Vedanta extern" im **Webbaukasten-Menü** (zeigt auf die Plugin-Seite) oder der einzige Eintrag des zweiten Menüs. Nicht bestätigt. Der Link `aip-series-home` ("Serienübersicht") steht laut Vorlage **unten**.
- **Dritte Menüebene** ist auf den Plugin-Seiten unsichtbar, weil die `main.css` der Hauptseite sie selbst ausblendet (`#wbk-main-nav ul ul{display:none !important}`). Gleich auf der echten Seite; kein Plugin-Fehler.
- **Zweites Menü bei nur einem Themenordner** ist praktisch ein einziger Link (siehe 4.2). Im Layout `bar` erscheinen Unterordner nur beim Darüberfahren (Desktop), am Handy eingerückt untereinander.
- **Nicht im Container prüfbar:** Farben und Schriften der Hauptseite (die Dateien `vars.css` und `font.css` fehlten im Testaufbau), der echte Obsidian-Renderer. Die Browsertests nutzen einen vereinfachten Markdown-Ersatz. Abschlusstest auf der echten Seite macht jj.
- **Silbentrennung ist noch nicht gebaut.** Dass die Hauptseiten-CSS `hyphens:manual` nur bei Formularen und beim Cookie-Hinweis setzt und nicht im Textbereich, ist nur aus der CSS gelesen, nicht im Browser geprüft.
- `spawn EBADF` beim Upload nach tagelang offenem Obsidian: Neustart von Obsidian (Cmd+Q) behebt es.
- Mögliche **ungewollte Veröffentlichung** der Notiz `bilderprompts-1`: jj hat die Frage nie beantwortet.
- **Startseite der Site** (Wurzelordner): Inhalt nicht besprochen; Go steht aus.
- Offen bei jj: die Altlasten auf dem Server (`index.htm`, alter Ordner `Einführung in Vedanta`); Frage, ob in seiner `_site.md` nur leere `domain_home_url`/`resource_url` stehen (stimmt laut Screenshot vom 28.12.: beide leer, es gibt also keine Zusatzlinks).
- `Projektplan v5` ist überholt in: Property-Namen (jetzt Englisch, bald `wp_`), Plan "Serien" (jetzt Ordnerbaum), Löschen (Plan: manifestgebunden, jj will "alles im Zielordner" mit Bestätigung), Share (ruht).

## 6. Entscheidungen mit Begründung (Auszug, Details in den Dokumenten)

| Entscheidung | Begründung |
|---|---|
| Eine Site = eine ganze Website, Themen als Ordner darunter | jj behält so den Überblick; ein Upload-Befehl betrifft immer nur die aktuelle Site |
| Textbreite fest 720 px (`content_width` pro Site einstellbar) | jjs Entscheidung, nicht von der Hauptseite abhängig |
| Plugin-eigene Blöcke sind `<div role="navigation">` statt `<nav>` | `main.css` stylt jedes nackte `<nav>` als Handy-Slide-in-Menü; die Plugin-Blöcke sprangen sonst mit auf |
| Menü, Footer, CSS werden bei jedem Export von der Hauptseite kopiert | Änderungen der Hauptseite sollen ohne Plugin-Änderung ankommen; fest im Plugin sind nur die Webbaukasten-Klassen und ein kleines Skript fürs Öffnen/Aufklappen (deshalb funktioniert es bei anderen Systemen noch nicht) |
| Zusätzliche Leerzeilen werden zu festem Abstand (`.aip-gap`, 1,5 em je Extra-Leerzeile) | In Obsidian sichtbar, Markdown fasst sie sonst zusammen |
| Share-Ziel nur global (`shareTarget`), nicht pro Site | jj, 20.12. |
| Löschen auf dem Server nur als eigener bestätigter Schritt mit Sicherung | Sicherheit; widerspricht bewusst der Regel "Upload löscht nie" |
| Passphrase-Schlüssel, kein FileVault | siehe Abschnitt 3 |

## 7. Bauen, testen, veröffentlichen

- Voraussetzung: Node 22, `npm ci` (Pakete aus `package-lock.json`).
- `npm run check` = ESLint, Typprüfung (`tsc`), Tests (`node --test dist-test/`, aktuell **201 Tests, alle grün**) und Produktions-Build nach `dist/`. Vor jedem Commit ausführen.
- Tests: `tests/*.test.ts`, werden in `tests/index.ts` eingebunden (neue Testdatei dort ergänzen). Hilfsklassen: `tests/fixtures`.
- `dist/` ist **eingecheckt** (`main.js`, `manifest.json`, `styles.css`); der Build kopiert `manifest.json` und `styles.css` immer von der Repo-Wurzel nach `dist/` (seit 0.8.1; ein Test prüft gleiche Version in `manifest.json` und `package.json`).
- **Vorlage doppelt:** `src/defaultTemplate.ts` und `templates/default/style.css` müssen inhaltlich gleich bleiben.
- Version erhöhen: `manifest.json`, `package.json` (und `dist/manifest.json` entsteht durch den Build).
- Browserprüfung (Container): `docs/uebergabe/harness/` — `render.ts` baut mit dem echten Hauptseiten-HTML und `main.css` (die Dateien liegen **nicht** im Repo; von `https://vedantabus.de` laden oder bei jj erfragen, die Pfade oben in `render.ts` anpassen), `rebuild.sh` bündelt und rendert, `shot.js`, `m.js`, `al.js` messen mit Playwright/Chromium bei 390 und 1200 px. Die Skripte enthalten feste Pfade der alten Sitzung (`/home/claude/webspace-publisher`, Scratch-Ordner) und müssen angepasst werden.
- Prüfpläne für jj werden als Markdown-Tabelle mit Haken und Bemerkung geschrieben (Beispiel: `docs/projekt/Pruefplan_Version_0.8.2.md`).
- Umgebung der letzten Sitzung: Git-Zugriff über einen Proxy (`git -c push.negotiate=true push origin main`), Tag-Pushes und das Löschen von Branches wurden mit 403 abgewiesen, die GitHub-GraphQL-Schnittstelle war gesperrt, ausgehender Verkehr nur über eine Erlaubnisliste (der Container erreicht den Webspace nicht; echte Uploads kann nur jj am Mac testen).
- Von jj bedienen lassen: Plugin neu laden (Obsidian neu starten), Test auf `https://texte.vedantabus.de/…`, am Desktop und am Handy.

## 8. Quellen im Repository

`src/main.ts` (Befehle, Menüs), `src/export/siteBuilder.ts` (Seiten), `src/site/mainSite.ts` (Hauptseite einlesen, Menü-HTML, Skript), `src/site/pageChrome.ts` (Hüllen, CSS), `src/site/folderNav.ts` (zweites Menü), `src/render/*` (Markdown, Links, Leerzeilen, Bildausrichtung), `src/config/siteConfig.ts` (Properties lesen), `src/docs/propertyDocs.ts` (Property-Beschreibungen), `src/upload/*` und `src/share/*`.
