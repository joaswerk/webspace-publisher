# Testplan Version 0.8.0 – Ordnerbaum, Indexseiten, Anleitung

Vorbereitung: `main.js`, `manifest.json`, `styles.css` aus `dist/`/Repo in den Plugin-Ordner kopieren, Obsidian neu laden (Cmd+R), Community-Plugins zeigt **0.8.0**. Die Properties aus 0.7.0 haben neue englische Namen (siehe README, Abschnitt 0.8.0): in `_site.md` ersetzen, z. B. `hauptseite` → `main_site`.

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Version 0.8.0 wird angezeigt | |
| [ ] | Befehl „Anleitung und Property-Beschreibungen aktualisieren“: Liste erscheint, nach Bestätigung gibt es `_WebPublish/Anleitung.md` und einen Property-Block unten in jeder `_site.md` | |
| [ ] | Text, den du in `_site.md` außerhalb der Markierungen schreibst, bleibt nach erneutem Aktualisieren erhalten | |
| [ ] | Neuen Ordner mit 2–3 Notizen (ohne index.md) in einen Site-Ordner ziehen: nach ein paar Sekunden erscheint die Meldung „Indexseiten angelegt“ und es gibt eine `index.md` (Titel aus dem Ordnernamen) | |
| [ ] | Ordner in einen bestehenden Ordner ziehen (Unterordner): er bekommt ebenfalls eine `index.md` | |
| [ ] | Ordner nur mit Bildern (keine Notizen) bekommt keine `index.md` | |
| [ ] | Ordner mit `%` am Anfang: keine `index.md`, nichts davon im Export | |
| [ ] | Rechtsklick auf einen Ordner ohne `index.md`: „Indexseite anlegen“ funktioniert; bestehende `index.md` wird nie überschrieben | |
| [ ] | Befehl „Fehlende Indexseiten anlegen“ zeigt die Liste und legt erst nach Bestätigung an | |
| [ ] | Einstellung „Indexseiten automatisch anlegen“ ausschalten: beim Hineinziehen passiert nichts mehr | |
| [ ] | Export der Site: Seiten liegen in verschachtelten Ordnern, Links zwischen den Seiten funktionieren | |
| [ ] | Exportbericht nennt neu angelegte Indexseiten | |
| [ ] | Navigation: Ordner als Menüpunkte, Unterordner als Untermenü, aktueller Ordner hervorgehoben | |
| [ ] | Navigation am Handy: aufklappbar („Navigation“), Untermenü eingerückt | |
| [ ] | `overview: false` in einer `index.md`: Ordner nur als Überschrift im Menü, keine Übersichtsseite, Artikel bleiben erreichbar | |
| [ ] | `nav_layout: "sidebar"` in `_site.md`: Seitenleiste links; in der `index.md` eines Ordners `nav_layout: "none"` überschreibt für diesen Ordner und darunter | |
| [ ] | Mit `main_site`: Hauptmenü von der Hauptseite, Ordnernavigation darunter, Breite stimmt | |
| [ ] | Übersichtsseite listet Artikel und Unterordner in der Reihenfolge `order`/Name | |
| [ ] | Exportieren „Aktuelle Serie“ innerhalb eines Unterordners exportiert genau diesen Ordner | |
| [ ] | Upload der Site funktioniert wie bisher (verschachtelte Ordner werden angelegt) | |
