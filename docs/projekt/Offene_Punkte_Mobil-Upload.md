# Offene Punkte: Upload vom Handy (Android / iPhone)

Stand: 20.12.2026. Wird erst angegangen, wenn der Desktop-Workflow vollständig fertig und getestet ist.

## Ausgangslage
- Obsidian mobil kann keine Programme starten und kein SFTP. Das Plugin kann dort nur exportieren (nach `_WebPublish/_build/` im Vault), aber nicht selbst hochladen.
- Der Upload (Phase 3, ab 0.6.0) läuft nur am Desktop über das System-`sftp`.

## Entscheidung (vorläufig)
Bei geringem Risiko (reine Vedanta-Webseite) zuerst der Umweg über eine Sync-App. Das PHP-Empfangsskript nur bauen, wenn der Umweg im Alltag nervt oder iPhone-Support gebraucht wird.

## Option A: Sync-App (Empfehlung für den Start)
- Android: FolderSync (Tacit Dynamics), kann SFTP (auch mit Schlüsseldatei) und FTPS. Ob Autosync SFTP/FTPS kann, ist ungeprüft (nur Cloud-Dienste wären unbrauchbar).
- Vault muss im geteilten Speicher liegen (z. B. `Dokumente/`), nicht im privaten App-Speicher von Obsidian.
- Sync-Regel: Quelle `…/_WebPublish/_build/<site>/`, Ziel `remote_path`, nur hochladen, **nicht löschen**.
- Eigener All-Inkl-SFTP-Zugang nur für den Ordner dieser Seite (nicht den Haupt-Login verwenden). Damit ist bei Handyverlust nur dieser Ordner betroffen; Passwort statt Schlüsseldatei ist dort vertretbar.
- iPhone: schwieriger, am ehesten Secure ShellFish + Kurzbefehle (ungeprüft).
- Nachteile: keine Vorschau, kein Manifest, keine Sicherung überschriebener Dateien, keine Marker-Dateien, keine Host-Key-Prüfung, kein atomarer Upload, Vergleich nur nach Datum und Größe.
- Vorgehen bei Umsetzung: Anleitung Schritt für Schritt, ein Schritt auf einmal.

## Option B: PHP-Empfangsskript auf dem Webspace (später, bei Bedarf)
- Plugin lädt per HTTPS hoch, auf allen Plattformen, ohne SSH-Schlüssel; Vorschau, Manifest und Backup wie am Desktop.
- Risiko: öffentlich erreichbares Skript, nur durch Token geschützt (schlimmster Fall: Seiten werden überschrieben).
- Mindest-Absicherung: langes Token, nur HTTPS, kein Löschen, `.php`-Dateien im Upload ablehnen, nur in erlaubte Ordner schreiben.
- Vor dem Bauen: Designfragen klären (per Klick beantwortbar) und ausdrückliches Go von jj einholen.

## Voraussetzungen / vorher erledigen (Desktop)
- SSH-Schlüssel mit Passphrase für das Plugin einrichten und Public Key in KAS hinterlegen (Anleitung Schritt für Schritt, offen ab Schritt 2).
- Ungetestet: `BatchMode=yes` zusammen mit Passphrase-Schlüssel und macOS-Schlüsselbund / ssh-agent.
- Plugin 0.8.0 installieren, Testplan 0.7.0 und 0.8.0 durchgehen.
- Server-Tests gegen echten All-Inkl-Webspace (Testplan 0.6.0, Abschnitte B–E).
- Danach: Phase 4 (Serveransicht, bestätigtes Löschen, abgelaufene Shares), vorher Fragen klären. FTPS ist nicht gebaut.

