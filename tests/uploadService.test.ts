import { test } from "node:test";
import assert from "node:assert/strict";
import {
	backupRemote,
	createMarker,
	LocalFiles,
	preflight,
	SftpRunner,
	UploadStepError,
	uploadAtomic,
	writeRemoteManifest,
} from "../src/upload/uploadService";
import { containingRoot, MARKER_NAME, normalizeRemoteDir, remoteDirProblem, REMOTE_MANIFEST_NAME } from "../src/upload/pathGuard";
import { fingerprintOf, knownHostsContent, parseKeyscan, hostKeyId, isPinnedHost } from "../src/upload/hostKeys";
import { backupSetName, formatLogLine, setsToPrune, sortBackupSets, targetFolderName } from "../src/upload/backups";
import type { SftpResult } from "../src/upload/sftp";

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

/** In-memory local disk. */
class MemLocal implements LocalFiles {
	files = new Map<string, Uint8Array>();
	exists(p: string) {
		return this.files.has(p);
	}
	read(p: string) {
		return this.files.get(p) ?? null;
	}
	write(p: string, d: Uint8Array | string) {
		this.files.set(p, typeof d === "string" ? enc(d) : d);
	}
	mkdirp() {}
}

function args(line: string): string[] {
	return [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
}

/** Simulated SFTP server: executes batches like `sftp -b -` (a failing command without "-" aborts). */
class FakeServer implements SftpRunner {
	remote = new Map<string, string>();
	dirs = new Set<string>(["/", "/www", "/www/site"]);
	commands: string[] = [];
	connectionDown = false;
	failPutOn: ((remote: string) => boolean) | null = null;
	constructor(private readonly local: MemLocal) {}

	async run(batch: string): Promise<SftpResult> {
		if (this.connectionDown) {
			return { code: 255, stdout: "", stderr: "ssh: connect to host x port 22: Connection timed out" };
		}
		for (const raw of batch.trim().split("\n")) {
			this.commands.push(raw);
			const ignore = raw.startsWith("-");
			const line = ignore ? raw.slice(1) : raw;
			const cmd = line.split(" ")[0];
			const a = args(line);
			let err: string | null = null;
			if (cmd === "mkdir") {
				if (this.dirs.has(a[0])) {
					err = "Couldn't create directory: Failure";
				} else {
					this.dirs.add(a[0]);
				}
			} else if (cmd === "put") {
				const dir = a[1].slice(0, a[1].lastIndexOf("/")) || "/";
				const src = this.local.read(a[0]);
				if (!this.dirs.has(dir)) {
					err = `remote open("${a[1]}"): No such file or directory`;
				} else if (!src) {
					err = `${a[0]}: No such file or directory`;
				} else if (this.failPutOn?.(a[1])) {
					// Simulates a dropped connection after a partial write.
					this.remote.set(a[1], "PARTIAL");
					return { code: 255, stdout: "", stderr: "Connection closed" };
				} else {
					this.remote.set(a[1], dec(src));
				}
			} else if (cmd === "rename") {
				const v = this.remote.get(a[0]);
				if (v === undefined) {
					err = `Couldn't rename file "${a[0]}": No such file or directory`;
				} else {
					this.remote.delete(a[0]);
					this.remote.set(a[1], v);
				}
			} else if (cmd === "get") {
				const v = this.remote.get(a[0]);
				if (v === undefined) {
					err = `File "${a[0]}" not found.`;
				} else {
					this.local.write(a[1], v);
				}
			} else if (cmd === "rm") {
				if (!this.remote.delete(a[0])) {
					err = `Couldn't delete file: No such file or directory`;
				}
			} else {
				err = `Invalid command ${cmd}`;
			}
			if (err && !ignore) {
				return { code: 1, stdout: "", stderr: err };
			}
		}
		return { code: 0, stdout: "", stderr: "" };
	}
}

function setup() {
	const local = new MemLocal();
	const server = new FakeServer(local);
	local.write("/out/site/index.html", "NEU-INDEX");
	local.write("/out/site/assets/a.png", "NEU-PNG");
	return { local, server };
}

test("Marker fehlt: kein Upload, verständliche Meldung", async () => {
	const { local, server } = setup();
	await assert.rejects(
		() => preflight(server, local, "/scratch", "/www/", "/www/site/"),
		(e: unknown) => e instanceof UploadStepError && e.step === "marker" && /Markerdatei/.test(e.message),
	);
});

test("Marker vorhanden: Preflight liefert Marker und Remote-Manifest", async () => {
	const { local, server } = setup();
	server.remote.set(`/www/${MARKER_NAME}`, '{"tool":"webspace-publisher"}');
	server.remote.set(`/www/site/${REMOTE_MANIFEST_NAME}`, '{"version":1}');
	const r = await preflight(server, local, "/scratch", "/www/", "/www/site/");
	assert.match(r.markerText, /webspace-publisher/);
	assert.equal(r.remoteManifestText, '{"version":1}');
	const ohne = setup();
	ohne.server.remote.set(`/www/${MARKER_NAME}`, "x");
	assert.equal((await preflight(ohne.server, ohne.local, "/s", "/www/", "/www/site/")).remoteManifestText, null);
});

test("Preflight: Verbindungsfehler ist kein Marker-Fehler", async () => {
	const { local, server } = setup();
	server.connectionDown = true;
	await assert.rejects(
		() => preflight(server, local, "/scratch", "/www/", "/www/site/"),
		(e: unknown) => e instanceof UploadStepError && e.step === "preflight" && /Keine Verbindung/.test(e.message),
	);
});

test("Sicherung: vorhandene Serverdateien (und Manifest) landen lokal, neue Dateien sind 'absent'", async () => {
	const { local, server } = setup();
	server.remote.set("/www/site/index.html", "ALT-INDEX");
	server.remote.set(`/www/site/${REMOTE_MANIFEST_NAME}`, "ALT-MANIFEST");
	const r = await backupRemote(server, local, "/bak/set1", "/www/site/", ["index.html", "assets/a.png"]);
	assert.deepEqual(r.backedUp.sort(), [REMOTE_MANIFEST_NAME, "index.html"].sort());
	assert.deepEqual(r.absent, ["assets/a.png"]);
	assert.equal(dec(local.files.get("/bak/set1/index.html") as Uint8Array), "ALT-INDEX");
	assert.equal(server.remote.get("/www/site/index.html"), "ALT-INDEX", "Sicherung verändert den Server nicht");
});

test("Sicherung schlägt fehl (Verbindung weg): Abbruch, nichts hochgeladen", async () => {
	const { local, server } = setup();
	server.connectionDown = true;
	await assert.rejects(
		() => backupRemote(server, local, "/bak/s", "/www/site/", ["index.html"]),
		(e: unknown) => e instanceof UploadStepError && e.step === "backup",
	);
	assert.equal(server.remote.size, 0);
});

test("Atomarer Upload: ersetzt Datei über .tmp, keine .tmp-Reste, Ordner werden angelegt", async () => {
	const { local, server } = setup();
	server.remote.set("/www/site/index.html", "ALT-INDEX");
	await uploadAtomic(server, "/out/site", "/www/site/", ["index.html", "assets/a.png"], "s1");
	assert.equal(server.remote.get("/www/site/index.html"), "NEU-INDEX");
	assert.equal(server.remote.get("/www/site/assets/a.png"), "NEU-PNG");
	assert.ok(![...server.remote.keys()].some((k) => k.includes(".tmp-")));
	assert.ok(!server.commands.some((c) => /^-?(rm|rmdir)/.test(c)), "bei Erfolg wird nichts gelöscht");
	void local;
});

test("Upload bricht mitten in der Datei ab: alte Datei bleibt intakt, .tmp wird entfernt", async () => {
	const { server } = setup();
	server.remote.set("/www/site/index.html", "ALT-INDEX");
	server.failPutOn = (r) => r.startsWith("/www/site/assets/a.png");
	await assert.rejects(
		() => uploadAtomic(server, "/out/site", "/www/site/", ["index.html", "assets/a.png"], "s2"),
		(e: unknown) => e instanceof UploadStepError && e.step === "upload" && /abgebrochen/.test(e.message),
	);
	assert.equal(server.remote.get("/www/site/index.html"), "NEU-INDEX", "bereits ersetzte Datei ist vollständig");
	assert.ok(!server.remote.has("/www/site/assets/a.png"), "keine halbe Zieldatei");
	assert.ok(![...server.remote.keys()].some((k) => k.includes(".tmp-")), "temporäre Datei aufgeräumt");
});

test("Abbruch vor dem Rename lässt die bestehende Zieldatei unberührt", async () => {
	const { server } = setup();
	server.remote.set("/www/site/index.html", "ALT-INDEX");
	server.failPutOn = (r) => r.startsWith("/www/site/index.html");
	await assert.rejects(() => uploadAtomic(server, "/out/site", "/www/site/", ["index.html"], "s3"));
	assert.equal(server.remote.get("/www/site/index.html"), "ALT-INDEX");
	assert.ok(![...server.remote.keys()].some((k) => k.includes(".tmp-")));
});

test("Remote-Manifest wird atomar geschrieben", async () => {
	const { local, server } = setup();
	await writeRemoteManifest(server, local, "/scratch", "/www/site/", '{"version":1}', "m1");
	assert.equal(server.remote.get(`/www/site/${REMOTE_MANIFEST_NAME}`), '{"version":1}');
	assert.ok(![...server.remote.keys()].some((k) => k.includes(".tmp-")));
});

test("Marker anlegen: einmalig, vorhandener Marker bleibt unangetastet", async () => {
	const { local, server } = setup();
	assert.equal(await createMarker(server, local, "/scratch", "/www/", '{"id":1}', "k1"), true);
	assert.equal(server.remote.get(`/www/${MARKER_NAME}`), '{"id":1}');
	assert.equal(await createMarker(server, local, "/scratch", "/www/", '{"id":2}', "k2"), false);
	assert.equal(server.remote.get(`/www/${MARKER_NAME}`), '{"id":1}');
	await assert.rejects(() => createMarker(server, local, "/scratch", "/gibtsnicht/", "{}", "k3"), (e: unknown) => e instanceof UploadStepError);
});

test("pathGuard: erlaubte Wurzeln, Traversal, ganze Pfadsegmente", () => {
	assert.equal(normalizeRemoteDir("/www//htdocs/x"), "/www/htdocs/x/");
	assert.equal(containingRoot("/www/htdocs/a/site/", ["/www/htdocs/a/"]), "/www/htdocs/a/");
	assert.equal(containingRoot("/www/htdocs/ab/site/", ["/www/htdocs/a/"]), null, "a ist nicht ab");
	assert.equal(containingRoot("/www/htdocs/a/", ["/www/htdocs/a"]), "/www/htdocs/a/", "Wurzel selbst erlaubt");
	assert.equal(containingRoot("/etc/", ["/www/"]), null);
	assert.equal(containingRoot("/www/x/", ["/", "relativ", "/www/../etc/"]), null, "ungültige Wurzeln zählen nicht");
	assert.equal(containingRoot("/www/a/b/", ["/www/", "/www/a/"]), "/www/a/", "die genaueste Wurzel gewinnt");
	assert.ok(remoteDirProblem("/"));
	assert.ok(remoteDirProblem("/a/../b"));
	assert.ok(remoteDirProblem("relativ"));
	assert.equal(remoteDirProblem("/www/htdocs/x/"), null);
});

test("Host-Key: Fingerprint wie OpenSSH, Parser, known_hosts nur mit bestätigten Schlüsseln", () => {
	const key = "AAAAC3NzaC1lZDI1NTE5AAAAIAhNjv64usf2LS/NsVZKYe3vNpPBo39Dbm9JQ9R90Sv4";
	assert.equal(fingerprintOf(key), "SHA256:8qTujO8gowebvekIYu5RTxurqZlnIJyAr19/nxwT5So");
	const out = `# 127.0.0.1:2222 SSH-2.0-OpenSSH\n[127.0.0.1]:2222 ssh-ed25519 ${key}\nmüll\n`;
	const entries = parseKeyscan(out);
	assert.equal(entries.length, 1);
	assert.equal(entries[0].type, "ssh-ed25519");
	assert.equal(entries[0].fingerprint, "SHA256:8qTujO8gowebvekIYu5RTxurqZlnIJyAr19/nxwT5So");
	const pinned = { entries, pinnedAt: "x" };
	assert.equal(knownHostsContent(pinned), `[127.0.0.1]:2222 ssh-ed25519 ${key}\n`);
	assert.equal(isPinnedHost(pinned), true);
	assert.equal(isPinnedHost({ entries: [] }), false);
	assert.equal(hostKeyId("W1.Example.com", 22), "w1.example.com:22");
});

test("Sicherungssätze: Namen, Reihenfolge, Bereinigung behält neueste", () => {
	assert.equal(backupSetName(new Date(Date.UTC(2026, 11, 18, 19, 58, 0))), "2026-12-18T19-58-00Z");
	const names = ["2026-12-01T00-00-00Z", "2026-12-03T00-00-00Z", "foo", "2026-12-02T00-00-00Z"];
	assert.deepEqual(sortBackupSets(names), ["2026-12-03T00-00-00Z", "2026-12-02T00-00-00Z", "2026-12-01T00-00-00Z"]);
	assert.deepEqual(setsToPrune(names, 2), ["2026-12-01T00-00-00Z"]);
	assert.deepEqual(setsToPrune(names, 0), ["2026-12-02T00-00-00Z", "2026-12-01T00-00-00Z"], "die neueste bleibt immer");
	assert.deepEqual(setsToPrune(names, 10), []);
	assert.match(targetFolderName("u@h:/www/x/", "abcd1234"), /^[a-z0-9-]+-abcd1234$/);
});

test("Publish-Log: eine JSON-Zeile ohne Geheimnisse", () => {
	const line = formatLogLine({
		time: "t",
		exportId: "e",
		pluginVersion: "0.6.0",
		target: "u@h:/www/",
		result: "ok",
		added: ["a"],
		changed: [],
		deleted: [],
	});
	assert.ok(line.endsWith("\n") && line.trim().split("\n").length === 1);
	assert.equal(JSON.parse(line).result, "ok");
	assert.ok(!/key|pass/i.test(line));
});
