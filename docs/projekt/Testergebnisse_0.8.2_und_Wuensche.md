# Testergebnisse Version 0.8.2 und neue Wünsche (jj, 27.12.2026)

Quelle: unstrukturierte Notizen von jj nach dem Test mit dem Prüfplan. Status: sortiert, noch nichts gebaut, kein Go.
Kennzeichen: **F** = Fehler, **W** = Wunsch, **Q** = Frage von jj (Antwort steht dabei), **R** = Rückfrage von Claude an jj.

## 1. Fehler (Layout und Verhalten)

| Nr. | Beobachtung | Befund / Ursache | Status |
|---|---|---|---|
| F1 | Callouts und Zitate: Der Strich links klebt direkt am Text, kein Innenabstand | Die Standard-CSS des Plugins setzt Innenabstand. Die Regel der Hauptseite `.wbk-widget-content-text blockquote{padding:0;margin:16px 20px}` hat gleiche Gewichtung und kommt später, sie überschreibt ihn (geprüft in `main.css`). Durch den Text-Container, den Version 0.8.2 einführt | Fehler, beheben (Plugin-Regeln stärker machen) |
| F2 | C3: Abstand vor und nach einer Zwischenüberschrift ist gleich, in Obsidian steht davor mehr | Die Regel der Hauptseite `.wbk-widget-content-text h2{margin:16px 0}` überschreibt die Plugin-Abstände (mehr davor, weniger danach) | Fehler, beheben |
| F3 | Mobil: Seitenränder zu groß, sollen sich an der Hauptseite orientieren | Plugin setzt eigenen seitlichen Abstand zusätzlich zu dem der Hauptseite | Fehler, beheben (Wert von der Hauptseite übernehmen) |
| F4 | C11: Mittig oder rechts ausdrücklich formatierter Text soll auch mobil so bleiben | Plugin setzt auf dem Handy linksbündig (`text-align:left` am Artikel), das gilt nur für Text ohne eigene Angabe; wie jj die Ausrichtung in Obsidian erzeugt, ist unklar | R3 |
| F5 | Beim Upload ist der Button nicht eingefärbt, es ist nicht klar, dass man klicken muss; Buttons liegen zu eng | Oberfläche des Upload-Fensters | Fehler, Gestaltung verbessern |
| F6 | Unterordner werden in den Menüs noch ignoriert | Unklar, welches Menü gemeint ist | R4 |

## 2. Fragen von jj mit Antworten

| Nr. | Frage | Antwort |
|---|---|---|
| Q1 | Können Farben auch für einzelne Seiten eingestellt werden? | Heute nur `background_color` (Seitenhintergrund), und zwar je Site, Ordner oder Notiz (Notiz überschreibt Site). Weitere Farben (Text, Links) gibt es nicht; die kommen von der Hauptseite |
| Q2 | Wieso gibt es zusätzliche Menülinks (Domain Home, Ressource …)? | Sie erscheinen nur, wenn in der `_site.md` `domain_home_url` bzw. `resource_url` (mit `_label`) eingetragen sind. Prüfen, ob dort Werte stehen (zum Beispiel aus dem Beispielprojekt) |
| Q3 | Wird das Menü wirklich kopiert oder ist der Menüstil festgeschrieben? (auch D1/D2) | Die Einträge und das Aussehen kommen bei jedem Export von der Hauptseite (Einträge kopiert, Aussehen über deren CSS). Ändert sich die Hauptseite, ändert sich das Plugin-Menü nach dem nächsten Export. Fest im Plugin sind nur die Bauweise (Webbaukasten-Klassen) und das kleine Skript fürs Öffnen/Aufklappen. Deshalb funktioniert es bei anderen Systemen nicht (siehe W9) |
| Q4 | Navigation oben: wozu dient sie? Ich dachte, es gebe ein zweites Menü für die Inhalte ganz oben | Das ist die Ordnernavigation (`nav_layout`: bar, sidebar, none). Sie zeigt die Themen/Ordner der Site unter dem Hauptmenü. Also genau das zweite Menü, nur nicht ganz oben, sondern unter dem Hauptmenü |
| Q5 | Was ist "Serie exportieren"? Wieso gibt es zum Hochladen keine Serie? | "Serie" = ein Themenordner. Der Befehl exportiert nur diesen Ordner lokal. Hochgeladen wird heute immer die ganze Site; ein Teil-Upload (ab einem Thema, einzelne Seiten) steht als Idee im Projektdokument |
| Q6 | Beim Sharen: Wird die Notiz markiert? Wo wird gespeichert? | Bisher wird nichts in der Notiz markiert. Die Zuordnung Notiz–Link liegt in Dateien im Plugin-Ordner des Vaults (`.obsidian/plugins/webspace-publisher/shares/`). Das geplante Feld `share_url` im YAML löst das (Go liegt vor) |
| Q7 | Ist automatische Silbentrennung möglich? | Ja, per CSS (`hyphens:auto` mit Sprache `de`), Qualität hängt vom Browser. Vorschlag: Property `hyphenate` (Standard aus) |
| Q8 | Können Site und einzelne Seiten andere Schriften bekommen? | Heute nicht. Möglich als Property (Schriftart pro Site/Ordner/Notiz); eigene Schriftdateien müssten mit exportiert werden. Rückfrage R5 |
| Q9 | Ist eine Breadcrumb-Navigation sinnvoll? | Ja, bei Themenbaum mit mehreren Ebenen. Wunsch: oben und unten (siehe W5) |
| Q10 | Können weitere einfache Formatierungen ergänzt werden (z. B. Linien)? | Linien (`---`) sind Standard-Markdown und werden als Trennlinie ausgegeben; Aussehen wird geprüft. Weitere Elemente nach Wunsch sammeln |
| Q11 | C4: Warum Abstand vor und nach einer Aufzählung? | Das Plugin setzt für Listen einen Abstand davor und danach (wie für Absätze). Ob das stört, ist offen (R2) |

