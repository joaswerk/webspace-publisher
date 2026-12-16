# Testplan Webspace Publisher v0.2.0 (Phase 1 + 2, lokal)

Gilt für den Branch `feature/phase-2-share-snippet`. Getestet wird in einem Obsidian-Vault, ohne Netzwerk und ohne Upload.
Bitte nach jedem Test `OK` oder `FEHLER` eintragen und bei Fehlern kurz notieren, was passiert ist (Text der Meldung, Konsole mit `Strg+Umschalt+I`).

## 0. Vorbereitung

- [ ] `dist/main.js`, `dist/manifest.json`, `dist/styles.css` von GitHub (Branch `feature/phase-2-share-snippet`) holen
- [ ] Nach `<Vault>/.obsidian/plugins/webspace-publisher/` kopieren (Ordnername genau so)
- [ ] Obsidian neu laden, Plugin unter „Community-Plugins“ aktivieren
- [ ] In den Plugin-Einstellungen steht die Version 0.2.0
- [ ] Besser einen Test-Vault oder eine Kopie nehmen, nicht den Haupt-Vault

## 1. Grundfunktion (Phase 1)

| Nr | Test | Erwartung | Ergebnis |
|----|------|-----------|----------|
| 1.1 | Befehl „Struktur/Beispielprojekt initialisieren“ | Meldung, Ordner `_WebPublish/` mit `_templates/default`, `sites/beispiel` | |
| 1.2 | Befehl nochmal ausführen | Nichts wird überschrieben | |
| 1.3 | Beispielartikel öffnen, „Aktuelle Serie lokal exportieren“ | Exportbericht, Dateien unter `_WebPublish/_build/beispiel/…` (Vault-Ordner im Dateiexplorer ggf. einblenden) | |
| 1.4 | Exportierte `index.html` im Browser öffnen (Datei per Doppelklick im Dateisystem) | Seite mit Menü, Inhalt, Stylesheet sichtbar | |
| 1.5 | „Aktuelle Site lokal exportieren“ und „Alle Sites lokal exportieren“ | Beide laufen ohne Fehler | |
| 1.6 | Einen Artikel mit `draft: true` anlegen, exportieren | Erscheint nicht im Export, steht im Bericht unter „Entwürfe“ | |
| 1.7 | Artikel mit Bild `![[bild.png]]` und Markdown-Bild `![](bild.png)` | Bilder erscheinen im Browser, Dateiname `name.<8 Zeichen>.png` | |
| 1.8 | Artikel mit Tabelle, Callout, Code-Block, Formel (`$x^2$`) | Alles sichtbar und lesbar formatiert | |
| 1.9 | Wikilink auf existierende und nicht existierende Notiz | Existierende: Link; fehlende: Text plus Warnung im Bericht | |
| 1.10 | Exportordner in den Einstellungen auf „Benutzerdefiniert“ mit gültigem Ordner | Export landet dort | |
| 1.11 | Benutzerdefinierten Pfad auf einen nicht vorhandenen/gesperrten Ordner setzen | Fehlermeldung, KEIN Export in den Vault | |

## 2. Bild-Metadaten

| Nr | Test | Erwartung | Ergebnis |
|----|------|-----------|----------|
| 2.1 | JPEG mit GPS-Daten (Handyfoto) einbinden, exportieren | Exportierte Datei hat keine EXIF/GPS-Daten (z. B. Rechtsklick > Eigenschaften > Details oder exiftool) | |
| 2.2 | PNG und WebP einbinden | Export ok | |
| 2.3 | TIFF einbinden | Bild wird NICHT exportiert, Warnung im Bericht | |
| 2.4 | Einstellung „nicht entfernbare Metadaten trotzdem exportieren“ an, 2.3 wiederholen | Bild wird exportiert, Warnung nennt „trotzdem“ | |

## 3. Share (Phase 2)

Vorab in den Einstellungen: Share-Ziel, öffentliche Basis-URL z. B. `https://share.example.com/`.

