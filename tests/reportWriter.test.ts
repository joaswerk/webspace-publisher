import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSiteReport, reportFileName } from "../src/report/reportWriter";
import { BuildReport } from "../src/export/siteBuilder";
import { mergeSettings } from "../src/settings";

test("Berichtsdateiname: Zeitstempel und sicherer Name", () => {
	const d = new Date(2026, 11, 17, 14, 5, 9);
	assert.equal(reportFileName(d, 'Export der Serie "Über uns/Teil 1"'), "2026-12-17_14-05-09_export-der-serie-ueber-uns-teil-1.md");
	assert.equal(reportFileName(d, "???"), "2026-12-17_14-05-09.md");
});

test("Site-Bericht als Markdown enthält Warnungen, externe Dateien und Dateiliste", () => {
	const r = {
		siteId: "s",
		written: ["s/a.html"],
		warnings: [{ sourcePath: "a.md", message: "Problem" }],
		excludedDrafts: ["d.md"],
		excludedSnippetOnly: [],
		externalAssets: [{ url: "https://x/y.png", file: "y.1.png" }],
		assets: [],
		series: [],
		templateHtmlOrigin: "-",
		templateStyleOrigin: "-",
	} as unknown as BuildReport;
	const md = formatSiteReport(r, "/tmp/out", "Export", new Date(2026, 0, 1));
	assert.match(md, /^# Export/);
	assert.match(md, /- a\.md: Problem/);
	assert.match(md, /https:\/\/x\/y\.png -> y\.1\.png/);
	assert.match(md, /- s\/a\.html/);
	assert.match(md, /Ausgeschlossene Entwürfe/);
});

test("Einstellungen: alter Vault-Standard wird einmalig zu Downloads, eigene Wahl bleibt", () => {
	assert.equal(mergeSettings({ buildPathMode: "vault-default" }).buildPathMode, "downloads");
	assert.equal(mergeSettings({ buildPathMode: "vault-default", settingsVersion: 2 }).buildPathMode, "vault-default");
	assert.equal(mergeSettings({ buildPathMode: "custom" }).buildPathMode, "custom");
	assert.equal(mergeSettings(null).buildPathMode, "downloads");
	assert.equal(mergeSettings({ buildPathMode: "unsinn" }).buildPathMode, "downloads");
	assert.equal(mergeSettings({}).writeReports, true);
});
