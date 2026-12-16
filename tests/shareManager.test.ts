import { test } from "node:test";
import assert from "node:assert/strict";
import {
	expiryStatus,
	MIN_TOKEN_LENGTH,
	parseShareRecord,
	shareIdFor,
	ShareManager,
	shareUrlFor,
	TOKEN_ALPHABET,
} from "../src/share/shareManager";
import { AdapterShareStore, ShareFileAdapter } from "../src/share/shareStore";
import { ShareDataError, ValidationError } from "../src/errors";

class MemAdapter implements ShareFileAdapter {
	files = new Map<string, string>();
	dirs = new Set<string>();
	failRenameOverExisting = false;

	async exists(p: string) {
		return this.files.has(p) || this.dirs.has(p);
	}
	async read(p: string) {
		const v = this.files.get(p);
		if (v === undefined) {
			throw new Error(`ENOENT ${p}`);
		}
		return v;
	}
	async write(p: string, d: string) {
		this.files.set(p, d);
	}
	async rename(from: string, to: string) {
		if (this.failRenameOverExisting && this.files.has(to)) {
			throw new Error("Destination file already exists!");
		}
		this.files.set(to, await this.read(from));
		this.files.delete(from);
	}
	async remove(p: string) {
		this.files.delete(p);
	}
	async mkdir(p: string) {
		this.dirs.add(p);
	}
	async list(dir: string) {
		return {
			files: [...this.files.keys()].filter((f) => f.startsWith(`${dir}/`)),
			folders: [],
		};
	}
}

const DIR = ".obsidian/plugins/webspace-publisher/shares";
const BASE = "https://share.example.com/";

function setup(opts: { now?: Date } = {}) {
	const adapter = new MemAdapter();
	const store = new AdapterShareStore(adapter, DIR);
	const manager = new ShareManager(store, { now: () => opts.now ?? new Date("2026-12-16T10:00:00Z") });
	return { adapter, store, manager };
}

test("token: at least 16 characters, only from the alphabet, different every time", () => {
	const { manager } = setup();
	const seen = new Set<string>();
	for (let i = 0; i < 200; i++) {
		const t = manager.generateToken();
		assert.ok(t.length >= MIN_TOKEN_LENGTH);
		assert.match(t, new RegExp(`^[${TOKEN_ALPHABET}]+$`));
		seen.add(t);
	}
	assert.equal(seen.size, 200);
});

test("token is independent of the note (no derivation from title/content/path)", async () => {
	const { manager } = setup();
	const a = await manager.prepare("Notizen/A.md", { publicBaseUrl: BASE, profile: "" });
	const b = await manager.prepare("Notizen/A.md", { publicBaseUrl: BASE, profile: "" });
	assert.notEqual(a.record.token, b.record.token, "unsaved records get fresh random tokens");
	assert.ok(!a.record.token.includes("notizen"));
});

test("token stays stable across updates and differs between notes", async () => {
	const { manager, adapter } = setup();
	const first = await manager.prepare("Notizen/A.md", { publicBaseUrl: BASE, profile: "p" });
	assert.equal(first.isNew, true);
	await manager.save(first.record);
	const again = await manager.prepare("Notizen/A.md", { publicBaseUrl: BASE, profile: "p" });
	assert.equal(again.isNew, false);
	assert.equal(again.record.token, first.record.token);
	assert.equal(again.record.createdAt, first.record.createdAt);
	assert.equal(again.record.url, `https://share.example.com/s/${first.record.token}/index.html`);

	const other = await manager.prepare("Notizen/B.md", { publicBaseUrl: BASE, profile: "p" });
	await manager.save(other.record);
	assert.notEqual(other.record.token, first.record.token);
	assert.equal(adapter.files.size, 2, "one JSON file per share");
	assert.ok([...adapter.files.keys()].every((k) => k.startsWith(`${DIR}/`) && k.endsWith(".json")));
});

test("new tokens never collide with existing ones", async () => {
	const adapter = new MemAdapter();
	const store = new AdapterShareStore(adapter, DIR);
	let call = 0;
	const manager = new ShareManager(store, {
		// first token = all 'a', second attempt (collision) all 'a' again, then all 'b'
		randomInt: () => (call++ < 40 ? 0 : 1),
	});
	const a = await manager.prepare("A.md", { publicBaseUrl: BASE, profile: "" });
	await manager.save(a.record);
	const b = await manager.prepare("B.md", { publicBaseUrl: BASE, profile: "" });
	assert.notEqual(a.record.token, b.record.token);
});

