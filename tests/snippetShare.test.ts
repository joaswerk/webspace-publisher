import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSnippet } from "../src/export/snippetBuilder";
import {
	generateShareToken,
	getOrCreateShare,
	listShares,
	ShareMetadata,
	ShareStorage,
} from "../src/share/shareManager";
import { shareUrlFor } from "../src/share/shareManager";

const yaml = (raw: string): Record<string, unknown> => {
	const out: Record<string, unknown> = {};
	for (const line of raw.split("\n")) {
		const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
		if (!m) continue;
		out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
	}
	return out;
};

const renderer = { render: async (md: string) => `<div>${md}</div>` };

test("share tokens: >= 16 chars, random, stable per note, different per note", async () => {
	const storage = new Map<string, ShareMetadata>();
	const memStorage: ShareStorage = {
		read: async (p) => storage.get(p) ?? null,
		write: async (m) => void storage.set(m.notePath, m),
		list: async () => [...storage.values()],
		remove: async (p) => void storage.delete(p),
	};
	const deps = {
		storage: memStorage,
		targetProfile: "plugin-settings",
		publicBaseUrl: "https://share.example.com/",
		footerEnabled: true,
	};
	const a1 = await getOrCreateShare("notiz-a.md", deps);
	const a2 = await getOrCreateShare("notiz-a.md", deps);
	const b = await getOrCreateShare("notiz-b.md", deps);
	assert.ok(a1.token.length >= 16);
	assert.equal(a1.token, a2.token);
	assert.notEqual(a1.token, b.token);
	assert.equal(a1.url, shareUrlFor(a1.token, "https://share.example.com/"));
});

test("share list marks expired entries, nothing auto-deleted", async () => {
	const storage = new Map<string, ShareMetadata>();
	const memStorage: ShareStorage = {
		read: async (p) => storage.get(p) ?? null,
		write: async (m) => void storage.set(m.notePath, m),
		list: async () => [...storage.values()],
		remove: async (p) => void storage.delete(p),
	};
	const deps = {
		storage: memStorage,
		targetProfile: "p",
		publicBaseUrl: "https://s.example/",
		footerEnabled: true,
	};
	await getOrCreateShare("alt.md", { ...deps, now: () => new Date("2026-01-01") });
	await storage.set("alt.md", {
		...(storage.get("alt.md") as ShareMetadata),
		expiresAt: "2026-06-01",
	});
	await getOrCreateShare("neu.md", deps);
	const items = await listShares(memStorage, () => new Date("2026-12-15"));
	const alt = items.find((i) => i.meta.notePath === "alt.md");
	const neu = items.find((i) => i.meta.notePath === "neu.md");
	assert.equal(alt?.expired, true);
	assert.equal(neu?.expired, false);
	assert.equal(items.length, 2);
});

test("share target missing is a clear validation error", async () => {
	const storage = new Map<string, ShareMetadata>();
	const memStorage: ShareStorage = {
		read: async () => null,
		write: async (m) => void storage.set(m.notePath, m),
		list: async () => [],
		remove: async () => {},
	};
	await assert.rejects(
		() =>
			getOrCreateShare("x.md", {
				storage: memStorage,
				targetProfile: "p",
				publicBaseUrl: "",
				footerEnabled: true,
			}),
		/Share-Ziel/,
	);
});

test("snippet: no document shell, prefixed wrapper, absolute asset URLs", async () => {
	const png = new Uint8Array([137, 80, 78, 71]);
	const result = await buildSnippet({
		raw: '---\ntitle: "S"\n---\n\nText mit ![[bild]]\n',
		notePath: "n.md",
		renderer,
		allFiles: ["bilder/bild.png"],
		parseYaml: yaml,
		assetBaseUrl: "https://wissen.example.com/site/",
		includeStyles: true,
		readBinary: async (p) => (p === "bilder/bild.png" ? png : null),
	});
	assert.match(result.html, /^<style>/);
	assert.match(result.html, /class="aip-snippet"/);
	assert.doesNotMatch(result.html, /<!doctype|<html|<body/);
	assert.match(result.html, /https:\/\/wissen\.example\.com\/site\/assets\/bild\.[0-9a-f]{8}\.png/);
});

test("snippet: missing asset base URL is flagged before copying", async () => {
	const result = await buildSnippet({
		raw: "---\n---\n\n![[bild]]\n",
		notePath: "n.md",
		renderer,
		allFiles: ["bild.png"],
		parseYaml: yaml,
		assetBaseUrl: "",
		includeStyles: false,
		readBinary: async () => new Uint8Array([1]),
	});
	assert.equal(result.assetBaseUrlMissing, true);
	assert.doesNotMatch(result.html, /^<style>/);
});

test("share token: at least 16 characters and random", () => {
	const t1 = generateShareToken();
	const t2 = generateShareToken();
	assert.ok(t1.length >= 16);
	assert.notEqual(t1, t2);
});
