# Testplan Webspace Publisher v0.5.0 (Upload, Menüs)

Haken setzen, wenn bestanden. Rechts steht das Bemerkungsfeld.

## A. Installation

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | `main.js`, `manifest.json`, `styles.css` aus `dist/` in den Plugin-Ordner kopiert, Obsidian mit Cmd+R neu geladen | |
| [ ] | Version zeigt 0.5.0 | |

## B. Menüs

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Rechtsklick auf eine Notiz in einer Site: ein Eintrag „Webspace Publisher“, der sich ausklappt | |
| [ ] | Rechtsklick auf einen Site-Ordner: Site exportieren, Site hochladen | |
| [ ] | Rechtsklick auf einen Serien-Ordner: Serie exportieren, Site exportieren, Site hochladen | |
| [ ] | Rechtsklick auf `_WebPublish/sites`: Alle Sites exportieren | |
| [ ] | Notiz mit `draft: true`: kein Share und kein Snippet im Menü | |
| [ ] | Notiz außerhalb einer Site: nur Share und Snippet | |

## C. Ordner-Auswahl

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Exportpfad-Modus „Benutzerdefinierter Ordner“: Button „Auswählen…“ öffnet den Finder | |
| [ ] | Gewählter Ordner steht danach im Pfadfeld | |

## D. SFTP einrichten (Schritt für Schritt, ich begleite dich)

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | SSH-Schlüssel im KAS angelegt bzw. öffentlicher Schlüssel hinterlegt | |
| [ ] | Einstellungen → Upload (SFTP): Server, Benutzer, Port, Schlüsseldatei eingetragen (Schlüssel per „Auswählen…“) | |
| [ ] | `_site.md`: `remote_path` ist der Zielordner auf dem Server (beginnt mit `/`) | |

## E. Upload der Site

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Site exportieren, dann „Site hochladen“: Vorschau zeigt alle Dateien als neu | |
| [ ] | Ohne Bestätigung wird nichts übertragen (Fenster schließen) | |
| [ ] | Bestätigen: „Fertig“, Dateien liegen auf dem Server | |
| [ ] | Seite im Browser unter der öffentlichen Adresse aufrufbar, Bilder sichtbar | |
| [ ] | Zweiter Upload ohne Änderung: alles „unverändert“, Button „Nichts zu übertragen“ | |
| [ ] | Notiz ändern, neu exportieren, hochladen: nur die geänderte Datei wird übertragen | |
| [ ] | Bericht liegt unter `_WebPublish/_reports/` | |

## F. Upload der Freigaben

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Einstellungen → Freigaben: Remote-Pfad gesetzt | |
| [ ] | Notiz als Share exportieren, dann „Jetzt hochladen (SFTP)“ im Fenster oder Befehl „Share der aktuellen Notiz hochladen“ | |
| [ ] | Vorschau zeigt nur die Dateien dieses einen Shares (index.html, style.css, .htaccess, ggf. assets) | |
| [ ] | Share-Link im Browser öffnet die Seite | |

## G. Fehlerfälle

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Falscher Schlüsselpfad: verständliche Meldung | |
| [ ] | Falscher Benutzer: Meldung „Anmeldung abgelehnt“ | |
| [ ] | Nach einem Fehler: kein Haken im Manifest, nächster Versuch überträgt wieder alles | |
