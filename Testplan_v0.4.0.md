# Testplan Webspace Publisher v0.4.0

Haken setzen, wenn bestanden. Rechts steht jeweils das Bemerkungsfeld.
Ort der Dateien: Finder (Obsidian zeigt .html/.css nicht an).
Die Frontmatter-Schlüssel stehen oben in der Notiz zwischen `---`; Site-Schlüssel in `_site.md`.

## A. Installation

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | `main.js`, `manifest.json`, `styles.css` aus `dist/` in `<Vault>/.obsidian/plugins/webspace-publisher/` kopiert, Obsidian mit Cmd+R neu geladen | |
| [ ] | Einstellungen → Community-Plugins: Version zeigt 0.4.0 | |
| [ ] | Einstellungen des Plugins öffnen sich ohne Fehler | |

## B. Exportordner

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Einstellung „Exportziel“ steht auf Downloads (einmalig aus „Vault“ umgestellt) | |
| [ ] | Befehl „Struktur initialisieren“ legt `_WebPublish/` mit Beispiel an, nichts Vorhandenes wird überschrieben | |
| [ ] | Serie exportieren → Ordner `~/Downloads/WebPublish/<site>/` existiert mit .html-Dateien | |
| [ ] | Umstellen auf „Vault“: Export landet in `_WebPublish/_build/` | |
| [ ] | Umstellen auf „Eigener Ordner“ mit nicht vorhandenem Pfad: verständliche Fehlermeldung | |

## C. Bilder

Testnotiz mit diesen Zeilen (Bilder liegen im Vault):

```
![](bild.png)
![](<Ordner/Mein Bild.png>)
![Text](bild.png "Titel")
![[bild.png]]
```

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | `![](bild.png)` erscheint im exportierten HTML als Bild | |
| [ ] | `![](<Ordner/Mein Bild.png>)` (Leerzeichen, spitze Klammern) erscheint | |
| [ ] | `![Text](bild.png "Titel")` erscheint | |
| [ ] | `![[bild.png]]` erscheint | |
| [ ] | Bilddateien liegen in `assets/` mit Hash im Namen | |
| [ ] | HTML im Browser geöffnet (Doppelklick): alle Bilder sichtbar | |

## D. Audio, Video, Dateien

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | `![[ton.mp3]]` → Audio-Player im HTML, Datei in `assets/` | |
| [ ] | `[[ton.mp3]]` (Wikilink) → Link, Datei in `assets/` | |
| [ ] | `[Hören](ordner/ton.mp3)` → Link, Datei in `assets/` | |
| [ ] | Player spielt im Browser ab | |
| [ ] | PDF oder .docx per `[Text](datei.pdf)` verlinkt → Download-Link funktioniert | |
| [ ] | Normaler Link `[Seite](https://…)` bleibt unverändert | |

## E. Externe Bilder/Dateien (pro Site)

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Ohne Option: `![](https://…/x.png)` bleibt externe URL im HTML | |
| [ ] | `_site.md`: `export_external_assets: true`, erneut exportieren: Bild liegt in `assets/`, URL im HTML ersetzt | |
| [ ] | Link auf externe .mp3/.pdf wird ebenfalls geladen | |
| [ ] | Bericht listet „Extern geladene Dateien“ | |
| [ ] | Nicht erreichbare URL: Export läuft weiter, Original-URL bleibt, Warnung im Bericht | |
| [ ] | Link auf normale Webseite (HTML) wird nicht heruntergeladen | |

## F. Bericht

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Nach Export zeigt das Fenster „Bericht gespeichert: …“ | |
| [ ] | Datei existiert unter `_WebPublish/_reports/` im Vault | |
| [ ] | „Bericht öffnen“ öffnet die Datei | |
| [ ] | Einstellung „Bericht als Datei speichern“ aus → keine neue Datei | |

## G. Erreichbarkeit der Befehle

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Ribbon-Symbol (Wolke) in der linken Leiste vorhanden, Klick öffnet Menü | |
| [ ] | Menü: Serie/Site exportieren, Share, Snippet, Alle Sites, Freigaben, Struktur initialisieren funktionieren | |
| [ ] | Statusleiste „Publisher“ (Desktop) öffnet das Menü | |
| [ ] | Rechtsklick auf Notiz im Dateibaum zeigt Publisher-Einträge | |
| [ ] | Rechtsklick im Editor zeigt Publisher-Einträge | |

## H. Share (bisher ungetestet)

Basis-URL: Einstellungen → „Freigaben (Share)“ → „Share-Ziel: öffentliche Basis-URL“.

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Basis-URL eingetragen und gespeichert | |
| [ ] | Notiz → „Als Share exportieren“: Fenster zeigt Link | |
| [ ] | Ordner `shares/s/<Token>/index.html` mit eigener style.css und Assets existiert | |
| [ ] | Share-HTML im Browser geöffnet: Bilder und Audio funktionieren | |
| [ ] | Link kopieren funktioniert | |
| [ ] | Frontmatter `draft: true` → kein Share, verständliche Meldung | |
| [ ] | Naming-Modus „Dateiname“ in den Einstellungen: Link enthält Notizname | |
| [ ] | Gleicher Dateiname zweimal: Export bricht mit Meldung ab | |
| [ ] | „Freigaben anzeigen“ listet die Shares | |

## I. Snippet

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | „HTML-Snippet kopieren“ liefert Inhalt in der Zwischenablage | |
| [ ] | Snippet in eine HTML-Datei eingefügt: Darstellung korrekt, Bilder vorhanden | |
| [ ] | Frontmatter `snippet_only: true` wird respektiert | |

## J. Mobil (optional)

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Plugin lädt auf iPhone/iPad ohne Fehler | |
| [ ] | Serie exportieren: Ausgabe im Vault unter `_WebPublish/_build/` | |
| [ ] | Share und Snippet funktionieren | |
| [ ] | Kein Downloads-/Eigener-Ordner-Modus sichtbar (Hinweistext statt Auswahl) | |

## Gesamteindruck

| Erledigt | Frage | Bemerkung |
|---|---|---|
| [ ] | Hat etwas gehangen oder blieb ohne Meldung? | |
| [ ] | Gab es Fehlermeldungen? (Text hier einfügen) | |