| Nr | Test | Erwartung | Ergebnis |
|----|------|-----------|----------|
| 3.1 | Notiz (außerhalb von `_WebPublish`) öffnen, Befehl „Aktuelle Notiz als Share exportieren (lokal)“ | Fenster „Freigabe erstellt“ mit Link `…/s/<Token>/index.html` | |
| 3.2 | Ordner `_WebPublish/_build/shares/s/<Token>/` prüfen | `index.html`, `style.css`, `.htaccess`, bei Bildern `assets/` | |
| 3.3 | `.htaccess` öffnen | Enthält `Options -Indexes` und `Header set X-Robots-Tag "noindex, nofollow"` | |
| 3.4 | `index.html` im Browser öffnen | Notiz lesbar, KEINE Navigation, Bilder sichtbar (Pfad `assets/…`) | |
| 3.5 | Quelltext von `index.html` | `noindex, nofollow` im robots-Meta | |
| 3.6 | Notiz ändern, Share erneut exportieren | Fenster „Freigabe aktualisiert“, GLEICHER Token | |
| 3.7 | Zweite Notiz teilen | Anderer Token, eigener Ordner | |
| 3.8 | Token prüfen | 20 Zeichen, nicht aus Titel oder Inhalt ableitbar | |
| 3.9 | Share-Basis-URL in den Einstellungen leeren, Share versuchen | Verständliche Fehlermeldung, nichts geschrieben | |
| 3.10 | Notiz mit `draft: true` teilen | Ablehnung mit Meldung | |
| 3.11 | Notiz mit `[[Andere Notiz]]` teilen | Im Share nur Text, kein Link; ggf. Hinweis | |
| 3.12 | Notiz mit `![[Andere Notiz]]` (Einbettung) teilen | Nichts ausgegeben, Warnung im Bericht | |
| 3.13 | Footer: standardmäßig Impressum/Datenschutz sichtbar | Beide Links im Footer | |
| 3.14 | Frontmatter `legal_footer: false` setzen, teilen | Footer weg, Bericht nennt „ABGESCHALTET“ mit Grund | |
| 3.15 | Globalen Footer-Schalter ausschalten, teilen | Wie 3.14, Grund „globale Einstellung“ | |
| 3.16 | Notiz in einer Site (`_WebPublish/sites/beispiel/…`) mit `impressum_url` in `_site.md` teilen | Footer nutzt die URL aus `_site.md` | |

## 4. Ablauf und Übersicht

| Nr | Test | Erwartung | Ergebnis |
|----|------|-----------|----------|
| 4.1 | Frontmatter `expires_at: 2099-12-31`, teilen | Fenster zeigt Ablauf-Marke | |
| 4.2 | Befehl „Freigaben anzeigen“ | Liste mit URL, Token, Datum, „Läuft ab: …“ | |
| 4.3 | `expires_at: 2020-01-01`, erneut teilen, „Freigaben anzeigen“ | Eintrag rot „ABGELAUFEN“, nichts wird gelöscht | |
| 4.4 | Obsidian neu laden | Hinweis „… Freigabe(n) sind abgelaufen“ | |
| 4.5 | Einstellung „Ablaufprüfung beim Start“ aus, neu laden | Kein Hinweis | |
| 4.6 | Zeitraum: `expires_at: <heute>` | Gilt bis Tagesende (UTC) noch als aktiv | |
| 4.7 | Share-JSON in `.obsidian/plugins/webspace-publisher/shares/<id>.json` absichtlich kaputt machen (z. B. `{` einfügen), „Freigaben anzeigen“ | Eintrag unter „Beschädigte Einträge“, Kopie `….corrupt-…` angelegt, Original unverändert | |
| 4.8 | Dieselbe Notiz erneut teilen | Fehlermeldung (beschädigte Metadaten), KEIN neuer Token | |
| 4.9 | Kaputte Datei von Hand reparieren oder löschen, erneut teilen | Funktioniert wieder | |
| 4.10 | Notiz umbenennen, teilen | Neuer Token (bekannte Grenze, Share-ID hängt am Pfad) | |