## 3. Wünsche (neue Funktionen)

| Nr. | Wunsch | Hinweis |
|---|---|---|
| W1 | Eingabemaske für Properties (Formular); daraus werden die Properties automatisch gesetzt | R1: Auslöser (Befehl oder automatisch) |
| W2 | Farbwähler in der Maske | Gehört zu W1 |
| W3 | Alle Properties sollen automatisch in Site und Seiten eingefüllt werden (per Befehl oder beim Anlegen/Verschieben in den Ordner) | R1 |
| W4 | Klare Unterscheidung bei den Properties, ob sie zu Share oder zu Upload gehören | In Maske und Anleitung nach Bereichen gruppieren |
| W5 | Breadcrumb-Navigation oben und unten; Navigation unten umordnen: Zurück, Übersicht, Weiter jeweils in eigener Zeile (Zeilenumbruch), Reihenfolge Zurück / Übersicht / Vorwärts | |
| W6 | Dateiauswahl per Picker: Finder-Picker (z. B. Favicon), Vault-Picker (z. B. Banner) | Gehört zu W1 |
| W7 | Freigaben (Shares) auch löschen können | Löschen auf dem Server; Entwurf wie beim Löschen der Site (Bestätigung, Sicherung) |
| W8 | Beim Sharen den Link immer gleich in die Zwischenablage kopieren | Teil von `share_url` (Go liegt vor) |
| W9 | Auslesen von Menü und Styles muss je nach System unterscheidbar sein: zuerst WordPress und Webbaukasten All-Inkl, später Webbaukasten IONOS und reines HTML | Heute fest auf den Webbaukasten eingestellt; funktioniert bei anderen Seiten nicht |
| W10 | Die gesamte Website importieren können | R6: Was soll importiert werden? |
| W11 | Spalten: z. B. drei Bilder nebeneinander mit Text darunter; nur Desktop, mobil untereinander | Syntax noch offen (R7). Früher als "nach hinten geschoben" notiert, jetzt wieder gewünscht |
| W12 | Property für einen "Sprung zum Anfang"-Button (z. B. `back_to_top`) | |
| W13 | Schriften pro Site und Seite (Q8) und Silbentrennung (Q7) | zu entscheiden |

## 4. Rückfragen an jj

Beantwortet (28.12.):
- R1: Properties setzen per Befehl mit Maske UND automatisch (jj: "was spricht gegen c?"). Vorgabe für die Umsetzung: automatisch nur fehlende Felder ergänzen, nie vorhandene Werte überschreiben; abschaltbar; erst Befehl und Maske, dann die Automatik.
- R2: Listenabstand wie in Obsidian.
- R3: Ausrichtung mittig/rechts: noch gar nicht gesetzt. Syntax muss erst entworfen werden.
- R4: Gemeint ist die Navigation des Plugins (`aip-nav`). Befund: Unterordner stehen im HTML, werden im Layout "bar" aber nur als Aufklapp-Fenster beim Darüberfahren gezeigt (mobil eingerückt). Rückfrage an jj, ob genau das gemeint ist.

Offen:
- R5: Schriften: welche Schriften, und aus Datei oder Systemschrift?
- R6: Website importieren: was genau (Seiten als Notizen, Menü, Styles)?
- R7: Spalten: gewünschte Schreibweise in Obsidian?

