import { test } from "node:test";
import assert from "node:assert/strict";
import { scanSites } from "../src/discovery/siteScanner";

const md = (...files: string[]) => ({ listMarkdownFiles: () => files });

test("scanSites: detects site with _site.md and series", () => {
	const { sites } = scanSites(
		md(
			"_WebPublish/sites/einfuehrung/_site.md",
			"_WebPublish/sites/einfuehrung/reihe-a/index.md",
			"_WebPublish/sites/einfuehrung/reihe-a/01-einstieg.md",
			"private-notiz.md",
		),
	);
	assert.equal(sites.length, 1);
	assert.equal(sites[0].id, "einfuehrung");
	assert.equal(sites[0].series.length, 1);
	assert.equal(sites[0].series[0].name, "reihe-a");
});

test("scanSites: site folder with series but without _site.md is a clear error", () => {
	assert.throws(
		() =>
			scanSites(
				md("_WebPublish/sites/ohne-config/reihe-a/index.md"),
			),
		/_site\.md fehlt/,
	);
});

test("scanSites: site folder with _site.md but without series is an error", () => {
	assert.throws(
		() => scanSites(md("_WebPublish/sites/leer/_site.md")),
		/enthält keinen Unterordner mit Notizen/,
	);
});

test("scanSites: no sites at all is an error", () => {
	assert.throws(() => scanSites(md("notizen.md")), /Keine Sites gefunden/);
});
