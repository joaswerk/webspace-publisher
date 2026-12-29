import { test } from "node:test";
import assert from "node:assert/strict";
import {
	applyUploaded,
	collectLocalFiles,
	emptyManifest,
	LocalDirIO,
	manifestFileName,
	parseManifest,
	planUpload,
	remoteManifestJson,
	revealsTarget,
} from "../src/upload/uploadPlan";
import {
	buildAtomicPutBatch,
	buildGetBatch,
	buildSftpArgs,
	buildTmpCleanupBatch,
	explainSftpFailure,
	normalizeRemoteBase,
	quoteSftpArg,
	runSftp,
	SpawnedProcess,
	validateRemotePath,
	validateSftpConfig,
} from "../src/upload/sftp";
import { sha256Hex } from "../src/util/sha256";
import { mergeSettings } from "../src/settings";

const enc = (s: string) => new TextEncoder().encode(s);

function memDir(files: Record<string, string>, links: string[] = []): LocalDirIO {
	return {
		list: (dir) => {
			const names = new Map<string, boolean>();
			for (const p of [...Object.keys(files), ...links]) {
				if (p.startsWith(`${dir}/`)) {
					const rest = p.slice(dir.length + 1);
					const first = rest.split("/")[0];
					names.set(first, rest.includes("/"));
				}
			}
			return [...names].map(([name, isDir]) => ({ name, isDir, isSymlink: links.includes(`${dir}/${name}`) }));
		},
		read: (p) => enc(files[p]),
	};
}

test("collectLocalFiles: rekursiv, mit .htaccess, ohne .DS_Store und Symlinks", () => {
	const io = memDir(
		{
			"/r/a/index.html": "A",
			"/r/a/assets/x.png": "XX",
			"/r/a/.htaccess": "H",
			"/r/a/.DS_Store": "junk",
		},
		["/r/a/link"],
	);
	const files = collectLocalFiles("/r/a/", io);
	assert.deepEqual(
		files.map((f) => f.rel),
		[".htaccess", "assets/x.png", "index.html"],
	);
	assert.equal(files[2].hash, sha256Hex("A"));
	assert.equal(files[1].size, 2);
});

test("planUpload: neu, geändert, unverändert; nur ein Ziel gilt für ein Manifest", () => {
	const target = "u@h:/www/";
	const f = (rel: string, c: string) => ({ rel, size: c.length, hash: sha256Hex(c) });
	const m = applyUploaded(emptyManifest(target), [f("a.html", "1"), f("b.html", "2")], new Date(0));
	const plan = planUpload([f("a.html", "1"), f("b.html", "ZWEI"), f("c.html", "3")], m);
	assert.deepEqual(plan.unchanged.map((x) => x.rel), ["a.html"]);
	assert.deepEqual(plan.changed.map((x) => x.rel), ["b.html"]);
	assert.deepEqual(plan.added.map((x) => x.rel), ["c.html"]);

	const text = JSON.stringify(m);
	assert.equal(Object.keys(parseManifest(text, target).files).length, 2);
	assert.equal(Object.keys(parseManifest(text, "u@h:/anderes/").files).length, 0, "anderes Ziel = neu");
	assert.equal(Object.keys(parseManifest("{kaputt", target).files).length, 0, "kaputt = neu, kein Absturz");
	assert.equal(Object.keys(parseManifest(null, target).files).length, 0);
});

test("applyUploaded behält Einträge anderer Dateien", () => {
	const m = applyUploaded(emptyManifest("t"), [{ rel: "a", size: 1, hash: "h1" }], new Date(1));
	const m2 = applyUploaded(m, [{ rel: "b", size: 1, hash: "h2" }], new Date(2));
	assert.deepEqual(Object.keys(m2.files).sort(), ["a", "b"]);
});

test("manifestFileName: stabil und dateinamen-sicher", () => {
	const n = manifestFileName("ssh-u@w0123.kasserver.com:/www/htdocs/x/");
	assert.match(n, /^[a-z0-9-]+-[0-9a-f]{8}\.json$/);
	assert.equal(n, manifestFileName("ssh-u@w0123.kasserver.com:/www/htdocs/x/"));
	assert.notEqual(n, manifestFileName("ssh-u@w0123.kasserver.com:/www/htdocs/y/"));
});