## 5. Snippet

| Nr | Test | Erwartung | Ergebnis |
|----|------|-----------|----------|
| 5.1 | Notiz nur mit Text, Befehl „HTML-Snippet der aktuellen Notiz kopieren“ | Meldung „Snippet kopiert“ | |
| 5.2 | Zwischenablage in einen Texteditor einfügen | Beginnt mit `<style>` und `<div class="aip-snippet-root">`, kein `<html>`, `<head>`, `<body>`, kein `<!doctype>` | |
| 5.3 | Alle `class="…"` ansehen | Jede Klasse beginnt mit `aip-snippet-` | |
| 5.4 | Datei `_WebPublish/_build/snippets/<name>.html` | Vorhanden, gleicher Inhalt | |
| 5.5 | Notiz mit Bild, aber ohne Asset-URL und außerhalb einer Site | Fehlermeldung zur fehlenden Asset-URL, nichts kopiert | |
| 5.6 | Einstellung „Snippet-Asset-Basis-URL“ = `https://example.com/img/`, erneut | Bild-URLs im Snippet beginnen mit `https://example.com/img/`; Bilddatei unter `snippets/assets/` | |
| 5.7 | Notiz innerhalb einer Site mit `public_base_url`, Asset-URL leer | URL = `<public_base_url>assets/…`; Bild unter `<site-id>/assets/` | |
| 5.8 | Basis-URL `../bilder/` eintragen | Fehler, keine absolute http(s)-URL | |
| 5.9 | Snippet-Stil in den Einstellungen aus | Kein `<style>`-Block | |
| 5.10 | Snippet in eine einfache HTML-Testseite einfügen und im Browser öffnen | Darstellung ok, Seitenstil wird nicht verändert | |
| 5.11 | Notiz mit `snippet_only: true`, Site exportieren | Notiz erscheint nicht als Seite, steht im Bericht unter „Nur für Snippets“ | |
| 5.12 | Wrapper `_WebPublish/_templates/snippet/snippet-wrapper.html` ohne `{{CONTENT}}` anlegen | Fehlermeldung | |
| 5.13 | Wrapper mit `<html>` darin | Fehlermeldung (kein Dokumentgerüst) | |

## 6. Einstellungen

| Nr | Test | Erwartung | Ergebnis |
|----|------|-----------|----------|
| 6.1 | Alle neuen Einstellungen ändern, Obsidian neu laden | Werte bleiben erhalten | |
| 6.2 | „Standards zurücksetzen“ | Alle Felder inkl. Share-Ziel und Schalter wieder Standard | |

## 7. Sicherheit (Stichproben)

| Nr | Test | Erwartung | Ergebnis |
|----|------|-----------|----------|
| 7.1 | Notiz mit `<script>alert(1)</script>` und `<a href="javascript:alert(1)">x</a>` exportieren/teilen | Im Ergebnis weder Skript noch `javascript:` | |
| 7.2 | SVG mit `<script>` einbinden | Skript entfernt, Warnung „aktive Inhalte“ | |
| 7.3 | In Share-/Export-HTML nach `app://`, `file://`, `C:\`, Vault-Pfaden suchen | Keine lokalen Pfade im Export | |
| 7.4 | Exportordner durchsuchen | Nur erwartete Dateien (kein `_site.md`, keine Rohnotizen) | |

## 8. Bekannte Grenzen (kein Fehler, nur zur Kenntnis)

- Share-Links sind noch nicht erreichbar, Upload folgt in Phase 3
- Ob `.htaccess` auf dem Server wirkt, ist erst beim Upload prüfbar
- Wikilinks auf andere Notizen werden in Shares/Snippets Text
- Blockreferenzen `[[Notiz#^id]]` werden Text mit Warnung
- Terminlisten, Löschen auf dem Server und SFTP fehlen

## Ergebnis

- Datum / Obsidian-Version / Betriebssystem:
- Anzahl OK / FEHLER:
- Auffälligkeiten:
