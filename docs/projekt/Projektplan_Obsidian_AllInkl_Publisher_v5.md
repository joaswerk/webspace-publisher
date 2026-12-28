# Projektplan v5: Obsidian → All-Inkl Static Publisher

**Stand:** 15.12.2026 · **Zielgruppe:** Implementierung durch eine beliebige KI oder Entwicklerin

## 1. Ziel, Umfang und Leitlinien

Ein Desktop-Plugin für Obsidian veröffentlicht ausdrücklich ausgewählte Vault-Inhalte als statische HTML-Seiten auf eigenem All-Inkl-Webspace. Es unterstützt vier Ausgaben: Serien unter einer bestehenden Baukasten-Website, vollständige Standalone-Sites (auch auf Subdomains), temporäre/gezielte Einzelnote-Freigaben und HTML-Fragmente zum Einfügen in das HTML-Element des Webbaukastens. Der Webbaukasten wird dadurch über separat gehostete Seiten und Copy-Paste-Fragmente ergänzt; das Plugin editiert nicht den Baukasten selbst. Nextcloud/Vault-Sync ist kein Hosting- oder Deploy-System.

**Prinzipien:**
- Nur explizit konfigurierte Sites/Serien und explizit freigegebene Notizen verlassen den Vault; Entwürfe und private Notizen bleiben privat.
- Markdown wird über Obsidians Renderer und Lifecycle gerendert, nicht über Pandoc. Tabellen, Callouts („Shoutouts“), Überschriften, Listen, Zitate, Code, Fußnoten und Bild-Einbettungen werden als statischer Momentzustand ausgegeben.
- Keine externen Cloud-Dienste, Tracker, Google Fonts oder Cookie-Banner-Abhängigkeiten. Lokale Schriften sind zulässig.
- Dynamische Bases-/Dataview-Ansichten sind keine interaktiven Datenbanken im statischen Export. Falls die Obsidian-Ansicht renderbar ist, ist sie höchstens eine Momentaufnahme; für verlässliche Ergebnisse Markdown-Tabellen oder generierte Listen nutzen. Terminlisten können deklarativ aus Frontmatter (`type: event`, `date`, `location` sowie Titel/Slug) erzeugt und als statische HTML-Tabelle und/oder JSON exportiert werden; keine Laufzeit-Datenbank oder dynamische Filterlogik publizieren.
- Vor Überschreiben/Löschen gibt es Vorschau und Bestätigung. Netzwerk-, Rendering- und Dateisystemlogik sind getrennte, testbare Module.

### Warum ein eigenes Plugin?

Im Gespräch wurden **Webpage HTML Export / Advanced HTML Export**, **Note publisher**, **One-Click Publish** und **SyncFTP** als Teil-Lösungen betrachtet. Webpage HTML Export ist als HTML-Export-Baustein bzw. Alternative mit anschließendem Deploy-Skript denkbar, deckt aber das projektspezifische `_site.md`-Menü, Seriennavigation, Share-Verwaltung und Manifest-sichere All-Inkl-Verwaltung nicht als integrierten Ablauf ab. Die anderen genannten Ansätze setzen auf andere Hosting-/Cloudmodelle oder sind Datei-Sync statt Seriengenerator. Ein eigenes, schlankes Plugin bündelt diese Anforderungen ohne Cloud-Zwischenschicht. Ein separates Export-Plugin plus Deploy-Skript bleibt eine mögliche, aber weniger integrierte Alternative.

## 2. Begriffe und Publikationsmodell

- **Site:** Projektordner unter `_WebPublish/sites/<site-id>/` mit `_site.md`; enthält eine oder mehrere Serien. Eine Site wird erkannt, wenn ein Unterordner mit `index.md` vorhanden ist. `_site.md` selbst ist Konfiguration und wird nie publiziert.
- **Serie:** Jeder erkannte Unterordner mit `index.md`; `index.md` wird als `index.html` ausgegeben, übrige Markdown-Notizen als Artikeldateien. `draft: true` schließt Notizen aus.
- **Standalone-Site:** Site mit eigenem Ziel (typischerweise Subdomain-Document-Root). Menülinks zu Startseite/Ressourcen sind optional.
- **Share:** Einzelnotiz als eigenständige, nicht indexierte Seite im konfigurierten Share-Ziel.
- **Snippet:** Nur Inhaltsfragment (kein `<!doctype>`, `<html>`, `<head>` oder `<body>`), optional mit CSS, zur manuellen Einfügung im Baukasten-HTML-Tool.

## 3. Verzeichnis- und Zielstruktur

### Vault / Plugin

```text
<Vault>/
├── _WebPublish/
│   ├── _templates/default/{template.html,style.css}
│   ├── _templates/snippet/snippet-wrapper.html      # optional
│   ├── sites/<site-id>/
│   │   ├── _site.md
│   │   ├── template/{template.html,style.css}       # optionales Projekt-Template
│   │   ├── reihe-a/index.md
│   │   └── reihe-a/01-einstieg.md
│   └── shared-notes/                                # lokale Metadaten/Anleitung, keine Vault-Notizen kopieren
└── .obsidian/plugins/allinkl-publisher/
    ├── manifest.json   # isDesktopOnly: true
    ├── main.js
    ├── styles.css      # Plugin-Oberfläche, nicht Site-CSS
    └── data.json       # Einstellungen/Profile; niemals Klartextpasswörter
```

**Build-Ausgabe:** Der Exportpfad ist optional über Plugin-Einstellung/Checkbox wählbar: Standard ist der Vault-Ordner `_WebPublish/_build/`; alternativ wird ein absoluter lokaler Ordner aus den Plugin-Einstellungen verwendet. Ist der ausgewählte externe Ordner nicht erreichbar oder nicht beschreibbar, bricht der Export mit Fehler ab; es gibt keinen stillen Fallback und insbesondere landen in diesem Fall keine Dateien im Vault. Build-Ausgabe nicht mit privaten Archiv-/Artefaktordnern vermischen. Lokale Deploy-Manifeste je Ziel getrennt ablegen. Share-Index: pro Freigabe eine eigene JSON-Datei im Plugin-Datenbereich, keine gemeinsam synchronisierte Sammeldatei, um Nextcloud-Konflikte zu vermeiden. Publish-Log sowie zeitgestempelte lokale Sicherungen ersetzter Remote-Dateien/Manifeste liegen außerhalb eines synchronisierten Vaults; Zugangsdaten liegen separat im OS-Schlüsselbund/bei SSH.

### All-Inkl-Webspace (Beispiel)

```text
/www/htdocs/<account>/
├── hauptdomain/wissen/<serie>/index.html
├── subdomain-site/                         # Document Root einer Standalone-Site
│   ├── index.html
│   ├── style.css
│   ├── sitemap.xml                         # sofern indexierbar
│   └── assets/
├── shared/                                 # separates Share-Ziel/Document Root
│   └── s/<token>/
│       ├── index.html
│       ├── .htaccess
│       └── assets/
└── .allinkl-publisher                     # Sicherheitsmarker, nur durch Setup angelegt
```

Jede Site hat genau **eine `style.css` am Site-Zielwurzelpfad**; alle Serienseiten dieser Site referenzieren sie mit passendem relativem Pfad. Keine konkurrierende CSS-Kopie je Serie. Shares sind getrennte Publikationsziele und erhalten ihre eigenen Assets sowie erforderliche Styles.

## 4. Konfiguration und Metadaten

### `_site.md` – Inhalte/URLs, kein Zugangsschlüssel

```yaml
---
site_name: "Einführungsprojekt"
site_id: "einfuehrung"
language: "de"
remote_host: "<All-Inkl-Servername, im KAS prüfen>"
remote_path: "/www/htdocs/<account>/<projekt-ziel>/"
public_base_url: "https://<projekt-domain>/<pfad>/"
domain_home_url: "https://<projekt-domain>/"
domain_home_label: "Startseite"
resource_url: "https://<projekt-domain>/ressourcen/"
resource_label: "Ressourcen"
show_series_index: true
series_index_label: "Serienübersicht"
impressum_url: "https://joaswerk.de"
datenschutz_url: "https://joaswerk.de"
robots: "index, follow"
template_dir: ""                 # optional; Reihenfolge siehe Templates
favicon: "assets/favicon.ico"     # optional, lokaler Assetpfad
include_meta_line: true
pdf_embed: false
indexed: true
---
```

Die Domain-, Zielordner- und URL-Werte gelten projektspezifisch und werden in `_site.md` gepflegt. `remote_host` ist nur der Serverhostname, kein Zugangsschlüssel; Benutzername, Passwort, Schlüssel, Port-/Authentifizierungsdaten und sonstige Zugangsdaten dürfen nicht in `_site.md` stehen. Verbindungsprofile und Geheimnisse bleiben in den Plugin-Einstellungen bzw. OS-Schlüsselbund/SSH-Agent. `remote_path` muss innerhalb des bei Setup markierten Bereichs und einer ausdrücklich freigegebenen Remote-Verzeichnis-Allowlist liegen. Notizen dürfen keinen freien Serverpfad vorgeben oder erweitern. `domain_home_url` und `resource_url` dürfen leer/fehlen; dann entfallen diese Menüpunkte (Standalone). `impressum_url` und `datenschutz_url` erben bei fehlendem/leerem Projektwert den jeweiligen Plugin-Standard `https://joaswerk.de`; ein gesetzter Projektwert hat Vorrang. Diese Werte sind für Menü/Footer-Ausgabe zu verwenden. Konfigurationsbereiche und Vorrangregeln sind in der Tabelle „Konfiguration: Ort und Vorrang“ unten festgelegt. Konfigurationsfehler, insbesondere fehlendes `_site.md`, ergeben eine verständliche Fehlermeldung mit betroffenem Ordner und Korrekturhinweis.

### Artikel-/Serien-Frontmatter

```yaml
---
title: "Teil 1: Der Einstieg"
description: "Zusammenfassung für Übersicht und Meta-Beschreibung"
order: 1
draft: false
slug: ""                 # optional; sonst aus Dateiname ableiten
updated: 2026-12-15      # optional; Stand-Datum, sonst Änderungsdatum
pdf_embed: false         # optionales Override der Site-Einstellung
snippet_only: false      # optional: nur für Snippet-Workflow vorgesehen
---
```

Reihenfolge: numerisches `order`, dann Dateiname; gleiche/fehlende Werte deterministisch alphabetisch. Slugs werden normalisiert und gegen Kollisionen geprüft. Bei jeder Kollision (auch nach Normalisierung) wird der Export vor dem Schreiben/Upload mit klarer Meldung zu den betroffenen Notizen abgebrochen; keine automatische Suffix-Vergabe. `updated` bestimmt die angezeigte Stand-Angabe; fallback ist die Dateizeit. Beschreibung wird für `<meta>` und Serienliste verwendet.

### Konfiguration: Ort und Vorrang

| Ort | Was dort lebt | Was dort nicht lebt |
|---|---|---|
| `_site.md` | Nicht geheime, projektspezifische Werte: `remote_host` (nur Hostname), `remote_path`, `public_base_url`, `domain_home_url`, `resource_url`, `impressum_url`, `datenschutz_url`, Labels, `robots`, `pdf_embed` und weitere Site-Optionen. Diese Projektkonfiguration wird mit dem Vault synchronisiert. | Passwörter, Benutzernamen, private Schlüssel, Tokens, Ports/Authentifizierungsdaten oder sonstige Zugangsdaten/Geheimnisse. |
| Plugin-Einstellungen / lokale `data.json` | Nicht geheime globale Defaults/Standardeinstellungen, Verbindungsprofile und Auth-Referenzen, Pfad zum privaten Schlüssel bzw. SSH-Agent-Referenz, lokaler Build-/Exportordner, Wahl zwischen Vault-Standard und benutzerdefiniertem Exportordner, Share-Link-Ziel, Standardwerte für Impressum/Datenschutz (`https://joaswerk.de`), Log-/Backup-Pfade und UI-Optionen. Lokal auf diesem Desktop, nicht als synchronisierte Projektkonfiguration. | Passwörter, Passphrasen, Tokens oder privater Schlüsselinhalt; `data.json`/lokale Einstellungen nicht in synchronisierte Vault-Bereiche legen. |
| OS-Schlüsselbund / Electron `safeStorage` und SSH-Schlüssel/Agent | Geheimnisse, Passwörter (falls nötig), private Schlüssel und geschützte Referenzen darauf. | Projektinhalte und öffentliche Site-Konfiguration. |

Vorrang bei überschreibbaren Inhaltseinstellungen: **Notiz/Seite (Frontmatter-Override) → Projekt (`_site.md`) → globaler Plugin-Standard**. Dies gilt ausdrücklich für `pdf_embed` und die Legal-URLs: ein gesetzter Projektwert für `impressum_url`/`datenschutz_url` hat Vorrang vor dem jeweiligen Plugin-Standard `https://joaswerk.de`; fehlt/ist er leer, gilt der Standard. Verbindungsgeheimnisse werden davon unabhängig ausschließlich aus OS-Schlüsselbund bzw. SSH-Schlüssel/Agent bezogen.

### Plugin-Einstellungen / Verbindungsprofile

Schema konzeptionell (exakte UI-Typen implementierungsabhängig):

```json
{
  "buildPathMode": "vault-default",
  "buildPath": "_WebPublish/_build/",
  "customBuildPath": "<optional absoluter lokaler Ordner>",
  "defaultTemplateDir": "_WebPublish/_templates/default",
  "defaultLegalUrls": {"impressum": "https://joaswerk.de", "datenschutz": "https://joaswerk.de"},
  "shareTarget": {"profile": "shares-sftp", "remotePath": "/www/htdocs/<account>/<share-ziel>/", "publicBaseUrl": "https://<share-domain>/"},
  "profiles": [{"name": "hauptdomain-sftp", "hostAlias": "all-inkl-production", "protocol": "sftp", "host": "<im-KAS-zu-prüfender-Hostname>", "port": 22, "username": "<lokal im Profil>", "sshKeyPath": "<lokaler Pfad>", "authRef": "OS-keychain-or-agent", "pinnedHostKeyFingerprint": "<durch Nutzer bestätigter SHA256-Fingerprint>"}],
  "shareTargetSelection": "plugin-settings",
  "shareExpiryCheckOnStart": true,
  "legalFooterEnabled": true
}
```

Keine Passwörter oder sonstigen Geheimnisse in Klartext in `data.json` oder im Vault. **SFTP ist Standard** (All-Inkl Premium); als konkrete Prüfaufgabe vor Implementierungs-/Deploytest im KAS kontrollieren, ob SSH-Zugang freigeschaltet ist. Ist SFTP nicht verfügbar, dient **FTPS als Ausweichlösung**; FTPS-Parameter sind im konkreten Zugang zu prüfen. Ausschließlich SFTP oder FTPS, niemals unverschlüsseltes FTP. Bevorzugt SFTP mit SSH-Schlüssel; Schlüsselpfad/Agent darf referenziert werden, privater Schlüsselinhalt wird nicht gespeichert. Falls Passwortauthentifizierung benötigt wird: nur über Electron `safeStorage`/OS-Schlüsselbund, sofern in der Plugin-Laufzeit verfügbar. Beim ersten SFTP-Kontakt wird der vom Server präsentierte SSH-Host-Key-Fingerprint angezeigt; die Nutzerin/der Nutzer muss ihn ausdrücklich bestätigen, bevor er lokal gepinnt (known-hosts/Pinning) und die Verbindung zugelassen wird. **Kein automatisches/blindes Akzeptieren** und keine Verbindung, falls Bestätigung ausbleibt. Bei jedem späteren Verbindungsaufbau muss der Host-Key gegen den gespeicherten Fingerprint geprüft werden; bei Abweichung/Mismatch sofort abbrechen, niemals automatisch neu vertrauen oder eine unsichere Umgehung anbieten. Beim ersten FTPS-Kontakt wird das präsentierte TLS-Zertifikat samt Fingerprint angezeigt; die Nutzerin/der Nutzer muss es ausdrücklich bestätigen, bevor Fingerprint und Hostname/Zertifikatskette als vertrauenswürdig gespeichert werden. Bei jeder Verbindung wird erneut geprüft; bei Fingerprint-Änderung, ungültiger/abgelaufener Zertifikatskette oder Hostnamenabweichung sofort abbrechen. Zertifikatsänderungen werden niemals automatisch akzeptiert und es gibt keinen unsicheren Fallback. Netzwerkfehler klar anzeigen.

`buildPathMode` ist in der Plugin-Oberfläche als Auswahl/Checkbox zwischen Standard im Vault (`_WebPublish/_build/`) und benutzerdefiniertem lokalem Ordner abzubilden. Bei ausgewähltem benutzerdefiniertem Pfad gilt: nicht erreichbar/nicht beschreibbar = Fehler und Exportabbruch, niemals ersatzweise Schreiben in den Vault. Das Share-Ziel und damit das öffentliche Link-Ziel für Einzelnotizen wird ausschließlich zentral in den Plugin-Einstellungen gewählt (Option A), nicht pro Notiz und nicht als Pflichtwert je `_site.md`; Einzelnotiz-Share-Befehle erzeugen Links auf dieses konfigurierte Ziel.

## 5. Rendering, Links und Assets

1. Frontmatter auslesen, Markdown-Inhalt rendern und eine `Component` laden. Obsidians `MarkdownRenderer.render(...)` asynchron abwarten; danach auf asynchrone Embeds sowie MathJax-/Mermaid-Abschluss warten bzw. deren Lifecycle/Ready-Signale berücksichtigen. Erst das fertige DOM auswerten und serialisieren; im `finally` die Component entladen. Keine sofortige DOM-Abfrage vor abgeschlossener Darstellung.
   Für Renderer-Plugins gilt: Mermaid-Diagramme und Mathematik/LaTeX (MathJax/KaTeX) werden, sofern zuverlässig verfügbar, beim Build in statisches SVG bzw. statisches HTML gerendert; wenn Rendering/Lifecycle nicht sicher abgeschlossen werden kann, wird dies im Vor-Export-Bericht mit betroffenen Fundstellen gewarnt. Dataview-Abfragen werden höchstens als statischer Snapshot des beim Export tatsächlich gerenderten Zustands ausgegeben, niemals als interaktive Datenbank oder mit Laufzeit-Abhängigkeit. Unbekannte Plugin-Codeblöcke werden, wenn ein geeigneter Renderer verfügbar ist, als statische Ausgabe exportiert; andernfalls werden sie als gewöhnlicher, escaped Plain-Codeblock ausgegeben und im Vor-Export-Bericht mit Sprachkennung/Fundstelle gewarnt. Kein Plugin-Inhalt darf stillschweigend entfallen. Umfang und genaue Unterstützung dieser Renderer hängen von der noch offenen Testmatrix der Renderer-Plug-ins (Abschnitt 15) ab; bis zur Festlegung ist jede nicht verlässlich renderbare Funktion als Warnung im Bericht kenntlich zu machen.