## Stand 20.12.2026: Server-Einrichtung bei All-Inkl
- Erledigt: SSH-Schlüssel mit Passphrase erzeugt (`~/.ssh/webspace_publisher`), Public Key im KAS unter Tools → SSH Access eingetragen, SSH-Status aktiv, SFTP-Test vom Terminal erfolgreich, Schlüssel per `ssh-add --apple-use-keychain` im Schlüsselbund.
- Serverstruktur nach SFTP-Login: Wurzel `/` enthält u. a. `www`; Webspace liegt unter `/www/htdocs/w01b614f/` (dort die Ordner der Domains/Subdomains). Vorgeschlagene Zielwurzel (`sftp.allowedRoots`): `/www/htdocs/w01b614f/`, dort Marker anlegen.
- Erledigt: Plugin-Einstellungen (Host, Benutzer, Port, Schlüsselpfad, Zielwurzel `/www/htdocs/w01b614f/`), Marker per Befehl angelegt. Damit ist bestätigt: Das Plugin arbeitet mit dem Passphrase-Schlüssel aus dem macOS-Schlüsselbund ohne Nachfrage (`BatchMode=yes` funktioniert).
- Fund 20.12.2026: `dist/manifest.json` stand seit 0.6.0 auf 0.6.0 (Build kopierte sie nicht mit), daher zeigte Obsidian 0.6.0 trotz Code 0.8.0. Behoben in Version 0.8.1: Build kopiert `manifest.json` und `styles.css` immer nach `dist/`, Test prüft gleiche Version in `manifest.json` und `package.json`.
- Erledigt 20.12.2026: Erster Test-Upload einer Site nach `/www/htdocs/w01b614f/publisher-test/` mit Version 0.8.1 funktioniert (Vorschau, Upload, Bericht). Der Marker `.allinkl-publisher` (68 Byte) liegt in `/www/htdocs/w01b614f/`. Hinweis: "Site exportieren" ist nur lokal, der Upload ist ein eigener Befehl "Aktuelle Site hochladen (SFTP)".
- Erledigt 20.12.2026: Share-Ziel eingerichtet und getestet. Subdomain `share.joaswerk.de` zeigt im KAS auf den Webspace-Ordner `joaswerk.de/share/` (keine Weiterleitung). Plugin-Einstellungen: Remote-Pfad `/www/htdocs/w01b614f/joaswerk.de/share/`, öffentliche Basis-URL `https://share.joaswerk.de/`. Test-Share (3 Dateien: `index.html`, `style.css`, `.htaccess`) hochgeladen und im Browser aufrufbar.
- Hintergrund: `joaswerk.de` ist auf eine Jimdo-Seite weitergeleitet, `vedantabus.de` auf einen Webbaukasten (Weiterleitung, kein Zugriff auf dessen Ordner). Daher liegen die Plugin-Sites auf einer Subdomain; Menü, Footer und CSS kommen per `main_site` von der Hauptseite, damit der Besucher kaum einen Wechsel bemerkt.
- Erledigt 21.12.2026: Subdomain `texte.vedantabus.de` im KAS angelegt, Zielordner auf dem Webspace: `vedantabus.de/sites` (also `/www/htdocs/w01b614f/vedantabus.de/sites/`). Jede Site bekommt darunter einen eigenen Unterordner.
- Noch offen: echte Domain bzw. Subdomain als `remote_path` einer Site, Prüfen, ob `.htaccess` (Ordnerauflistung aus, noindex) auf dem Server wirkt, restliche Server-Tests (Testplan 0.6.0, Abschnitte B–E).

## Offene Entscheidung: Struktur der Sites und automatische Pfade (21.12.2026)
- Wunsch von jj: Das Plugin soll Serverordner (`remote_path`) und Adresse (`public_base_url`) der Site selbst aus dem Namen in Obsidian zusammenbauen.
- Entschieden: Die Basis (Serverordner und Adresse, z. B. `/www/htdocs/w01b614f/vedantabus.de/sites/` und `https://texte.vedantabus.de/`) wird pro Site in der `_site.md` festgelegt, nicht global.
- Entschieden (21.12.2026): Pro Website eine Site; Themenblöcke und Artikelserien werden über die Ordnerstruktur unterhalb der Site abgebildet (Menü, Übersichtsseiten und Adressen entstehen daraus automatisch).
- Offen: Ob der automatische Zusammenbau von `remote_path`/`public_base_url` noch nötig ist, da je Website nur einmal einzutragen; Namensquelle wäre der Ordnername der Site.
- Noch nicht gebaut, Go steht aus.

## Vorschlag (noch ohne Go): Export und Upload in einem Schritt
- jj hat angemerkt, dass Export und Upload in einem Schritt passieren sollten. Ist-Zustand: "Aktuelle Site hochladen (SFTP)" lädt nur den zuletzt lokal exportierten Stand hoch und bricht ab, wenn noch nichts exportiert wurde.
- Idee: Der Upload-Befehl exportiert vorher selbst neu und zeigt danach die Vorschau; Fehler oder Warnungen aus dem Export brechen vor dem Upload ab oder werden angezeigt.

