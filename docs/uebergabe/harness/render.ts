import { buildSite } from "/home/claude/webspace-publisher/src/export/siteBuilder";
import { MemIO, MemTarget, yaml } from "/home/claude/webspace-publisher/tests/fixtures";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "fs";
import { DEFAULT_TEMPLATE_HTML, DEFAULT_STYLE_CSS } from "/home/claude/webspace-publisher/src/defaultTemplate";

const ATT = "/mnt/user-data/attachments/2dc1e471-619b-5a74-8506-3f0b10247b91/";
const real = readFileSync(ATT + readdirSync(ATT).find((f) => f.startsWith("9e9e87ab"))!, "utf8");
const mainCss = readFileSync(ATT + "5a67b862-attachment.txt", "utf8");
const V = "?v=1797564713";
const FILES: Record<string,string> = {
  "https://vedantabus.de/": real,
  ["https://vedantabus.de/font.css" + V]: "",
  ["https://vedantabus.de/vars.css" + V]: "",
  ["https://vedantabus.de/main.css" + V]: mainCss,
  ["https://vedantabus.de/animations.css" + V]: "",
};
const BASE = "_WebPublish/sites/vedantabus.de";
const io = new MemIO();
io.files.set(BASE + "/_site.md", '---\nsite_name: "V"\nsite_id: "v"\npublic_base_url: "https://texte.vedantabus.de/"\nremote_path: "/x/"\nmain_site: "https://vedantabus.de/"\ncss_mode: "copy"\n---\n');
io.files.set(BASE + "/vedanta-lehre/index.md", "---\ntitle: Vedanta-Lehre\n---\n\nSERIES_LIST\n");
io.files.set(BASE + "/vedanta-lehre/a.md", "---\ntitle: Teil A\norder: 1\n---\n\n# Hauptüberschrift\n\nErster Absatz mit Text.\n\nZweiter Absatz mit Text.\n\n## Zwischenüberschrift\n\nText danach.\n\n\nNach zwei Leerzeilen.\n\n- Punkt eins\n- Punkt zwei\n\n![[bild.png|mitte|200]]\n\nSchluss.\n\n<div class=\"callout\" data-callout=\"note\"><div class=\"callout-title\"><div class=\"callout-title-inner\">Hinweis</div></div><div class=\"callout-content\"><p>Calloutext</p></div></div>\n\n---\n\nNach Linie.\n");
io.files.set(BASE + "/vedanta-lehre/b.md", "---\ntitle: Teil B\norder: 2\n---\n\nText B\n");
io.files.set(BASE + "/vedanta-lehre/unter/index.md", "---\ntitle: Unterthema\n---\n\nSERIES_LIST\n");
io.files.set(BASE + "/vedanta-lehre/unter/x.md", "---\ntitle: Unterseite X\n---\n\nText X\n");
io.files.set(BASE + "/thema-4/index.md", "---\ntitle: Thema 4\n---\n\nSERIES_LIST\n");
io.files.set(BASE + "/thema-4/c.md", "---\ntitle: C\n---\n\nText C\n");
io.files.set("_WebPublish/_templates/default/template.html", DEFAULT_TEMPLATE_HTML);
io.files.set("_WebPublish/_templates/default/style.css", DEFAULT_STYLE_CSS);
const png = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
io.files.set("bild.png", png);
const mini = (md: string) => md.split(/\n\n+/).map((b) => {
  b = b.trim(); if (!b) return "";
  if (/^<div/.test(b)) return b;
  const h = b.match(/^(#{1,6}) (.*)$/); if (h) return "<h" + h[1].length + ">" + h[2] + "</h" + h[1].length + ">";
  if (/^- /m.test(b)) return "<ul>" + b.split("\n").map((l) => "<li>" + l.slice(2) + "</li>").join("") + "</ul>";
  if (b.startsWith("<img")) return "<p>" + b + "</p>";
  return "<p>" + b + "</p>";
}).join("\n");
(async () => {
  const out = new MemTarget();
  const site = {
    sitePath: BASE, id: "v", siteConfigPath: BASE + "/_site.md",
    series: [
      { seriesPath: BASE + "/vedanta-lehre", name: "vedanta-lehre", indexPath: BASE + "/vedanta-lehre/index.md", hasIndexFile: true, parentPath: null },
      { seriesPath: BASE + "/vedanta-lehre/unter", name: "unter", indexPath: BASE + "/vedanta-lehre/unter/index.md", hasIndexFile: true, parentPath: BASE + "/vedanta-lehre" },
      { seriesPath: BASE + "/thema-4", name: "thema-4", indexPath: BASE + "/thema-4/index.md", hasIndexFile: true, parentPath: null },
    ],
  } as any;
  const report = await buildSite({ site, markdownFiles: [...io.files.keys()].filter((p) => p.endsWith(".md")), allFiles: [...io.files.keys()] } as any, io, out,
    { render: async (md: string) => mini(md) } as any,
    { parseYaml: yaml, legalDefaults: { impressum: "https://x", datenschutz: "https://x" }, externalFetcher: { fetch: async (u: string) => { if (FILES[u] === undefined) throw new Error("404 " + u); return { bytes: new TextEncoder().encode(FILES[u]), contentType: "" }; } } } as any);
  console.log("warnings:", JSON.stringify(report.warnings.map((w: any) => w.message).slice(0, 6)));
  const dir = "out";
  for (const [p, c] of out.files) {
    const full = dir + "/" + p; mkdirSync(full.replace(/\/[^/]*$/, ""), { recursive: true });
    writeFileSync(full, typeof c === "string" ? c : Buffer.from(c as Uint8Array));
  }
  console.log([...out.files.keys()].join("\n"));
})();