test("validateSftpConfig und validateRemotePath", () => {
	const ok = { host: "w1.kasserver.com", port: 22, user: "ssh-abc", keyPath: "/k" };
	assert.deepEqual(validateSftpConfig(ok), []);
	assert.equal(validateSftpConfig({ ...ok, host: "-oProxyCommand=x" }).length, 1, "keine Option als Host");
	assert.equal(validateSftpConfig({ ...ok, host: "a b" }).length, 1);
	assert.equal(validateSftpConfig({ ...ok, user: "" }).length, 1);
	assert.equal(validateSftpConfig({ ...ok, port: 0 }).length, 1);
	assert.equal(validateSftpConfig({ ...ok, keyPath: " " }).length, 1);
	assert.equal(validateRemotePath("/www/htdocs/x/"), null);
	assert.ok(validateRemotePath("www/x"));
	assert.ok(validateRemotePath("/"));
	assert.ok(validateRemotePath("//"));
	assert.ok(validateRemotePath("/www/../etc"));
	assert.ok(validateRemotePath("/www/\nx"));
});

test("Batch: Ordner zuerst, dann je Datei put auf .tmp und rename; Anführungszeichen maskiert; nie löschen", () => {
	const rels = ["index.html", "assets/foto 1.png", 'assets/we"ird.png'];
	const batch = buildAtomicPutBatch("/www/site", "/loc/root/", rels, "ab12");
	const lines = batch.trim().split("\n");
	assert.deepEqual(lines.slice(0, 3), ['-mkdir "/www"', '-mkdir "/www/site"', '-mkdir "/www/site/assets"']);
	assert.ok(lines.includes('put "/loc/root/index.html" "/www/site/index.html.tmp-ab12"'));
	assert.ok(lines.includes('rename "/www/site/index.html.tmp-ab12" "/www/site/index.html"'));
	assert.ok(lines.includes('put "/loc/root/assets/foto 1.png" "/www/site/assets/foto 1.png.tmp-ab12"'));
	assert.ok(lines.includes('put "/loc/root/assets/we\\"ird.png" "/www/site/assets/we\\"ird.png.tmp-ab12"'));
	assert.ok(!/^(rm|rmdir|-rm)/m.test(batch), "der Upload-Batch löscht nie");
	assert.ok(lines.indexOf('put "/loc/root/index.html" "/www/site/index.html.tmp-ab12"') < lines.indexOf('rename "/www/site/index.html.tmp-ab12" "/www/site/index.html"'));
	assert.equal(quoteSftpArg("a\\b"), '"a\\\\b"');
	assert.throws(() => quoteSftpArg("a\nb"));
	assert.equal(normalizeRemoteBase("/a//b"), "/a/b/");
});

test("Aufräum-Batch entfernt ausschließlich die eigenen .tmp-Dateien; Get-Batch optional mit -", () => {
	const c = buildTmpCleanupBatch("/w/", ["a.html", "x/b.css"], "ab12");
	assert.equal(c, '-rm "/w/a.html.tmp-ab12"\n-rm "/w/x/b.css.tmp-ab12"\n');
	assert.equal(
		buildGetBatch([
			{ remote: "/w/m", local: "/l/m", optional: false },
			{ remote: "/w/n", local: "/l/n", optional: true },
		]),
		'get "/w/m" "/l/m"\n-get "/w/n" "/l/n"\n',
	);
});

test("sftp-Argumente: nur Schlüssel, kein Passwort, nur der bestätigte Host-Key", () => {
	const args = buildSftpArgs({ host: "h.example", port: 2222, user: "u", keyPath: "/k/id" }, "/tmp/kh");
	assert.ok(args.includes("BatchMode=yes"));
	assert.ok(args.includes("IdentitiesOnly=yes"));
	assert.ok(args.includes("StrictHostKeyChecking=yes"));
	assert.ok(!args.some((a) => /accept-new|=no$/.test(a)), "kein blindes Akzeptieren");
	assert.ok(args.includes("UserKnownHostsFile=/tmp/kh"));
	assert.ok(args.includes("GlobalKnownHostsFile=/dev/null"));
	assert.equal(args[args.indexOf("-P") + 1], "2222");
	assert.equal(args[args.indexOf("-i") + 1], "/k/id");
	assert.equal(args[args.length - 1], "u@h.example");
});

