# Testplan Version 0.7.0 – Anschluss an die Hauptwebsite

Vorbereitung: `main.js`, `manifest.json`, `styles.css` aus `dist/`/Repo in den Plugin-Ordner kopieren, Obsidian neu laden (Cmd+R), unter Community-Plugins muss **0.7.0** stehen.
In `_WebPublish/sites/<site>/_site.md` eintragen: `hauptseite: "https://vedantabus.de/"` (bzw. deine Hauptseite).

| Erledigt | Test | Bemerkung |
|---|---|---|
| [ ] | Version 0.7.0 wird angezeigt | |
| [ ] | Export der Site läuft ohne Fehlermeldung; im Bericht keine unerwartete Warnung | |
| [ ] | Exportierte Seite im Browser öffnen: Menü sieht aus wie auf der Hauptseite | |
| [ ] | Untermenüs öffnen sich am Desktop (Hover) | |
| [ ] | Menüpunkte führen auf die Hauptseite (absolute Links), externe Links funktionieren | |
| [ ] | Aktiver Menüpunkt/Bereich ist markiert (falls die Site unter einem Menüpunkt liegt) | |
| [ ] | Inhaltsbreite entspricht der Hauptseite (nicht schmaler/breiter) | |
| [ ] | Footer entspricht dem Footer der Hauptseite (Impressum/Datenschutz) | |
| [ ] | Schriften entsprechen der Hauptseite; im Browser (Netzwerk-Ansicht) keine Anfragen an fremde Hosts | |
| [ ] | **Handy** (oder schmales Browserfenster): Menü-Schalter (☰) erscheint, Menü klappt auf/zu | |
| [ ] | Handy: Untermenü öffnet beim ersten Tippen, zweites Tippen folgt dem Link | |
| [ ] | Ohne JavaScript (im Browser abschalten): Menü bleibt als Linkliste benutzbar | |
| [ ] | `css_modus: "kopie"`: im Export gibt es `site-css/` mit CSS und `fonts/`; Seite sieht gleich aus | |
| [ ] | Hauptseite offline/falsche URL: Export läuft weiter, Warnung im Bericht (Cache bzw. „ohne Menü“) | |
| [ ] | `inhalt_breite: "900px"` verändert die Breite; Eintrag entfernen → wieder Breite der Hauptseite | |
| [ ] | `banner: "bilder/…"` mit `banner_breite: voll` zeigt das Banner über die ganze Breite unter dem Menü | |
| [ ] | `banner_breite: inhalt` zeigt das Banner in Inhaltsbreite | |
| [ ] | `hintergrund_farbe` und `hintergrund_bild` wirken; Seite überschreibt Site | |
| [ ] | Lesezeit ist standardmäßig aus; `lesezeit: true` zeigt sie | |
| [ ] | `> [!bild-text]` zeigt Bild links, Text rechts; `\|rechts` tauscht; mobil untereinander | |
| [ ] | `![](bild.png)[Link](https://…)` ohne Leerzeichen ergibt ein anklickbares Bild | |
| [ ] | Share und Snippet funktionieren weiter wie vorher | |
| [ ] | Upload der Site funktioniert (`site-css/` wird mit hochgeladen) | |
