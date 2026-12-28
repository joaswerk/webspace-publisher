# Prüfplan Version 0.8.2 (Layout)

Stand: 26.12.2026. Jede Zeile: Haken setzen (☐ wird ☑) und bei Abweichung eine Bemerkung eintragen.
Testseite: eine Notiz der Site `vedantabus.de`, im Browser unter `texte.vedantabus.de`.

## A. Vorbereitung

| Nr. | Prüfpunkt | Erwartung | Haken | Bemerkung |
|---|---|---|---|---|
| A1 | `git pull` im Repo | Version in `manifest.json` ist 0.8.2 | ☐ | |
| A2 | Dateien `main.js`, `manifest.json`, `styles.css` aus `dist/` ins Plugin-Verzeichnis des Vaults kopiert | Alle drei Dateien überschrieben | ☐ | |
| A3 | Obsidian mit Cmd+Q beendet und neu gestartet | Unter Einstellungen → Community-Plugins steht Version 0.8.2 | ☐ | |
| A4 | Testnotiz vorbereiten: Überschrift, zwei Absätze, Zwischenüberschrift, Liste, zwei Leerzeilen vor einem Absatz, ein Bild | Notiz liegt im Site-Ordner | ☐ | |
| A5 | In der `_site.md` steht kein `content_width` (oder bewusst ein Wert) | Standard 720 px gilt | ☐ | |
| A6 | Befehl "Aktuelle Site lokal exportieren" | Bericht ohne Fehler, Warnungen gelesen | ☐ | |
| A7 | Befehl "Aktuelle Site hochladen (SFTP)" | Vorschau erscheint, Upload ohne Fehlermeldung (kein `spawn`-Fehler) | ☐ | |
| A8 | Seite im Browser mit Strg/Cmd+Shift+R neu laden | Neue Version sichtbar, kein alter Zwischenspeicher | ☐ | |

## B. Desktop (Browserfenster etwa 1200 px breit oder größer)

| Nr. | Prüfpunkt | Erwartung | Haken | Bemerkung |
|---|---|---|---|---|
| B1 | Hauptmenü oben | Gleiche Einträge, Schrift und Farbe wie auf `vedantabus.de` | ☐ | |
| B2 | Schriftstärke des Menüs im Vergleich zur Hauptseite (beide Fenster nebeneinander) | Gleich kräftig, nicht feiner | ☐ | |
| B3 | Maus über "Ressourcen" | Untermenü klappt auf, Pfeil sichtbar, sieht aus wie auf der Hauptseite | ☐ | |
| B4 | Tastatur: Tab zu einem Menüpunkt mit Untermenü, dann Esc | Untermenü öffnet beim Fokus, Esc schließt | ☐ | |
| B5 | Aktive Seite im Menü | Passender Eintrag ist unterstrichen wie auf der Hauptseite | ☐ | |
| B6 | Menü bleibt beim Scrollen oben stehen | Wie auf der Hauptseite | ☐ | |
| B7 | Der Seitenanfang liegt unter dem Menü | Nichts (Überschrift, Navigationsleiste, Rücksprung-Link) ist vom Menü halb verdeckt | ☐ | |
| B8 | Textbreite | Textspalte etwa 720 px breit, mittig | ☐ | |
| B9 | Browserfenster verbreitern und verkleinern | Text bleibt 720 px, Menü folgt der Fensterbreite, keine Seitwärts-Scrollleiste | ☐ | |
| B10 | Footer | Sichtbar, Hintergrund und Abstand wie auf der Hauptseite, Impressum und Datenschutz lesbar | ☐ | |

## C. Text und Abstände

| Nr. | Prüfpunkt | Erwartung | Haken | Bemerkung |
|---|---|---|---|---|
| C1 | Überschrift zum folgenden Text | Sichtbarer Abstand, Überschrift klebt nicht am Text | ☐ | |
| C2 | Absatz zu Absatz | Sichtbarer Abstand | ☐ | |
| C3 | Zwischenüberschrift | Mehr Abstand davor als danach | ☐ | |
| C4 | Aufzählung | Punkte eingerückt, Abstand davor und danach | ☐ | |
| C5 | Zwei Leerzeilen vor einem Absatz (in der Notiz) | Ein zusätzlicher Zeilenabstand auf der Seite | ☐ | |
| C6 | Drei oder vier Leerzeilen | Entsprechend mehr Abstand (je zusätzliche Leerzeile eine Zeilenhöhe) | ☐ | |
| C7 | Leerzeilen in einem Codeblock | Bleiben unverändert | ☐ | |
| C8 | Leerzeilen zwischen zwei Listenpunkten | Kein zusätzlicher Abstand | ☐ | |
| C9 | Schriftart des Fließtexts im Vergleich zu einer Textseite der Hauptseite | Gleiche Schrift und Größe | ☐ | |
| C10 | Links im Text | Gleiche Farbe und Gestaltung wie auf der Hauptseite | ☐ | |
| C11 | Text im Handyformat (siehe D) | Linksbündig, nicht zentriert | ☐ | |