function fakeSpawn(code: number, stderr = "", stdout = ""): { spawn: () => SpawnedProcess; input: () => string } {
	let input = "";
	const handlers: Record<string, (v: never) => void> = {};
	const spawn = (): SpawnedProcess => ({
		stdin: {
			write: (d) => {
				input += d;
			},
			end: () => setTimeout(() => {
				handlers.stderrData?.(stderr as never);
				handlers.stdoutData?.(stdout as never);
				handlers.close?.(code as never);
			}, 0),
		},
		stdout: { on: (_e, cb) => void (handlers.stdoutData = cb as never) },
		stderr: { on: (_e, cb) => void (handlers.stderrData = cb as never) },
		on: (e, cb) => void (handlers[e] = cb as never),
		kill: () => undefined,
	});
	return { spawn, input: () => input };
}

test("runSftp: schreibt den Batch auf stdin und meldet Exit-Code", async () => {
	const ok = fakeSpawn(0);
	const r = await runSftp({ host: "h", port: 22, user: "u", keyPath: "k" }, "put x y\n", ok.spawn, "/tmp/kh");
	assert.equal(r.code, 0);
	assert.equal(ok.input(), "put x y\n");
	const bad = fakeSpawn(255, "user@h: Permission denied (publickey).");
	const r2 = await runSftp({ host: "h", port: 22, user: "u", keyPath: "k" }, "", bad.spawn, "/tmp/kh");
	assert.equal(r2.code, 255);
	assert.match(explainSftpFailure(r2), /Schlüssel passt nicht/);
});

test("explainSftpFailure: typische Fehler auf Deutsch", () => {
	const e = (stderr: string) => explainSftpFailure({ code: 255, stdout: "", stderr });
	assert.match(e("ssh: Could not resolve hostname foo"), /nicht gefunden/);
	assert.match(e("ssh: connect to host x port 22: Connection timed out"), /Keine Verbindung/);
	assert.match(e("Host key verification failed."), /Server-Schlüssel/);
	assert.match(e("remote open(\"/x\"): Permission denied"), /Berechtigung/);
	assert.match(e("irgendwas"), /fehlgeschlagen/);
});

test("Einstellungen: SFTP-Standardwerte und Prüfung des Ports", () => {
	assert.deepEqual(mergeSettings(null).sftp, { host: "", port: 22, user: "", keyPath: "", pinnedHosts: {}, allowedRoots: [], backupKeep: 10 });
	assert.equal(mergeSettings({ sftp: { backupKeep: 0, allowedRoots: [" /www/ ", ""] } }).sftp.backupKeep, 10);
	assert.deepEqual(mergeSettings({ sftp: { allowedRoots: [" /www/ ", ""] } }).sftp.allowedRoots, ["/www/"]);
	assert.deepEqual(mergeSettings({ sftp: { pinnedHosts: { "h:22": { entries: [] } } } }).sftp.pinnedHosts, {});
	assert.equal(mergeSettings({ sftp: { port: 99999, host: " h " } }).sftp.port, 22);
	assert.equal(mergeSettings({ sftp: { port: 2222, host: " h " } }).sftp.host, "h");
});

test("Upload-Liste auf dem Server nennt weder Server noch Konto noch Pfad", () => {
	const target = "ssh-konto@host.example:/www/konto/site/";
	const list = applyUploaded(emptyManifest(target), [{ rel: "a.html", size: 1, hash: "h" }], new Date(0));
	const json = remoteManifestJson({ ...list, exportId: "e", pluginVersion: "v" });
	assert.doesNotMatch(json, /konto|host\.example|\/www|target/);
	assert.equal(revealsTarget(json), false);
	assert.deepEqual(parseManifest(json, target).files, list.files);
});

test("Alte Upload-Liste wird weiter gelesen und als zu erneuern erkannt", () => {
	const old = JSON.stringify(applyUploaded(emptyManifest("u@h:/x/"), [{ rel: "a.html", size: 1, hash: "h" }], new Date(0)));
	assert.equal(revealsTarget(old), true);
	assert.equal(revealsTarget(null), false);
	assert.ok(parseManifest(old, "u@h:/x/").files["a.html"]);
	assert.deepEqual(parseManifest(old, "u@h:/y/").files, {});
});