2. Wikilinks auf exportierte Notizen in relative `.html`-Links umwandeln. `[[Note|Text]]` verwendet ausschließlich `Text` als sichtbaren Linktext; `[[Note]]` zeigt den ermittelten Notiztitel. `[[Note#Heading|Text]]` verbindet beides: sichtbarer Alias plus Link auf den Abschnitt. Überschriftenanker `#Heading` werden anhand derselben dokumentierten Slug-Funktion wie exportierte Heading-IDs in stabile HTML-IDs normalisiert und in der Ziel-URL als `#slug` erhalten. Blockreferenzen `^id` verweisen nur dann auf `#^id`, wenn ein solches Blockelement mit stabiler ID tatsächlich im Export vorhanden ist; andernfalls wird die Referenz als einfacher, ungeklickter Text ausgegeben und im Bericht als nicht auflösbar erfasst. Transklusionen `![[Note]]` werden ausschließlich aus exportierten Notizen innerhalb des konkreten Site-/Serien-/Share-Umfangs eingebettet; liegt das Ziel außerhalb, wird kein Inhalt und kein privater Pfad ausgegeben (render nothing; optional nur die sichtbare Referenz als Plain Text), und der Vor-Export-Bericht nennt Quellnotiz/Fundstelle. Unaufgelöste oder mehrdeutige Ziele werden nicht geraten: als ungeklickter sichtbarer Text rendern und mit Fundstelle im Bericht aufführen. Dateinamen dürfen Leerzeichen und Umlaute enthalten. Für erzeugte HTML-Dateinamen werden Pfadsegmente URL-sicher percent-encoded; die logische Slug-Regel lautet: Unicode-Normalisierung NFC, Kleinschreibung, deutsche Umlaute `ä/ö/ü → ae/oe/ue`, `ß → ss`, Leerraumfolgen zu `-`, sonstige nicht alphanumerische Zeichen zu `-`, Mehrfach-Bindestriche zusammenziehen und Rand-Bindestriche entfernen; leeres Ergebnis ist ein Fehler. Dieselbe deterministische Unicode-/Slug-Normalisierung gilt für Dateinamen und Heading-Anker; Dateiendungen werden nur für Dateinamen ergänzt, Heading-IDs verwenden den slugifizierten Überschriftentext. Jede Kollision nach Normalisierung/Slugbildung (einschließlich Groß-/Kleinschreibung und Dateiendungen) bricht den Build vor Dateiänderung oder Upload ab und nennt alle kollidierenden Quellnotizen/Headings; es gibt keine automatische Suffix-Vergabe.
3. Transklusionen `![[Note]]` werden nur aufgelöst, wenn die Notiz innerhalb des jeweiligen Publikationsumfangs liegt. Außerhalb liegende Inhalte werden vollständig ausgelassen (niemals als Platzhalter mit Inhalt) und mit Fundstelle/Quelle in einem Vor-Export-Bericht als Warnung aufgeführt. Innerhalb des erlaubten Umfangs werden sie gemäß Renderer eingebettet.
4. Nur tatsächlich verwendete Bilder/Dateien exportieren, nie Vault-Quellpfade offenlegen. Assetnamen bereinigen (keine Pfadseparatoren/Traversal/Steuerzeichen); Assets mit Inhalts-Hash im Dateinamen (`name.<hash>.ext`) versehen, um gleiche Namen verschiedener Dateien sicher zu unterscheiden und Cache-Kollisionen zu vermeiden. Ein Asset-Manifest ordnet Quell-ID/Hash dem endgültigen Namen zu; Namenskollisionen werden deterministisch aufgelöst und geprüft. Relative Pfade für Stylesheet und Assets werden je Seite aus deren tatsächlicher Ausgabetiefe berechnet (einschließlich verschachtelter Serien, Standalone und Share); keine fest verdrahteten `../`-Annahmen.
5. EXIF-/GPS-Metadaten von Bildern vor Veröffentlichung entfernen; wenn Format/Verfahren nicht möglich ist, mindestens Warnung mit konkreter Datei ausgeben und Nutzerentscheidung vor Export einholen. Originale im Vault bleiben unverändert.
6. PDFs werden stets in das jeweilige `assets/` kopiert. Standard `pdf_embed: false`: mobilfreundlicher Öffnen-/Download-Link mit `target="_blank" rel="noopener"`. Nur bei explizitem `true` ein `<iframe>`/Viewer, mit Titel und Fallback-Link; mobile Unzuverlässigkeit kenntlich machen.
7. `SERIES_LIST` ist ein **Inhaltsmarker** im Text von `index.md`, kein Template-Platzhalter wie `{{TITLE}}` oder `{{CONTENT}}`. Er wird nach abgeschlossenem Rendering durch geordnete Links auf nicht-entworfene Artikel ersetzt. Fehlt der Marker im `index.md`, wird keine Liste ungefragt eingefügt. Template-Platzhalter gelten ausschließlich für das Template und werden separat gemäß Abschnitt 6 ersetzt.
8. Vorlagen-Platzhalter werden kontextgerecht HTML-escaped. Nur vom Renderer erzeugtes Content-Fragment wird als HTML eingesetzt; gerendertes Markdown bleibt dennoch nicht automatisch vertrauenswürdig. Rohes HTML in Markdown wird standardmäßig deaktiviert oder durch eine getestete Allowlist-Sanitization bereinigt; Skript-Elemente, Event-Handler (`on*`), `javascript:`-URLs, unsichere eingebettete Objekte und gefährliche SVG-Inhalte werden entfernt. Iframes und externe Bilder sind standardmäßig gesperrt; zulässige Ausnahmen müssen explizit konfigurierbar und vor dem Export in der Vorschau sichtbar sein. Diese Regeln gelten ebenso für Callouts, Snippets und gemeinsam verwendete Notizen/Transklusionen. Titel, Beschreibung, Labels und URLs werden kontextgerecht validiert/escaped. Keine globale naive Ersetzung, die Nutzereingaben als Markup interpretiert.

## 6. HTML-Template und Platzhaltervertrag

`{{...}}` bezeichnet Template-Platzhalter. Davon getrennt ist `SERIES_LIST` ein Inhaltsmarker, der nur im Inhalt des gerenderten `index.md` ausgewertet wird (siehe Abschnitt 5).

Vollständige Site-Seiten enthalten `<!doctype html>`, `<html lang="…">`, UTF-8, viewport, Title, Description, Robots, Canonical-URL, Open-Graph-Tags, Favicon-Link, Stylesheet, Hauptnavigation, Inhalt und Footer. Canonical/OG-Werte werden aus `public_base_url` plus Zielpfad gebildet. `sitemap.xml` nur für `indexed: true`-Sites mit indexierbaren öffentlichen Seiten; Drafts und Shares sind ausgeschlossen. `style.css` enthält responsive, eigenständige Lesestile für Tabellen, Bilder, Zitate, Code, Callouts und Navigation. Tabellen erhalten bei Bedarf einen horizontal scrollbar bedienbaren Wrapper; lange URLs/Wörter umbrechen, Codeblöcke sind mobil horizontal scrollbar, Bilder skalieren ohne Überlauf, Navigation und Pager umbrechen/stacken auf schmalen Viewports. Dies ist in schmalen Viewports manuell und automatisiert zu prüfen.

| Marker | Bedeutung / Einsatz |
|---|---|
| `{{TITLE}}` | Seitentitel; escaped |
| `{{DESCRIPTION}}` | Frontmatter-Beschreibung bzw. kurzer Auszug; escaped |
| `{{LANG}}` | Site-Sprache für `html lang` |
| `{{CANONICAL_URL}}` | kanonische öffentliche URL |
| `{{ROBOTS}}` | Site-Regel; Share immer `noindex, nofollow` |
| `{{OG_TITLE}}`, `{{OG_DESCRIPTION}}`, `{{OG_URL}}` | Open-Graph-Metadaten |
| `{{FAVICON_HREF}}`, `{{STYLESHEET_HREF}}` | relative Asset-/CSS-URLs |
| `{{MENU}}` | optionale Startseite/Ressourcen plus Serienübersicht |
| `{{META_INFO}}` | optional „Stand: … · ca. … Min. Lesezeit“ |
| `{{CONTENT}}` | gerendertes und nachbearbeitetes HTML-Fragment |
| `{{PREV_NEXT}}` | zurück / Serienübersicht / vor; bei Share leer |
| `{{FOOTER}}` | Impressum, Datenschutz und optionale Zusatzlinks |
| `{{SERIES_LIST}}` | nur im gerenderten `index.md`-Marker; nach Rendering ersetzen |

Die Designvorlage startet mit schlichtem, gut lesbarem, responsivem Lesestil; für den ersten Entwurf ist keine Referenzseite nötig. Eine Referenzseite kann später optional als manuelle Designanregung dienen: Containerbreite, Farben, Typografie und Struktur erfassen und eigenes HTML/CSS in `template.html`/`style.css` erstellen. Referenz-URLs sind kein Input zum Scrapen oder Übernehmen von Quellcode. **Kein HTML/CSS/JavaScript oder sonstiger Originalcode wird kopiert**; Rechte beachten. Keine externen Fonts laden; lokale Schriften optional beilegen.

**Template-Auflösung, exakt:** `template_dir` aus `_site.md` (falls gesetzt und gültig) → `template/` im Site-Projektordner → Plugin-Standard `_templates/default/`. Fehlende Projektdateien fallen gemäß dieser Reihenfolge zur nächsten Ebene zurück. Site-`style.css` wird einmal in den Site-Root gebaut. Snippet-CSS ist separat.

## 7. Einzelnotiz-Freigabe (Share-Link)