## D. Handy (echtes Handy oder Browserfenster auf etwa 390 px Breite)

| Nr. | Prüfpunkt | Erwartung | Haken | Bemerkung |
|---|---|---|---|---|
| D1 | Menüknopf (drei Striche) | Links oben, wie auf der Hauptseite | ☐ | |
| D2 | Tippen auf den Knopf | Menü gleitet von links ein, Knopf wird zum Kreuz | ☐ | |
| D3 | Tippen auf den Pfeil bei "Ressourcen" | Untermenü klappt auf, Pfeil dreht sich | ☐ | |
| D4 | Tippen auf einen Menüeintrag | Seite wird geöffnet | ☐ | |
| D5 | Nochmal auf das Kreuz tippen | Menü schließt | ☐ | |
| D6 | Die Plugin-Navigation ("Navigation" über dem Text) | Springt nicht mit dem Menü auf und liegt nicht hinter dem Menü | ☐ | |
| D7 | Seite waagerecht wischen | Kein Seitwärts-Scrollen | ☐ | |
| D8 | Seitenanfang | Nichts vom Menüknopf verdeckt | ☐ | |
| D9 | Gerät drehen (Querformat) | Menü und Text bleiben benutzbar | ☐ | |
| D10 | Footer | Sichtbar und lesbar | ☐ | |

## E. Bilder

| Nr. | Prüfpunkt | Erwartung | Haken | Bemerkung |
|---|---|---|---|---|
| E1 | `![[bild.png]]` ohne Zusatz | Bild wie bisher, linksbündig | ☐ | |
| E2 | `![[bild.png\|mitte]]` | Bild mittig | ☐ | |
| E3 | `![[bild.png\|rechts]]` | Bild rechtsbündig | ☐ | |
| E4 | `![[bild.png\|links]]` | Bild linksbündig | ☐ | |
| E5 | `![[bild.png\|mitte\|300]]` | Mittig und 300 px breit | ☐ | |
| E6 | `![[bild.png\|Ein Foto]]` | Alt-Text "Ein Foto", keine Ausrichtung | ☐ | |
| E7 | Bild auf dem Handy | Bild bleibt im Bildschirm, wird nicht abgeschnitten | ☐ | |

## F. Navigation und andere Seiten (nichts Altes kaputt)

| Nr. | Prüfpunkt | Erwartung | Haken | Bemerkung |
|---|---|---|---|---|
| F1 | Navigationsleiste des Plugins (Themen unter dem Hauptmenü) | Sichtbar, ohne Einrückung, Links funktionieren | ☐ | |
| F2 | Zurück/Weiter-Links unten und der Link "Serienübersicht" | Funktionieren, stehen im Text, nicht unter dem Menü | ☐ | |
| F3 | Der Rücksprung oben auf der Seite, den du zuvor halb verdeckt gesehen hast | Vollständig sichtbar. Falls er noch fehlt: Text des Links und Stelle in die Bemerkung | ☐ | |
| F4 | Indexseite eines Themas (`.../vedanta-lehre/`) | Liste der Unterthemen und Notizen | ☐ | |
| F5 | Share einer Notiz erzeugen und aufrufen | Seite lesbar, Abstände vorhanden, Bildausrichtung wirkt | ☐ | |
| F6 | Notiz mit Tabelle, Zitat und Callout | Sieht ordentlich aus, Tabelle läuft nicht aus dem Bild | ☐ | |
| F7 | Zweite Site oder Seite ohne `main_site` (falls vorhanden) | Weiterhin lesbar mit einfachem Standardlayout | ☐ | |

## G. Abschluss

| Nr. | Prüfpunkt | Erwartung | Haken | Bemerkung |
|---|---|---|---|---|
| G1 | Obsidian-Konsole (Strg/Cmd+Shift+I) beim Export | Keine roten Fehler vom Plugin | ☐ | |
| G2 | Browser-Konsole auf der Seite (F12) | Keine roten Fehler der Menü-Skripts | ☐ | |
| G3 | Zweiter Upload ohne Änderung | "0 neu, 0 geändert", alles übersprungen | ☐ | |
| G4 | Alle Abweichungen aus den Bemerkungen an Claude geschickt | Fehlerliste vollständig | ☐ | |
