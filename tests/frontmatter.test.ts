import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFrontmatter } from "../src/config/frontmatter";
import {
	parseArticleFrontmatter,
	parseSiteConfig,
} from "../src/config/siteConfig";

const yaml = (raw: string): Record<string, unknown> => {
	const out: Record<string, unknown> = {};
	for (const line of raw.split("\n")) {
		const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
		if (!m) {
			continue;
		}
		let v: unknown = m[2].trim().replace(/^["']|["']$/g, "");
		if (v === "true") {
			v = true;
		} else if (v === "false") {
			v = false;
		} else if (v !== "" && !Number.isNaN(Number(v))) {
			v = Number(v);
		}
		out[m[1]] = v;
	}
	return out;
};

test("parseFrontmatter: splits data and body", () => {
	const raw = "---\ntitle: Hallo\ndraft: false\n---\n\n# Hallo\n";
	const fm = parseFrontmatter(raw, yaml);
	assert.equal(fm.data.title, "Hallo");
	assert.match(fm.body, /^# Hallo/);
});

test("parseFrontmatter: no frontmatter returns body unchanged", () => {
	const fm = parseFrontmatter("Nur Text", yaml);
	assert.deepEqual(fm.data, {});
	assert.equal(fm.body, "Nur Text");
});

test("parseArticleFrontmatter: fields and defaults", () => {
	const fm = parseArticleFrontmatter(
		"---\ntitle: \"Teil 1\"\norder: 2\ndraft: false\ndescription: \"D\"\n---\nInhalt",
		yaml,
	);
	assert.equal(fm.title, "Teil 1");
	assert.equal(fm.order, 2);
	assert.equal(fm.draft, false);
	assert.equal(fm.description, "D");
	assert.equal(fm.body, "Inhalt");
	assert.equal(fm.snippetOnly, false);
});

test("parseSiteConfig: missing _site.md is a clear error", () => {
	assert.throws(
		() => parseSiteConfig("", "_WebPublish/sites/x", yaml),
		/_site.md fehlt/,
	);
});

test("parseSiteConfig: legal URL precedence (project wins over default)", () => {
	const cfg = parseSiteConfig(
		"---\nsite_name: S\nsite_id: s\npublic_base_url: \"https://x.example.com\"\nremote_path: \"/www/htdocs/a/x/\"\nimpressum_url: \"https://projekt.example/impressum\"\n---\n",
		"sites/s",
		yaml,
	);
	assert.equal(cfg.impressumUrl, "https://projekt.example/impressum");
	assert.equal(cfg.datenschutzUrl, "https://joaswerk.de");
	assert.equal(cfg.publicBaseUrl, "https://x.example.com/");
});