- Token kryptografisch sicher mit Node `crypto` erzeugen, mindestens **16 zufällige Zeichen** (aus ausreichendem Entropiealphabet); nach Erstellung je Notiz stabil halten. Neu-Export aktualisiert dieselbe URL; Token wird nicht aus Titel/Notizinhalt abgeleitet.
- Einzelnotiz-Linkziel (Protokoll/Verbindungsprofil, Remote-Zielpfad und öffentliche Basis-URL/Domain) wird zentral in den Plugin-Einstellungen festgelegt (Option A); nicht pro Notiz. Zielstruktur: `s/<token>/index.html` plus ausschließlich für diese Notiz benötigte `assets/`. Assets niemals zwischen Shares über einen gemeinsamen öffentlichen Pfad voraussetzen.
- `noindex,nofollow` im HTML; pro Share `.htaccess` mit `Options -Indexes` und `Header X-Robots-Tag "noindex, nofollow"`. All-Inkl/Apache-Unterstützung von `mod_headers` und `.htaccess` vor Ort testen; wenn nicht aktiv, muss der Plugin-Status warnen. `robots.txt` allein gilt nicht als Zugriffsschutz: Share-URL ist nicht authentifiziert, nur schwer erratbar.
- Alle öffentlichen Seiten, ausdrücklich auch Einzelnotiz-Shares, zeigen Impressum- und Datenschutzlinks im Footer. Die Standard-URLs für Impressum und Datenschutz sind in den Plugin-Einstellungen jeweils `https://joaswerk.de`; pro Projekt gesetzte `impressum_url`/`datenschutz_url` in `_site.md` haben Vorrang. Der Footer ist **standardmäßig EIN**; deaktivieren lässt er sich ausschließlich durch eine absichtliche, explizite Einstellung (global oder für die einzelne Freigabe), niemals aufgrund fehlender URLs oder stiller Defaults. Eine Deaktivierung sowie fehlende URLs werden in Vorschau und Exportbericht sichtbar kenntlich gemacht. Dieser Plan stellt keine Rechtsberatung dar und behauptet keine rechtliche Vollständigkeit.
- `expires_at` im Share-Metadatensatz ist optional und ausschließlich Ablaufmarker/Prüfdatum, keine automatische Löschanweisung. Abgelaufene Notizen werden in der Übersicht mit `expires_at`/Ablaufstatus sichtbar markiert. Nach Ablauf erfolgt das Löschen erst nach Vorschau und ausdrücklicher Bestätigung (Option B); nichts wird automatisch gelöscht. Ablauf führt nicht serverseitig aus, solange Obsidian nicht läuft. Keine Cronjob-Abhängigkeit.
- Pro Share ein eigenes lokales JSON im Plugin-Datenbereich mit Note-ID/Pfad, Token, URL, Erstell-/Änderungszeit, Ablaufdatum und Zielprofil. Datei atomar schreiben; nicht eine gemeinsam beschriebene `_shared-index.json` in Nextcloud-synchronisiertem Vault.

## 8. HTML-Snippet für den Webbaukasten

Befehl „HTML-Snippet kopieren“ rendert aktuelle Notiz als Fragment (keine vollständige HTML-Seite); kopiert in Zwischenablage. Klassen müssen eindeutig präfixiert sein (z. B. `.aip-snippet-*`), damit Baukasten-CSS nicht kollidiert. Wahlweise kompaktes Stylesheet im `<style>`-Block oder Inline-Styles; optionale Wrapper-Vorlage. Bilder/Dateien werden im Snippet über absolute öffentliche URLs (`public_base_url` + Assetpfad) oder einen ausdrücklich konfigurierten festen Baukastenpfad referenziert, nicht über relative Pfade, die vom Embed-Ort abhängen. Vor dem Kopieren fehlende öffentliche Asset-URL anzeigen. Snippet kann als alleiniger Workflow für `snippet_only: true` markierte Notizen dienen.

## 9. Deployment, Manifest und Server-Verwaltung

### Manifest / inkrementelle Synchronisierung

Pro Ziel gibt es lokal und serverseitig `.publish-manifest.json`. Je verwalteter Datei mindestens: relativer Zielpfad, Content-Hash (z. B. SHA-256), letzter erfolgreicher Upload-Zeitpunkt; Formatversion/Zielkennung ergänzen. Manifest ist Besitznachweis, keine vollständige Serverinventur fremder Dateien.

- Build/Dry-Run berechnet und zeigt vor jedem Publish-Durchlauf eine vollständige Differenz aus neuen, geänderten, unveränderten und veralteten (Draft geworden, umbenannt oder gelöscht) Dateien anhand des letzten Manifests. Export/Build löscht niemals Dateien automatisch; auch beim Sync werden veraltete Dateien erst nach eigener Vorschau und ausdrücklicher Bestätigung entfernt.
- Unveränderte Hashes nicht erneut übertragen. Geänderte/neue Dateien hochladen; veraltete vom Manifest verwaltete Dateien erst nach Vorschau und ausdrücklicher Bestätigung entfernen. Nach Erfolg Manifest lokal und remote aktualisieren.
- Vor dem Überschreiben einer Remote-Datei wird die tatsächlich betroffene Remote-Datei vorab heruntergeladen und in einem zeitgestempelten, pluginverwalteten `_backup/`-Bereich (lokal außerhalb des synchronisierten Vaults; optional zusätzlich als Remote-Kopie) gesichert; Sicherung und zugehöriges Manifest müssen erfolgreich sein, bevor Überschreiben beginnt. Ein Fehler darf den vorherigen Stand nicht verlieren. Ein Kommando **„Letzten Stand wiederherstellen“** zeigt Sicherungen, betroffene Dateien und Zielversion in einer Vorschau und stellt nach Bestätigung den ausgewählten Stand wieder her. Aufbewahrung konfigurierbar, Standard maximal 10 Publish-Stände je Ziel; bei Überschreitung werden ausschließlich älteste pluginverwaltete Sicherungen nach Vorschau/Protokollierung bereinigt, niemals die einzige aktuelle Rückfallkopie oder fremde Dateien.
- Upload atomar: erst temporärer, gleichnamiger `.tmp`-Pfad im selben Zielverzeichnis, dann Rename; bei Verbindungsabbruch temporäre Datei entfernen/als unvollständig behandeln, alte Zieldatei erhalten. Manifest zuletzt atomar ersetzen.
- Serveransicht darf fremde Baukasten-Dateien anzeigen, aber nie als löschbar markieren. Löschvorgänge sind ausschließlich auf konkrete Pfade des gültigen Manifests begrenzt; kein rekursives Löschen oder Wildcards. Löschvorschau/Dry-Run listet jeden vollständigen Zielpfad und Zweck; Löschen erfordert eine separate zweite Bestätigung unmittelbar vor Ausführung. Abbruch oder Dry-Run verändert nichts.

### Sicherheitsgrenzen

