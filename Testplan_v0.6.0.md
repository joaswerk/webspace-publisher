# Testplan Webspace Publisher v0.6.0 (Upload-Sicherheit)

Haken setzen, wenn bestanden. Rechts steht das Bemerkungsfeld.

## A. Installation

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | `main.js`, `manifest.json`, `styles.css` aus `dist/` in den Plugin-Ordner kopiert, Obsidian mit Cmd+R neu geladen | |
| [ ] | Version zeigt 0.6.0 | |

## B. Einrichtung

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Einstellungen → Upload (SFTP): Server, Benutzer, Port, Schlüsseldatei gesetzt | |
| [ ] | „Erlaubte Zielwurzeln“ eingetragen (z. B. `/www/htdocs/<account>/`) | |
| [ ] | `_site.md`: `remote_path` liegt unterhalb dieser Wurzel | |
| [ ] | Befehl „Server-Zielwurzel einrichten (Marker anlegen)“: Fenster mit Fingerprint erscheint | |
| [ ] | Fingerprint verglichen und bestätigt, Marker wird angelegt (Meldung) | |
| [ ] | Einstellungen zeigen unter „Bestätigte Server-Schlüssel“ den Eintrag | |

## C. Upload

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Site exportieren, hochladen: Vorschau zeigt alle Dateien als neu, Upload meldet „Fertig“ | |
| [ ] | Im Zielordner liegt `.publish-manifest.json` | |
| [ ] | Es liegen keine Dateien mit `.tmp-` im Namen auf dem Server | |
| [ ] | Zweiter Upload ohne Änderung: „Nichts zu übertragen“ | |
| [ ] | Notiz ändern, neu exportieren, hochladen: nur die geänderte Datei, Meldung nennt den Sicherungsordner | |
| [ ] | Sicherungsordner `~/.webspace-publisher/backups/…` enthält die alte Fassung | |
| [ ] | Share exportieren und „Share hochladen“: nur dessen Dateien in der Vorschau | |

## D. Wiederherstellen

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Befehl „Letzten Stand der aktuellen Site wiederherstellen“ listet die Sicherungen | |
| [ ] | Vorschau nennt die Dateien, nach Bestätigung ist die alte Fassung auf dem Server | |

## E. Sicherheit

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | `remote_path` außerhalb der Zielwurzel: Upload wird mit klarer Meldung abgelehnt | |
| [ ] | Zielwurzel ohne Marker (Marker auf dem Server umbenennen): Upload wird abgelehnt | |
| [ ] | Falscher Schlüsselpfad / falscher Benutzer: verständliche Meldung | |
| [ ] | `~/.webspace-publisher/publish.log` enthält je Upload eine Zeile | |