test("share target must be configured", async () => {
	const { manager } = setup();
	await assert.rejects(() => manager.prepare("A.md", { publicBaseUrl: " ", profile: "" }), ValidationError);
});

test("expires_at is stored, shown and only marks - it never deletes", async () => {
	const { manager, adapter } = setup({ now: new Date("2026-12-16T10:00:00Z") });
	const r = await manager.prepare("A.md", { publicBaseUrl: BASE, profile: "", expiresAt: "2026-12-15" });
	await manager.save(r.record);
	const { records } = await manager.listAll();
	assert.equal(records[0].expiresAt, "2026-12-15");
	assert.equal(expiryStatus(records[0], new Date("2026-12-16T10:00:00Z")), "expired");
	assert.equal(expiryStatus(records[0], new Date("2026-12-15T23:59:00Z")), "active", "valid through the marked day");
	assert.equal((await manager.expired()).length, 1);
	assert.equal(adapter.files.size, 1, "nothing was removed");
	assert.equal(expiryStatus({ ...records[0], expiresAt: undefined }, new Date()), "none");
	assert.equal(expiryStatus({ ...records[0], expiresAt: "morgen" }, new Date()), "invalid");
});

test("corrupt share data is never overwritten: backup, clear error, no new token", async () => {
	const { manager, adapter } = setup();
	const id = shareIdFor("A.md");
	adapter.files.set(`${DIR}/${id}.json`, "{ kaputt");
	await assert.rejects(
		() => manager.prepare("A.md", { publicBaseUrl: BASE, profile: "" }),
		(e: unknown) => e instanceof ShareDataError && /beschädigt/.test(e.message) && /corrupt/.test(e.message),
	);
	assert.equal(adapter.files.get(`${DIR}/${id}.json`), "{ kaputt", "original untouched");
	assert.ok([...adapter.files.keys()].some((k) => k.includes(".corrupt-")), "backup written");
});

test("listAll reports corrupt documents next to the valid ones", async () => {
	const { manager, adapter } = setup();
	const good = await manager.prepare("A.md", { publicBaseUrl: BASE, profile: "" });
	await manager.save(good.record);
	adapter.files.set(`${DIR}/${shareIdFor("B.md")}.json`, JSON.stringify({ formatVersion: 1, id: "x" }));
	const { records, corrupt } = await manager.listAll();
	assert.equal(records.length, 1);
	assert.equal(corrupt.length, 1);
	assert.match(corrupt[0].reason, /Token|Feld/);
});

test("atomic write: temp file is replaced, also if rename over existing files is refused", async () => {
	const { manager, adapter } = setup();
	adapter.failRenameOverExisting = true;
	const r = await manager.prepare("A.md", { publicBaseUrl: BASE, profile: "" });
	await manager.save(r.record);
	await manager.save({ ...r.record, updatedAt: "2027-01-01T00:00:00.000Z" });
	assert.ok(![...adapter.files.keys()].some((k) => k.endsWith(".tmp")), "no temp file left behind");
	const { records } = await manager.listAll();
	assert.equal(records[0].updatedAt, "2027-01-01T00:00:00.000Z");
});

test("record validation rejects short tokens and id mismatches", () => {
	const base = {
		formatVersion: 1,
		id: shareIdFor("A.md"),
		notePath: "A.md",
		token: "abcdefghjkmnpqrs",
		url: "u",
		createdAt: "c",
		updatedAt: "u",
	};
	assert.doesNotThrow(() => parseShareRecord(JSON.stringify(base), base.id));
	assert.throws(() => parseShareRecord(JSON.stringify({ ...base, token: "abc" }), base.id), ShareDataError);
	assert.throws(() => parseShareRecord(JSON.stringify(base), "0".repeat(16)), ShareDataError);
});

test("share URL layout is <base>/s/<token>/index.html", () => {
	assert.equal(shareUrlFor("https://x.example/", "tok"), "https://x.example/s/tok/index.html");
	assert.equal(shareUrlFor("https://x.example", "tok"), "https://x.example/s/tok/index.html");
});