Vor jedem Deploy/Listing/Löschen `remote_path` normalisieren und gegen Traversal, Symlink-/Pfadwechsel und Zielwurzel validieren. Beim initialen Einrichten Nutzer-Zielwurzel festlegen und dort `.allinkl-publisher` erstellen. Ohne existierenden, lesbaren Marker an genau dieser Zielwurzel keine destruktive Operation; Zielpfad muss innerhalb der Marker-Wurzel und der konfigurierten Remote-Verzeichnis-Allowlist liegen. Marker nicht automatisch löschen. Datei-Uploads dürfen nur vom Build-Root aus erfolgen. SFTP-Aufrufe via `execFile("sftp", args, ...)` mit Argumentarray und Batch-Eingabe; niemals Shell-Konkatenation von Nutzereingaben. Batch-Kommandos sind nicht shell-escaped, sondern nach SFTP-Syntax sicher zu quoten/zu bauen. Dateinamen/Komponenten validieren: keine `/` oder `\`, `..` (Traversal-Komponenten), Steuer-/Zeilenumbruchzeichen oder Kommandoinjektion; kein aus Notizen gelieferter freier Remote-Pfad. Jede Remote-Operation bleibt innerhalb freigegebener Verzeichnisse.

## 10. Plugin-Kommandos und Fehlerbehandlung

- Struktur/Beispielprojekt initialisieren.
- „Letzten Stand wiederherstellen“: zeitgestempelte lokale Vorher-Versionen/Manifeste einsehen und einen ausgewählten Publish-Stand nach Vorschau und Bestätigung zurückspielen.
- Append-only Publish-Log außerhalb eines synchronisierten Vault-Bereichs (oder in einem ausdrücklich gitignored/lokalen Ordner) führen: je Publish Zeitstempel, betroffene Dateien und Ergebnis (Erfolg/Fehler/Abbruch) protokollieren. Jeder Logeintrag enthält Zeitstempel, Build-/Export-ID, Plugin-Version, Ergebnis (Erfolg/Fehler/Abbruch) und eine getrennte Dateiliste für neu, geändert und gelöscht (sowie optional unverändert/geplant); Logs enthalten keine Geheimnisse und bestehende Einträge werden nie überschrieben.
- Bei jedem Export/Publish eine eindeutige Build-/Export-ID (z. B. fortlaufende Nummer plus Zeitstempel) sowie Plugin-/Manifest-Schemaversion festhalten; Export-ID im lokalen Build-Metadatum, im Publish-Log und soweit sicher möglich im lokalen und Remote-Manifest speichern. So kann jede veröffentlichte Dateimenge einer konkreten Version zugeordnet werden.
- Aktuelle Serie lokal exportieren; aktuelle Site bzw. alle Sites lokal exportieren.
- Vor dem Veröffentlichen einen Exportbericht mit Ziel, Umfang, neuen/geänderten/unveränderten/veralteten Dateien, geplanten Löschungen, Warnungen und fehlenden Ressourcen anzeigen; Upload startet erst nach Bestätigung. Dry-Run zeigt dieselben Angaben, führt aber keine Änderungen aus. Löschungen benötigen zusätzlich die separate Bestätigung gemäß Abschnitt 9.
- Gewähltes Ziel synchronisieren; Share veröffentlichen/aktualisieren; Snippet kopieren.
- Serverdateien ansehen; nur manifestverwaltete Dateien nach Bestätigung löschen; abgelaufene Shares anzeigen und Löschung bestätigen.

Fehlermeldungen müssen Aktion, Ziel, Ursache und sichere nächste Schritte nennen. Explizit abzudecken und verständlich zu behandeln sind: fehlendes/ungültiges Template, fehlendes oder ungültiges `_site.md`, ungültige Metadaten, Netzwerkabbruch/unerreichbarer Host/Host-Key-/Auth-Fehler, fehlende lokale Datei, Berechtigungs-/Speicherfehler, Uploadabbruch/Teilupload, Clipboard-Berechtigung oder nicht verfügbare API sowie beschädigte/unlesbare Share-Metadaten bzw. `_shared-index.json` aus Altbeständen. Bei Netzwerkabbruch keinen Erfolg melden oder Manifest vorzeitig aktualisieren; Teiluploads bereinigen/als unvollständig kennzeichnen und Wiederaufnahme sicher ermöglichen. Fehlendes `_site.md` ist ein klarer Fehler, kein stiller Default. Uploads/Manifeste dürfen keine Teilergebnisse als vollständig publiziert ausweisen. Beschädigte Share-Daten nie still überschreiben oder zur Löschung verwenden; sichern und Nutzerentscheidung verlangen.

## 11. Modulstruktur für den Implementierer

```text
src/
├── main.ts                  # Plugin-Start, Kommandos, Lifecycle; Desktop-only
├── settings.ts              # Settings-UI, Verbindungsprofile, Validation
├── config/siteConfig.ts     # _site.md, Frontmatter und Schema/Defaults
├── discovery/siteScanner.ts # Sites/Serien, index.md-Erkennung, Drafts
├── render/obsidianRenderer.ts # MarkdownRenderer, Component, async completion
├── render/linkResolver.ts   # Wiki-Links, Anker, Scope-/Transklusionsregeln
├── render/placeholder.ts    # sicherer Marker-/Template-Austausch
├── assets/assetManager.ts   # Auflösung, Hashnamen, Sanitization, EXIF/GPS
├── templates/templateResolver.ts
├── export/siteBuilder.ts    # HTML, CSS, sitemap, canonical/OG
├── export/snippetBuilder.ts # Fragment, Präfix-CSS, absolute Asset-URLs
├── share/shareManager.ts   # Token, Metadaten je Share, expiry UX
├── deploy/protocol.ts       # Interface SFTP/FTPS
├── deploy/sftpClient.ts     # verschlüsselte Übertragung, atomare Rename-Operation
├── deploy/ftpsClient.ts     # FTPS, Zertifikatsprüfung
├── deploy/manifest.ts       # Diff, Hash, Ownership, atomare Speicherung
├── deploy/pathGuard.ts     # remote_path + Marker- und Allowlist-Validierung
├── security/htmlSanitizer.ts # Roh-HTML-/URL-/Embed-Sanitization
├── events/eventIndex.ts    # Event-Frontmatter -> statische Tabelle/JSON
├── ui/previewModal.ts       # Dry-Run/Warnliste/Bestätigung
└── ui/serverManager.ts      # Listing, manifest-filtered delete
```

`manifest.json` setzt ausdrücklich `isDesktopOnly: true`: Das Plugin läuft ausschließlich in Obsidian Desktop, da es Node-/Electron-APIs benötigt (insbesondere `child_process`/SFTP, Dateisystemzugriff außerhalb des Vaults sowie Zugriff auf OS-Schlüsselbund bzw. sichere Speicherreferenzen). Obsidian Mobile stellt die benötigten Node-APIs nicht bereit; daher wird das Plugin dort nicht geladen und Publishing ist auf Telefon/Tablet nicht verfügbar. Nextcloud-/Vault-Sync der Notizen auf Telefon oder Tablet zum Lesen/Bearbeiten ist weiterhin möglich; veröffentlichen lässt sich ausschließlich am Desktop. Export-/`_build`-Ausgaben sind gewöhnliche Dateien und können nach der Synchronisierung oder anderweitigen Übertragung auf Mobilgeräten angesehen werden. Die Datei `.obsidian/plugins/<id>/data.json` sollte von der Vault-Synchronisierung ausgeschlossen werden; jedenfalls dürfen Zugangsdaten, Auth-Referenzen, Host-Aliase und lokale Pfade nicht als synchronisierte Geheimnisse abgelegt werden. Konfiguration darf Obsidian Mobile nicht beschädigen oder dessen Einstellungen voraussetzen; keine Secrets in gemeinsam synchronisierten Daten. Der im Review vorliegende PDF-Code ist ein unzuverlässiger Prototyp (u. a. Syntaxfehler) und darf nicht als kopierbare oder produktive Implementierungsgrundlage gelten. Neuaufbau aus sauberer TypeScript-Quelle; CI/Release-Gate: reproduzierbarer Build, Lint, Typecheck und automatisierte Tests müssen erfolgreich sein. Erster stabiler Build soll als installierbares Plugin-Bundle ausgeliefert werden; Entwicklungs-Toolchain bleibt austauschbar.

### Automatisierte Tests und Qualitätsgate

Vor jedem Release müssen mindestens Unit-/Integrationstests für Slugs und Kollisionen (Abbruch/Fehlermeldung), Frontmatter und Schema, interne/externe Links und Anker, Assetauflösung/Hashnamen/Kollisionen/Metadaten, PDF-Link und Embed-Fallback, Callouts, Tabellen und responsive Wrapper, Draft-Filter, Snippets samt absoluter Asset-URLs/Sanitization, Uploadfehler/Teilupload/Manifest-Commit, Löschvorschau/zweite Bestätigung/Dry-Run sowie Sonderzeichen/Steuerzeichen/Traversal in Datei- und Remote-Namen bestehen. Ergänzend Build, Lint und Typecheck; UI-/End-to-End-Prüfungen für Template fehlt/ungültig, Netzwerk/Host nicht erreichbar, fehlende Dateien, Clipboard-Berechtigung und beschädigte Share-Index-Daten. Tests laufen gegen isolierte Fixtures/Mock-SFTP und dürfen keinen echten Remote-Inhalt löschen.

## 12. Phasen-Roadmap und Abnahmekriterien

### Phase 1 — Lokaler Export, ohne Netzwerk

Implementiere Konfiguration, Site-/Serien-Erkennung, Renderer samt Component-Lifecycle, schlichte Lesestil-Vorlage, Navigation, Assets/PDFs, Datenschutzwarnungen und Build-Ausgabe. Exportpfad wählbar: Standard `_WebPublish/_build/` im Vault oder benutzerdefinierter lokaler Ordner aus den Plugin-Einstellungen.

**Abnahme:** Test-Vault erzeugt reproduzierbare `index.html` und Kapiteldateien; Reihenfolge, Draft-Filter, Alias-Wikilinks/slugifizierte Anker und Vor/Zurück stimmen; `SERIES_LIST` nach Rendern eingesetzt; Tabellen/Callouts erscheinen; unpublizierte Links werden nicht 404; nicht freigegebene eingebettete Notizen werden ausgelassen und nur im Vor-Export-Bericht gewarnt; Assets kollidieren nicht und EXIF wird entfernt oder ausdrücklich beanstandet. Nicht erreichbarer benutzerdefinierter Exportordner ergibt Fehler und hinterlässt keine Exportdateien im Vault. Schlichte Vorlage funktioniert ohne Referenzseite; es gibt keine Ausgabe im privaten Artefaktordner.

### Phase 2 — Einzelnotiz-Share und Snippet

Sichere Tokens, zentrales Share-Linkziel in Plugin-Einstellungen (Option A), stabiler Share-Pfad und per-Share Metadaten, Share-Template/Assets, Noindex, Legal-Footer, Ablaufmarkierung in der Übersicht und HTML-Snippet-Export.

**Abnahme:** Token mindestens 16 zufällige Zeichen, stabil über Updates und für verschiedene Shares verschieden; Ausgabe unter `/s/<token>/index.html`; jedes Share autark; `expires_at` sichtbar; Ablauf schlägt ausschließlich eine bestätigungspflichtige Löschung vor; `Options -Indexes`/`X-Robots-Tag` geschrieben und Setupfähigkeit geprüft; Footer-Links verwenden Projektwerte mit Vorrang vor Plugin-Standard `https://joaswerk.de`; Snippet hat keine Dokument-Hülle, präfixierte Styles und absolute Asset-URLs.

### Phase 3 — SFTP-Upload (FTPS als Ausweichlösung) und Manifest

SFTP als Standardtransport konfigurieren (All-Inkl Premium); im KAS prüfen, ob SSH-Zugang freigeschaltet ist. Falls nicht nutzbar, FTPS als Ausweichlösung. Profile/Auth, Zielmarker, sichere Pfade, Vorschau, inkrementeller Upload, atomare Ersetzung und Manifest lokal/remote.

**Abnahme:** Neu/änderungsfrei/geändert/gelöscht korrekt erkannt; Upload-Abbruch lässt bestehende Datei intakt; alte Manifeste bleiben bis erfolgreichem Commit gültig; vorherige Remote-Stände sind lokal zeitgestempelt wiederherstellbar; Host-Key-Pinning und FTPS-Zertifikatsprüfung brechen bei Abweichungen ab; nur eigene manifestierte Dateien werden zur Löschung angeboten; Marker fehlt/falscher Pfad verhindert Destruktivaktionen; Klartextpasswort taucht nie in `data.json`, Logs oder UI-Fehlern auf.

### Phase 4 — Serververwaltung und bestätigtes Löschen

Remote-Listing mit Manifestbesitz, sichere Löschdialoge, abgelaufene Shares und kontrollierte Bereinigung.

**Abnahme:** fremde Dateien sind nicht löschbar; nur einzeln manifestierte Pfade werden nach expliziter Vorschau und Bestätigung gelöscht; Pfadmarker wird geprüft; abgelaufene Shares sind in der Übersicht markiert und werden nur nach separater ausdrücklicher Bestätigung gelöscht; Status und Fehler sind eindeutig, keine stillen Teilfehler.

## 13. Bedienungsablauf (Nutzer-Setup)

1. Im All-Inkl-KAS Subdomain-Document-Roots und benötigte Zielpfade festlegen; bei All-Inkl Premium im KAS prüfen, ob SSH-Zugang freigeschaltet ist (SFTP-Standard). Falls SFTP nicht verfügbar ist, FTPS als Ausweichlösung prüfen. Zugangsdaten sicher verwahren, nicht in Markdown.
2. `_WebPublish/` und Site-/Serienordner anlegen; pro Site `_site.md` mit `remote_host`, `remote_path`, `public_base_url`, `domain_home_url`, `resource_url`, `impressum_url` und `datenschutz_url`, pro Serie `index.md` und Kapitel mit Frontmatter pflegen. Legal-URLs können projektbezogen angepasst werden; Projektwert hat Vorrang vor Plugin-Standard `https://joaswerk.de`. Start mit schlichtem Lesestil, Referenzseite nicht nötig.
3. Exportpfad wählen: Standard `_WebPublish/_build/` im Vault oder einen lokalen Ordner in den Plugin-Einstellungen. Lokalen Export testen und Vorschau/Warnungen beheben. Bei unerreichbarem benutzerdefiniertem Ordner muss der Export fehlschlagen, ohne Dateien im Vault abzulegen. Erst danach Zielmarker initialisieren und Test-Deploy machen; URLs, Navigation, PDF-Verhalten, Snippet und Legal-Links im Browser prüfen. Einzelnotiz-Linkziel in den Plugin-Einstellungen setzen.
4. Manifest-/Serveransicht testen, einschließlich absichtlich geänderter und gelöschter Testdatei. Niemals einen kompletten bestehenden Baukastenordner als unkontrolliertes Löschziel konfigurieren.

## 14. Im früheren Plan fehlende bzw. nicht ausreichend festgelegte Anforderungen

Im Uploads-Ordner war kein früherer Ergebnisplan vorhanden; daher wurde die ältere Planfassung **im PDF-Transkript** mit den nun vorgegebenen Entscheidungen verglichen. Gegenüber dieser Fassung waren insbesondere nicht oder nicht verbindlich genug abgedeckt: sichere Zugangsspeicherung statt FTP-/Klartextoption; SFTP/FTPS-only und Tarifprüfung; Out-of-vault-Build; exakte Manifest-/Orphan- und Marker-Sicherheitsregeln; per-Share-Dateien statt synchronisiertem Sammelindex; kryptografische Mindestlänge/stabile Tokens plus Ablaufvorschlag beim Start; Datenschutz bei Cross-Scope-Transklusionen, Warnliste und EXIF/GPS; Asset-Hashnamen; asynchrones Rendering und Lifecycle; Escape-Regeln/Rendering-Reihenfolge für `SERIES_LIST`; konsistenter Site-Root für `style.css`; getrennte Konfiguration von Site-URLs und Verbindungsprofilen; Desktop-only; genaue Template-Reihenfolge; Share-Ziel in Settings; HTML-Metadaten/Sitemap; FTPS-Fehler- und atomare Uploadbehandlung; explizite Anforderungen an Impressum/Datenschutz für Shares; staged Roadmap mit messbaren Kriterien.

Im Transkript ebenfalls vorhanden und hier erhalten/klargestellt: Webpage HTML Export als Alternative; native Obsidian-Darstellung ohne Pandoc; Serien/Standalone-/Baukasten-Erweiterung/HTML-Tool; optionales Startseiten-/Ressourcenmenü; Impressum/Datenschutz im Footer; Tabellen/Callouts; dynamische Datenbankansichten nur als Momentaufnahme; Vor-/Zurück-Navigation, Beschreibung, Stand/Lesezeit, Drafts, Preview/Dry-run; PDF-Download-Link als mobilefreundlicher Standard mit optionalem `pdf_embed`; Vorlagen aus Referenz-URLs ohne wortgetreue Kopie; Snippet-Fragmente ohne Dokumentgerüst und mit absoluten Asset-URLs; gezielte Server-Löschverwaltung.

## 15. Offene Fragen für den Nutzer

Nach den eingearbeiteten Entscheidungen bleiben nur folgende konkrete Festlegungen offen:
1. Welche konkreten Zielpfade und Domains/Subdomains (einschließlich öffentlicher Basis-URLs, Site-Document-Roots sowie getrenntem Share-Ziel/Share-Domain) werden im KAS verwendet? Diese projektspezifischen Werte werden je Site in `_site.md` bzw. für Einzelnotiz-Shares zentral in den Plugin-Einstellungen eingetragen.
2. Welche konkrete Testmatrix aus Obsidian-Versionen und Renderer-Plug-ins (insbesondere Mermaid, MathJax/KaTeX, Dataview/Bases und weitere tatsächlich genutzte Renderer) soll als unterstützt gelten? Nicht verlässlich gerenderte Funktionen werden bis dahin im Vor-Export-Bericht gewarnt.

Bereits entschiedene Punkte sind keine offenen Fragen: schlichter Lesestil ohne erforderliche Referenzseite; Wahl des Exportpfads mit sicherem Abbruch bei nicht erreichbarem benutzerdefiniertem Ordner; Share-Linkziel in Plugin-Einstellungen (Option A); Ablaufmarkierung und Löschung erst nach Bestätigung (Option B); SFTP als Standard mit KAS-Prüfung der SSH-Freischaltung und FTPS als Ausweichlösung; `https://joaswerk.de` als Plugin-Standard für Impressum/Datenschutz mit Vorrang der Projektwerte in `_site.md`.

## 16. Änderungen gegenüber v2

- PDF-Code als fehlerhaften, nicht vertrauenswürdigen Prototyp markiert; sauberen TypeScript-Neuaufbau mit Build-, Lint-, Typecheck- und Test-Gate festgelegt.
- SFTP-Batch-Sicherheit, Dateinamenvalidierung und Remote-Verzeichnis-Allowlist präzisiert; Exportbericht, Dry-Run und zweistufige Löschfreigabe ergänzt.
- Sanitization-Regeln, Event-Frontmatter-Export, responsive Sonderfälle, Pfadtiefen, Asset-Manifest und umfassende Test-/Fehlerfälle ergänzt.
- Slug-Kollisionen führen nun zum Exportabbruch; Export löscht nie automatisch; Share-Ablauf ist ausdrücklich nur ein Marker.
- Referenzseiten sind nur manuelle Designanregung; kein Kopieren von Code.


## 17. Änderungen gegenüber v3

- Sichere Erstbestätigung und Pinning von SSH-Host-Key und FTPS-Zertifikat; Abbruch bei Änderungen oder Prüfungsfehlern.
- Share-Footer mit Impressum/Datenschutz standardmäßig aktiv, nur explizit abschaltbar; Hinweis: keine Rechtsberatung.
- Wikilink-Aliase, Heading-/Blockanker, scope-sichere Transklusionen sowie Unicode-/Slug- und Kollisionsregeln präzisiert.
- Mermaid/LaTeX und unbekannte Plugin-Blöcke mit statischem Rendering bzw. Code-Fallback und Warnungen; konkrete Plugin-Testmatrix als offene Frage.
- Zeitgestempelte Rücksicherungen und „Letzten Stand wiederherstellen“; Append-only Publish-Log mit Dateiaktionen, Ergebnis, Plugin-/Build-Version.
- Desktop-only samt Mobile-/Nextcloud-Abgrenzung, `isDesktopOnly: true` und Hinweis zum Ausschluss von `data.json` aus der Synchronisierung.
- Konfigurationstabelle und Vorrang Notiz → Projekt → global ergänzt; `SERIES_LIST` klar von Template-Platzhaltern getrennt.
- Referenzseiten neutral als eigene oder ausdrücklich erlaubte Referenzen formuliert; Beispieldomain ist `example.com`.

## 18. Änderungen gegenüber v4

- Projektspezifische Domain-/Zielwerte in `_site.md` festgelegt: `remote_host`, `remote_path`, `public_base_url`, `domain_home_url`, `resource_url`, `impressum_url` und `datenschutz_url`; keine Zugangsdaten in dieser Datei.
- Einzelnotiz-Linkziel zentral in den Plugin-Einstellungen festgelegt (Option A).
- Startdesign als schlichter Lesestil ohne notwendige Referenzseite beschlossen; Referenzseite bleibt später optional.
- Lokalen Exportpfad als wählbare Einstellung/Checkbox konkretisiert: Standard `_WebPublish/_build/` oder lokaler Plugin-Pfad; bei Nichterreichbarkeit Fehler, kein Fallback und keine Vault-Ausgabe.
- SFTP als Standard (All-Inkl Premium) mit konkreter KAS-Prüfung der SSH-Freischaltung festgelegt; FTPS als Ausweichlösung.
- `expires_at` wird in der Übersicht markiert; abgelaufene Shares werden ausschließlich nach ausdrücklicher Bestätigung gelöscht (Option B).
- Impressum und Datenschutz erhalten `https://joaswerk.de` als Plugin-Standard; projektspezifische Werte in `_site.md` haben Vorrang.
- Roadmap auf vier Etappen geordnet: (1) lokaler Export, (2) Einzelnotiz plus Snippet, (3) SFTP-Upload, (4) Serververwaltung/Löschen.
- Offene Fragen auf konkrete Zielpfade/Subdomains und Renderer-Plug-in-Testmatrix reduziert.