## Befunde 21.12.2026: Aussehen der Site auf texte.vedantabus.de (noch nichts gebaut, Go steht aus)
- Upload und Subdomain funktionieren (`https://texte.vedantabus.de/einfuehrung-in-vedanta/`). Es gibt keine Startseite im Wurzelordner der Site (das Plugin erzeugt nur Seiten für Ordner mit Notizen); im Zielordner liegt außerdem ein `index.htm` (vermutlich All-Inkl-Platzhalter) und ein alter Ordner `Einführung in Vedanta`.
- Ursachen laut Analyse von `main.css` und der echten Hauptseiten-Textseite (Webbaukasten mit `wbk-`-Klassen):
  1. Footer unsichtbar: Hintergrund, Mindesthöhe und Abstand hängen am `<footer>`-Element (`footer{background:var(...);min-height:10em;...}`); das Plugin übernimmt nur das innere `div#wbk-footer`, ohne `<footer>`. Die hellen Footer-Links stehen so auf weißem Grund.
  2. Typografie: Überschriften- und Linkstile gelten nur innerhalb von `.wbk-widget-content-text` (Heebo); die Hauptseite setzt jeden Absatz in `div.wbk-widget.wbk-widget-text > div.wbk-widget-content.wbk-widget-content-text > div > p`. Die Plugin-Artikel haben diese Hüllen nicht.
  3. Body-Klassen der Hauptseite (`wbk-no-logo wbk-has-mainnav …`) und die Klassen `ct cm` an `#wbk-content` fehlen im Export.
  4. Breite: `#wbk-content .wbk-inner-content` hat auf der Hauptseite `max-width:1200px !important`; die Textspalte der Hauptseite ist ca. 49,66 % davon (~600 px). `content_width` des Plugins hat keine `!important`-Angabe und verliert deshalb gegen diese Regel (Fehler im Plugin).
  5. Schrift: Vermutung war fehlende Freigabe (CORS) der Schriftdateien. Test mit `css_mode: copy` am 22.12.2026: brachte keine Besserung, die Vermutung ist damit nicht bestätigt; Ursache der falschen Schrift bleibt offen (wahrscheinlich die fehlenden `wbk-`-Hüllen und Body-Klassen).
- Geplante Version 0.8.2 (Vorschlag, kein Go): `<footer>`-Hülle, Body-Klassen und `ct cm` von der Hauptseite übernehmen, Artikel in `wbk-widget-text`-Hüllen setzen, `content_width` mit `!important`, Navigationslinks mit `<span class="txt">`.
- Zusätzliche Fehler/Wünsche jj 26.12.2026 (zum Layout 0.8.2, noch kein Go): (a) Auf dem Handy lässt sich das Menü nicht öffnen (Ursache ungeklärt; Befund aus Code und `main.css`: Das Plugin nutzt ein eigenes Hamburger-Menü mit Umbruch bei 900 px (`aip-nav-toggle`), die Hauptseite dagegen ein eigenes Handymenü mit `wbk-mnav-*`-Klassen und Umbruch bei 834 px, gesteuert vom Skript des Webbaukastens, das die Plugin-Seiten nicht laden); (b) das Handymenü soll dem der Hauptseite ähneln; (c) die Seite darf eine bestimmte Breite nicht überschreiten; (d) Menüs und Schriftart sollen übereinstimmen; (e) das Plugin-Menü wirkt in der Schriftstärke feiner als das des Webbaukastens (Ursache nicht geprüft).
- Entschieden 26.12.2026: Standardbreite des Textbereichs fest 720 px (nicht von der Hauptseite abhängig); einstellbar bleibt `content_width` pro Site.
- Wunsch jj 26.12.2026 (noch kein Go): (1) Bilder mittig/rechtsbündig ausrichten können; Befund aus dem Code: Roh-HTML in Notizen bleibt erhalten, der Sanitizer entfernt nur Skripte, Ereignis-Attribute und unsichere Links, `style`/`class`-Attribute bleiben (ungetestet); Vorschlag: einfache Schlüsselwörter, z. B. `![[bild.png|mitte]]`; (2) Spalten per Markdown-Spalten-Plugin umwandeln (nur Desktop wichtig); Befund: Es gibt schon den Callout `> [!bild-text]` / `[!bild-text|rechts]` (Bild neben Text, auf schmalen Bildschirmen untereinander); Empfehlung: Spalten nach hinten schieben, erst klären, welches Spalten-Plugin jj nutzt.
- Entschieden 26.12.2026: Spalten (Markdown-Spalten-Plugin) werden nach hinten geschoben; jj nutzt noch keins (hat nur einmal eins ausprobiert, Name unbekannt). Später klären, welches Plugin, dann Umwandlung planen.
- Fehler jj 26.12.2026: Alle Zeilen-/Absatzabstände fehlen, Überschriften und Text reihen sich ohne Abstand aneinander; die Abstände müssen wie im Markdown-Dokument erhalten bleiben. Ursache laut `main.css` der Hauptseite (geprüft): Ein globaler Reset `p,h1–h6,ul,ol,li,blockquote,pre,figure,…{margin:0;padding:0}` nimmt alle Abstände weg; Abstände (`margin:16px 0`) stellt die Hauptseite nur innerhalb von `.wbk-widget-content-text` wieder her, diese Hülle fehlt in den Plugin-Seiten. Lösungsrichtung: eigene Abstandsregeln des Plugins für den Artikelbereich (unabhängig vom Webbaukasten); noch kein Go. Entschieden 26.12.2026: Auch zusätzliche Leerzeilen in der Notiz sollen auf der Webseite als größerer Abstand erscheinen (Markdown fasst sie sonst zu einem Absatzabstand zusammen; die Obsidian-Leseansicht ebenso). Umsetzungsidee: Vor dem Rendern zählen und je zusätzlicher Leerzeile einen festen Abstand einfügen, nicht in Codeblöcken, Tabellen, Listen und Frontmatter; Regel bestätigt 26.12.2026: eine zusätzliche Zeilenhöhe je weiterer Leerzeile (die erste Leerzeile ist der normale Absatzabstand). jj: Bei den fehlenden Abständen waren alle Abstände auf 0, auch Überschriften klebten am Text.
- Qualitätsregel jj 26.12.2026: Beim Bauen muss alles geprüft sein. "Fertig" gilt erst, wenn alle Bedingungen erfüllt sind und es funktioniert, ausdrücklich auch die Menüs (Desktop und Handy).
- Fehler jj 26.12.2026: Oben auf den Seiten gibt es einen Rücksprung zur Seitenübersicht; er verschwindet zur Hälfte unter dem Menü. Befund aus `main.css` (geprüft): Die Hauptseite setzt das Menü (`.nav-box`) oberhalb von 834 px fest an den oberen Rand (`position:fixed;top:0`), auf dem Handy den Menüknopf links oben (`#wbk-mnav-button`, `position:fixed;left:1em`). Welches Element der Rücksprung ist: jj beschreibt einen Link "← Zur Übersicht o. ä." oben auf der Seite. Im Code gibt es nur den Link `aip-series-home` (Text aus `series_index_label`, Standard "Serienübersicht") in der Leiste mit Zurück/Weiter (`aip-pager`); laut Vorlage steht sie UNTEN im Artikel, nicht oben. Ob jj genau diesen Link meint, ist ungeklärt (Screenshot oder genauer Text erbeten).
- Offen (erledigt, s. o.): Standardbreite des Textbereichs (jj fragt, ob 720 px eine bewährte Lesebreite ist); Startseite für den Wurzelordner der Site; Notiz `bilderprompts-1` wird mitveröffentlicht (gewollt?).

## Reihenfolge "Rest" (jj, 22.12.2026): erst diese Punkte, dann Layout 0.8.2
1. SSH-Schlüssel dauerhaft laden: erledigt 23.12.2026 im Terminal. Die alte Passphrase war vergessen (nichts im Schlüsselbund), deshalb neuer Schlüssel `~/.ssh/webspace_publisher` (alter liegt als `.alt`), neuer Public Key im KAS, `~/.ssh/config` mit `AddKeysToAgent yes`, `UseKeychain yes`, `IdentityFile` für `w01b614f.kasserver.com`. Test: Nach `ssh-add -D` verbindet `sftp` ohne Passphrase-Frage und lädt den Schlüssel selbst wieder. Plugin-Test erledigt 23.12.2026: Der erste Versuch scheiterte mit `spawn EBADF` (Obsidian war tagelang offen); nach Neustart von Obsidian (Cmd+Q) lief der Upload der Site `vedantabus.de` ohne Passphrase-Frage durch (0 neu, 2 geändert, 31 unverändert; Sicherung der ersetzten Dateien unter `~/.webspace-publisher/backups/`). Damit ist Punkt 1 abgeschlossen.
2. Export und Upload in einem Befehl (Go steht aus).
3. Share-Link ins Frontmatter als `share_url` plus Zwischenablage (Go liegt vor).
4. Startseite der Site im Wurzelordner (Go steht aus).
5. Neu: Dateien auf dem Server sollen gelöscht werden, wenn sie im Upload nicht mehr enthalten sind. Widerspricht der bisherigen Regel "Upload löscht nie"; muss als eigener, bestätigter Schritt mit Vorschau gebaut werden (Phase 4). Entwurfsentscheidungen jj 24.12.2026 (noch kein Go zum Bauen): (a) Umfang: ALLES im Zielordner, was nicht im Upload steckt, auch fremde Dateien wie `index.htm` und der alte Ordner `Einführung in Vedanta`; (b) Ablauf: beim Upload, in der Vorschau eigene Liste "wird gelöscht", gelöscht nur nach ausdrücklicher Bestätigung; (c) Sicherung: vor dem Löschen lokale Kopie nach `~/.webspace-publisher/backups/`; (d) Notizen, die lokal nicht mehr exportiert werden (z. B. `bilderprompts-1`), verschwinden ebenfalls vom Server. (f) Entschieden 26.12.2026: Zusätzliche Warnung bei auffällig großen Löschmengen (Schwelle entschieden: mehr als 50 % der Dateien der Site). Der Sicherungsordner (bisher fest `~/.webspace-publisher/backups/`) soll in den Einstellungen einstellbar sein, per Ordner-Auswahl-Knopf (Picker, wie beim Build-Pfad). Hinweis aus dem Code: Der Picker `pickFolderPath` existiert bereits; die Anzahl behaltener Sicherungsstände ist schon einstellbar (Standard 10); ein Befehl zum Wiederherstellen des letzten Stands existiert bereits (für ersetzte Dateien; Eignung für gelöschte Dateien beim Bauen prüfen).
(e) Schutz (entschieden 24.12.2026): Jede Site bekommt auf dem Server einen eigenen Unterordner (z. B. `sites/vedanta/`), gelöscht wird nur innerhalb dieses Ordners; so kann ein Upload nie eine andere Site oder fremde Dateien im Elternordner treffen. Die Altlasten `index.htm` und `Einführung in Vedanta` räumt jj einmal selbst auf. Folge: `remote_path` der Site `vedantabus.de` muss auf einen Unterordner zeigen, und die öffentliche Adresse ändert sich entsprechend (Subdomain-Ziel im KAS prüfen). Noch kein Go zum Bauen.

## Wunsch Themenstruktur und Menü (jj, 25.12.2026, noch kein Go)
- Eine Site = eine ganze Website (z. B. `vedantabus.de`), ein Ordner unter `_WebPublish/sites/`. Themen und Zusatzseiten kommen alle aus diesem einen Ordner. Weitere Websites (z. B. `joaswerk.de`) sind eigene Sites. Der Upload-Befehl betrifft immer nur die aktuelle Site.
- Menü: oben das kopierte Hauptmenü der Hauptseite (von Hand im Webbaukasten gepflegt), darunter auf den Textseiten das Menü des Plugins mit den Themen (beides). Offen: ob ein zweites Menü Besucher irritiert (Einschätzung von Claude siehe Chat).
- Themen auf der ersten Ebene, jedes mit beliebig vielen Unterthemen; Unterthemen sind nicht zwingend im Menü, müssen aber über die Indexseite des Themas verlinkt sein. Ab der zweiten Ebene sollen wieder Themen mit eigenen Unterthemen und parallelen Themen möglich sein.
- Sichtbarkeit im Menü: pro Ordner einstellbar (Schalter in der `index.md`). Entschieden 26.12.2026: Ein ausgeblendeter Ordner (`in_menu: false`) nimmt seine Unterordner mit; erreichbar bleiben sie über die Indexseite.
- Beobachtung jj 26.12.2026 am Handy: Das Menü sitzt auf der falschen Seite und öffnet sich überhaupt nicht.
- Ist-Zustand laut Code: `SERIES_LIST` listet Unterordner und Notizen bereits auf der Indexseite; der Menübaum zeigt heute alle Ordnerebenen.
- Zeichnung jj 25.12.2026: Hauptmenü im Webbaukasten von Hand: Start, Impressum, Info, Über uns, Kontakt (Ressourcen ist eine Seite im Webbaukasten, kein Ordner in Obsidian; die Zeichnung ist nur ein Beispiel für die gewünschte Struktur, es sollen keine konkreten Seiten gebaut werden; die Themen unter Ressourcen liegen in Obsidian als normale Themenordner direkt im Site-Ordner, die Gruppierung gibt es nur im Webbaukasten-Menü). Aus Obsidian kommen: (1) Hauptthemen der obersten Ebene, die im Hauptmenü hängen: "Vedanta-Lehre" (samt allen Themen darunter) und "Thema 4"; (2) Themen unter dem Hauptmenüpunkt "Ressourcen": "Einführung in Vedanta" (mit Unterthemen Thema 5 und Thema 6), parallel "Thema 2" und "Thema 3". Unterthemen müssen nicht im Menü stehen, aber über die Indexseite erreichbar sein.
- Folge: Die Hauptmenüpunkte im Webbaukasten verlinken von Hand auf Adressen unter `texte.vedantabus.de`; ob der Webbaukasten externe Links als Menüpunkte erlaubt, muss jj dort prüfen.
- Löschen: Weil immer die ganze Site exportiert wird und alle Themen unter dem Site-Ordner liegen, wird kein Thema als "fehlt" gewertet, solange es im Vault existiert.