## 5. Entscheidung zum zweiten Menü (Plugin-Navigation), 28.12.

Befund: Mit einem einzigen Themenordner besteht das Menü aus einem Link. Der Entwurf kannte keine Blöcke und listete alle Ordner der Site zusammen. Hauptmenü und Plugin-Menü waren nie besprochen worden. Begriffe: jj nennt die ganze Webseite (vedantabus.de) Site/Website, das Plugin nennt den Ordner mit `_site.md` "Site". Namen wie Ressourcen/Lehrer sind nur Beispiele, das Werkzeug muss universell sein.

Gemeinsames Bild (von jj bestätigt, "ich glaube, das ist es jetzt"):
- Ein Ordner pro Webseite, darin beliebig viele Ordner, beliebig tief. Jeder Ordner hat eine `index.md`.
- Das zweite Menü zeigt den Ordner der obersten Ebene, in dem man gerade ist, mit seinen Unterordnern (nicht alle Ordner der Site gemischt).
- Einzelseiten im Menü optional, je Ordner in der Property der Indexseite, drei Stufen: nur Seiten / Seiten plus Unterordner / Seiten plus Unterordner mit deren Seiten.
- Die Property soll eine Auswahl mit den drei festen Werten sein, damit jj sie nicht nachschlagen muss (Auswahlliste in der Properties-Maske; Obsidian selbst kennt keinen Auswahltyp).
- Hauptmenü bleibt vom Webbaukasten kopiert. Noch kein Go zum Bauen.

## 6. Annahmen, die geklärt werden (28.12.)

Claude hat beim Strukturieren der Notizen Annahmen getroffen (Liste 1 bis 8 im Gespräch). Geklärt wird einzeln, jede Antwort wird hier festgehalten.

1. Properties automatisch eintragen (W1/W3), von jj entschieden: Es werden **alle** Properties eingetragen, die das Plugin kennt, bei Seiten, bei jeder `index.md` und in der `_site.md`. Bereits vorhandene Werte (z. B. `title`) werden nie überschrieben. Dazu ein **Befehl**, mit dem Projekte (Sites) ergänzt oder neu erstellt werden können. Auslöser: Befehl und automatisch (R1 "beides"). Leere Werte gelten im Plugin als nicht gesetzt (z. B. leeres `content_width` ergibt 720px).
   - Reihenfolge der Properties: **alphabetisch** (jj, 28.12.).
   - **Drei Befehle** (jj): (a) aktuelle Datei ergänzen (fehlende Properties, nichts überschreiben), (b) ganze Site ergänzen, (c) neues Projekt anlegen; "Projekt neu" legt auch gleich den ersten Themenordner mit `index.md` und allen Properties an. Bestehende Projekte sind egal, jj erstellt sie neu (also keine Migration nötig).
   - Vorsilbe `wp_` bei **allen** Plugin-Properties, auch `title`, `description` etc. (also `wp_title`, `wp_description`, `wp_site_name` …), damit jj sie zuordnen kann. Parallel vorhandene Felder wie `title` pflegt jj selbst mit. Kein Rückfall auf die alten Namen nötig, da bestehende Projekte neu erstellt werden.
2. **Share komplett zurückgestellt (jj, 28.12.):** Alles zu Share ruht: Namensschema der Share-Properties (Nr. 2), Freigaben löschen (Nr. 3), Share-Properties-Befehl, `share_url`/Zwischenablage (früheres Go gilt nicht mehr). Später gilt als Vorgabe: Share soll vereinfacht werden, Titel immer der Dateiname, `reading_time` entfällt beim Share. Hinweis jj: Claude hat zu viel ohne Abstimmung gebaut; Regel bleibt, vor dem Bauen jede Einzelheit zu klären.
   - Namensschema für Site/Index (Stand der Diskussion, nicht entschieden für Notizen): in `_site.md` und `index.md` keine Share/Upload-Kennzeichnung nötig.
   - **Ausdrücklich zurückgestellt, im Plan vermerkt (jj, 28.12.):** `share_url` in der Notiz und Link in die Zwischenablage (früheres Go aufgehoben, bis Share wieder aufgenommen wird).
   - **PDF** (jj): Behandlung muss bei Site-Uploads genauso funktionieren wie beim Share. `pdf_embed` bleibt vorerst. Idee für später: Obsidian-Schreibweise `![[x.pdf]]` (einbetten) vs. `[[x.pdf]]` (Link) entscheiden lassen; prüfen, was `![[x.pdf]]` heute tut.