## Stand Version A (Layout 0.8.2), gebaut 26.12.2026, Commit f99dcd3, noch nicht von jj getestet
- Gebaut und im Browser (Chromium, Desktop 1200 px und Handy 390 px, mit echter `main.css` und echtem Hauptmenü, ohne `vars.css`/`font.css`, mit vereinfachtem Markdown-Renderer) geprüft: Menü wie Hauptseite mit `span.txt` und Aufklapp-Pfeilen; Handymenü (Knopf links, Panel gleitet ein, Untermenü klappt auf, Esc schließt); Abstände; zusätzliche Leerzeilen; feste Textbreite 720 px; Footer mit `<footer>`-Hülle; Body-Klassen und `ct cm` übernommen; Text über dem festen Menü verdeckt nichts mehr; Bildausrichtung `![[bild.png|mitte]]`, `|rechts`, `|links`; 201 Tests grün.
- Ursachen, die dabei gefunden wurden: (1) `main.css` stylt jedes bloße `<nav>` als Handy-Slide-in-Menü; die Plugin-eigenen Blöcke (Ordnernavigation, Seitenlinks, Zurück/Weiter) waren `<nav>` und sprangen mit auf, jetzt `<div role="navigation">`; (2) das feste Menü oben überdeckte den Seitenanfang (jetzt Abstand per Skript); (3) das Text-Widget der Hauptseite ist `inline-block` und schrumpfte den Artikel; (4) auf dem Handy zentriert `main.css` Text, jetzt linksbündig.
- Eigenschaft der Hauptseite: Ihr CSS blendet die dritte Menüebene (`ul ul`) im Menü per `!important` aus (auch auf der echten Seite); das Plugin-Menü zeigt daher wie die Hauptseite nur zwei Ebenen.
- Nicht prüfbar im Container: Farben und Schriften (Dateien `vars.css`, `font.css` fehlten), echter Obsidian-Renderer; deshalb Abschlusstest auf der echten Seite durch jj nötig.
- Offen aus der Fehlerliste: Der "Rücksprung" oben: Ob er mit dem `<nav>`-Fehler und dem festen Menü erledigt ist, muss jj auf der echten Seite bestätigen.

## Vorfall 26.12.2026: Ordner `~/.ssh` auf dem Mac verschwunden (Ursache ungeklärt)
- Beim ersten Upload mit 0.8.2: "Die SSH-Schlüsseldatei wurde nicht gefunden: /Users/joa/.ssh/webspace_publisher". Befund: Der ganze Ordner `~/.ssh` existierte nicht mehr (auch kein `config`, kein `known_hosts`); nicht im Papierkorb (Finder-Suche), keine Datei `webspace_publisher*` im Benutzerordner. Auffällig: Benutzerordner trägt den Einrichtungszeitpunkt 21.12. 22:38, `.zsh_history` nur 613 Byte; auf dem Mac laufen Programme mit Dateizugriff (u. a. Bitwarden-SSH-Agent, Perplexity, Copilot, LM Studio, VS Code).
- Plugin-Code geprüft: Das Plugin löscht nur sein Temp-Verzeichnis `wsp-…` und eigene Sicherungsstände unter `~/.webspace-publisher/backups/`; es liest `~/.ssh` nur. Ursache des Verschwindens nicht festgestellt.
- Neu eingerichtet 26.12.2026: neuer Schlüssel `~/.ssh/webspace_publisher` (+ `.pub`, Passphrase von jj notiert), `~/.ssh/config` neu angelegt, neuer Public Key (endet `…CJTvsiwiwgiBJ0inP8WZOMl7KKdHCq1GodYZM webspace-publisher`) im KAS eingetragen (Status zunächst "Bearbeiten"). Vorsichtsmaßnahme: nach jedem Schritt prüfen, ob die Dateien noch da sind. Tipp: den Ordner `~/.ssh` in ein Backup (Time Machine) aufnehmen; nie in Cloud-Sync.

## Bauplan (jj, 26.12.2026: Go für Version A)
- Aufteilung in drei Versionen, jede vollständig geprüft bevor die nächste kommt: **A = Layout 0.8.2** (Abstände samt Leerzeilen, Textbreite 720 px, Footer, Schrift, Menü wie Hauptseite mit allen Ebenen und Pfeilen, Handymenü, verdeckter Rücksprung, Bildausrichtung `|mitte`/`|rechts`); **B = Struktur und Bedienung** (`in_menu`, `share_url`, Export+Upload in einem Befehl, Startseite); **C = Löschen** (Löschliste, Bestätigung, Sicherung, Warnung >50 %, Sicherungsordner per Picker, Unterordner pro Site).
- Noch offen: Inhalt der Startseite; Notiz `bilderprompts-1` (gewollt veröffentlicht?).

## Idee für später (jj, 26.12.2026, nicht sofort bauen): Teil-Upload
- Heute wird pro Site immer alles neu hochgeladen; bei wachsenden Sites (z. B. Blog) wird das umfangreich.
- Gewünscht: nur ab einem bestimmten Thema ergänzen und/oder einzelne Seiten austauschen (z. B. bei einer Kleinigkeit nur eine Seite).
- Zu beachten: Ein Teil-Upload darf nie löschen (sonst würde alles außerhalb des Teils als "fehlt" gelten); Löschen nur beim vollständigen Upload der ganzen Site. Auch Sitemap, Menü und Manifest müssen dabei konsistent bleiben.

## Merkzettel: Umzug auf einen neuen Laptop (nur theoretisch, 22.12.2026)
- Neu auf dem Gerät: eigener SSH-Schlüssel mit Passphrase (nicht kopieren), Public Key zusätzlich ins KAS, Eintrag in `~/.ssh/config`, Schlüssel in den Schlüsselbund, Pfad zur Schlüsseldatei in den Plugin-Einstellungen prüfen, Plugin installieren falls nicht im Vault.
- Bleibt bestehen: Server (SSH, Marker, Subdomains, Ordner), Vault-Inhalte und `_site.md`, Manifest auf dem Server. Lokale Sicherungen und Protokoll unter `~/.webspace-publisher/` sind gerätegebunden. Alten Schlüssel danach im KAS entfernen.

## Todo (Feature, noch nicht gebaut, Go von jj liegt vor)
- Share-Link ins Frontmatter der geteilten Notiz schreiben: Feld `share_url`, beim Export bzw. Upload des Shares gesetzt und bei Änderung des Links aktualisiert; Schalter in den Einstellungen (Standard an); verändert nur dieses eine Feld; Link zusätzlich automatisch in die Zwischenablage kopieren.

## Offener Punkt: Share-Ziel pro Hauptseite
- Ist-Zustand: Jede Site hat ihren eigenen Zielordner (`remote_path` in der `_site.md`). Das Ziel für Shares ist dagegen nur einmal global in den Plugin-Einstellungen (`shareTarget`: Profil, Pfad, öffentliche Basis-URL).
- Wunsch von jj: Shares getrennt von den Websites ablegen und je nach Hauptseite unterschiedlich.
- Entscheidung (20.12.2026): Ein globales Share-Ziel reicht, kein Share-Ziel pro Site. Das Share-Ziel wird in einem eigenen Ordner getrennt von den Websites angelegt.