3. **Freigaben löschen** (W7): ruht zusammen mit Share (jj, 28.12.), siehe Nr. 2.
4. **Mobile Seitenränder** (jj: "setz den Rand auf null", folgt der Hauptseite): Plugin-Rand `.aip-article{padding:0 1rem}` entfernt. Gerechnet aus der Hauptseiten-CSS: Hauptseite 8px (#wbk-content) + 8px (Text-Widget) = 16px; Plugin vorher 32px, jetzt 16px (Chromium-Messung bei 390px: Text beginnt bei 16px, kein seitliches Scrollen). Ändert sich der Rand im Webbaukasten, folgt das Plugin, weil es keinen eigenen Rand mehr setzt. Änderung in `src/site/pageChrome.ts`, `npm run check` grün (201 Tests), committet als `0d807af` auf `main`, nicht als eigene Version veröffentlicht (jj: "wir sammeln" für die nächste größere Version).
5. **Ausrichtung von Text und Bildern** (jj, 28.12.): Keine neue Schreibweise. jj setzt mittig/rechts per HTML in der Notiz (z. B. `## <center>TITEL</center>`), das Obsidian selbst korrekt anzeigt. Geprüft: Der Bereinigungsschritt des Plugins lässt `<center>`, `align="…"` und `style="text-align:…"` stehen (entfernt nur script, iframe, Ereignis-Attribute u. ä.); in Chromium (Hauptseiten-CSS, 390 und 1200 px) bleiben Überschrift, Bild, rechter Absatz und Style-Zentrierung wie gesetzt. Die bestehende Bild-Schreibweise `|mitte` bleibt (harmlos), Obsidian ignoriert sie. Ungeprüft: Bild als `![[x.png]]` innerhalb von HTML-Blöcken (Obsidian zeigt Wikilinks in Block-HTML evtl. nicht an). Hinweis: im Beispiel von jj fehlte der Schrägstrich im schließenden `</center>`.
6. **Silbentrennung** (jj, 28.12.): per CSS (`hyphens:auto`, Sprache aus `language`, Browser trennt selbst; keine Trennstellen im Text). Einstellbar auf jeder Ebene: Site, Ordner, Notiz (Notiz überschreibt Ordner überschreibt Site). Property-Name nach neuem Schema `wp_hyphenate`. Standardwert: **aus** (jj). Hauptseiten-CSS setzt `hyphens:manual` nur bei Formularen und Cookie-Hinweis, nicht im Textbereich (nur aus dem CSS gelesen, nicht im Browser geprüft). Noch nicht gebaut, wartet auf Go.
7. **Breadcrumbs** (jj, 28.12.): Brotkrumenleiste wie `Start › Thema › Seite` (Stationen als Links, aktuelle Seite nur Text, jede Ordnerebene eine Station). Option mit den Werten oben, unten, oben und unten; einstellbar auf jeder Ebene (Site, Ordner, Notiz). Standard (jj): **oben** (ohne Eintrag erscheint die Leiste oben). Erste Station (jj): "Start" führt auf die Startseite der Hauptseite, danach der Weg im Plugin (`Start › Thema › Seite`), "a reicht vorerst". Später möglich: Weg aus dem Hauptmenü des Webbaukastens (`Start › Ressourcen › Thema › Seite`), würde eine Angabe pro Themenordner brauchen. Vier Werte: aus, oben, unten, oben und unten (jj: ja, "aus" gibt es). Vererbung: Steht in der `_site.md` "aus", gilt das für alles darunter, solange der Eintrag leer ist (gilt sinngemäß für jede Ebene). Beim automatischen Ergänzen der Properties wird der Wert "oben" **nur in die `_site.md`** geschrieben (ein Schalter für die ganze Site); in Indexseiten und Notizen wird die Property leer eingetragen und erbt (jj: "du hast recht", geändert gegenüber der ersten Aussage, weil "oben" in jeder Indexseite das "aus" in der `_site.md` unwirksam gemacht hätte). Allgemeine Regel daraus: Standardwerte stehen beim Ergänzen nur in der `_site.md`, darunter bleiben die Zeilen leer.
8. **Zweites Menü, Inhalt je Ordner** (jj, 28.12., "ja, passt"): Property `wp_menu_content` in der `index.md`. Leer = nur Ordner (wie heute). `pages` = Ordner und Seiten des Ordners. `pages_folders` = zusätzlich die Unterordner (ohne deren Seiten). `pages_all` = alles, auch Seiten der Unterordner. Vererbung nach unten, Unterordner können überschreiben. Das Menü zeigt immer den Ordner der obersten Ebene, in dem man gerade ist.

Stand 28.12.2026: Annahmen Nr. 1 bis 8 sind geklärt; Share ruht (Nr. 2 und 3). Was noch offen ist, steht in `UEBERGABE.md` (Abschnitt "Was fehlt").
