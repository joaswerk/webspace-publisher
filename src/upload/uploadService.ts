/**
 * Upload workflow on top of an abstract sftp runner: marker check, remote manifest,
 * backup of the files about to be replaced, atomic upload. Pure of Obsidian and Node,
 * so it is tested against a simulated server.
 */
import {
	buildAtomicPutBatch,
	buildGetBatch,
	buildTmpCleanupBatch,
	explainSftpFailure,
	normalizeRemoteBase,
	quoteSftpArg,
	SftpResult,
	tmpNameFor,
} from "./sftp";
import { MARKER_NAME, REMOTE_MANIFEST_NAME } from "./pathGuard";

export interface SftpRunner {
	run(batch: string): Promise<SftpResult>;
}

export interface LocalFiles {
	exists(path: string): boolean;
	read(path: string): Uint8Array | null;
	write(path: string, data: Uint8Array | string): void;
	mkdirp(dir: string): void;
}

export class UploadStepError extends Error {
	constructor(
		message: string,
		readonly step: "marker" | "preflight" | "backup" | "upload" | "manifest",
	) {
		super(message);
	}
}

function tail(result: SftpResult): string {
	const t = result.stderr.trim().split("\n").slice(-3).join("\n");
	return t ? `\n\nAusgabe von sftp:\n${t}` : "";
}

const dirOf = (p: string): string => p.slice(0, p.lastIndexOf("/"));

export interface PreflightResult {
	markerText: string;
	remoteManifestText: string | null;
}

/** One connection: the marker must exist (else no action), the remote manifest is read if present. */
export async function preflight(
	runner: SftpRunner,
	files: LocalFiles,
	scratchDir: string,
	root: string,
	remoteBase: string,
): Promise<PreflightResult> {
	files.mkdirp(scratchDir);
	const markerLocal = `${scratchDir}/marker`;
	const manifestLocal = `${scratchDir}/remote-manifest.json`;
	const markerRemote = `${normalizeRemoteBase(root)}${MARKER_NAME}`;
	const result = await runner.run(
		buildGetBatch([
			{ remote: markerRemote, local: markerLocal, optional: false },
			{ remote: `${normalizeRemoteBase(remoteBase)}${REMOTE_MANIFEST_NAME}`, local: manifestLocal, optional: true },
		]),
	);
	if (result.code !== 0) {
		if (/not found|No such file/i.test(result.stderr + result.stdout) && !/identity|Permission denied \(publickey/i.test(result.stderr)) {
			throw new UploadStepError(
				`Auf dem Server fehlt die Markerdatei ${markerRemote}. Ohne Marker wird nichts hochgeladen. Lege ihn mit dem Befehl „Server-Zielwurzel einrichten“ an und prüfe, dass der Ordner in der Liste der erlaubten Zielwurzeln stimmt.`,
				"marker",
			);
		}
		throw new UploadStepError(`${explainSftpFailure(result)}${tail(result)}`, "preflight");
	}
	const marker = files.read(markerLocal);
	if (!marker) {
		throw new UploadStepError(`Die Markerdatei ${markerRemote} konnte nicht gelesen werden.`, "marker");
	}
	const manifest = files.read(manifestLocal);
	return {
		markerText: new TextDecoder().decode(marker),
		remoteManifestText: manifest ? new TextDecoder().decode(manifest) : null,
	};
}

export interface BackupResult {
	backedUp: string[];
	/** Not on the server (yet): nothing to back up. */
	absent: string[];
}

/** Copies the remote versions of the files about to be replaced into `backupDir`. A connection error aborts. */
export async function backupRemote(
	runner: SftpRunner,
	files: LocalFiles,
	backupDir: string,
	remoteBase: string,
	rels: string[],
): Promise<BackupResult> {
	const base = normalizeRemoteBase(remoteBase);
	const all = [...rels, REMOTE_MANIFEST_NAME];
	files.mkdirp(backupDir);
	for (const rel of all) {
		if (rel.includes("/")) {
			files.mkdirp(`${backupDir}/${dirOf(rel)}`);
		}
	}
	const result = await runner.run(
		buildGetBatch(all.map((rel) => ({ remote: `${base}${rel}`, local: `${backupDir}/${rel}`, optional: true }))),
	);
	if (result.code !== 0) {
		throw new UploadStepError(
			`Die Sicherung der Serverdateien ist fehlgeschlagen, es wurde nichts verändert. ${explainSftpFailure(result)}${tail(result)}`,
			"backup",
		);
	}
	const backedUp: string[] = [];
	const absent: string[] = [];
	for (const rel of all) {
		(files.exists(`${backupDir}/${rel}`) ? backedUp : absent).push(rel);
	}
	return { backedUp, absent };
}

/** Uploads through temporary names; on failure the temporary files are removed (best effort). */
export async function uploadAtomic(
	runner: SftpRunner,
	localRoot: string,
	remoteBase: string,
	rels: string[],
	suffix: string,
): Promise<void> {
	const result = await runner.run(buildAtomicPutBatch(remoteBase, localRoot, rels, suffix));
	if (result.code === 0) {
		return;
	}
	let cleanup = "";
	try {
		const c = await runner.run(buildTmpCleanupBatch(remoteBase, rels, suffix));
		if (c.code !== 0) {
			cleanup = "\n\nAufräumen unvollständig: Auf dem Server können Dateien mit der Endung .tmp-" + suffix + " liegen. Sie sind unbedenklich und können später entfernt werden.";
		}
	} catch {
		cleanup = "\n\nAufräumen nicht möglich (Verbindung weg): Auf dem Server können Dateien mit der Endung .tmp-" + suffix + " liegen.";
	}
	throw new UploadStepError(
		`Der Upload wurde abgebrochen. Bereits ersetzte Dateien sind vollständig, die übrigen unverändert. ${explainSftpFailure(result)}${tail(result)}${cleanup}`,
		"upload",
	);
}

/** Writes the remote manifest last, atomically. */
export async function writeRemoteManifest(
	runner: SftpRunner,
	files: LocalFiles,
	scratchDir: string,
	remoteBase: string,
	json: string,
	suffix: string,
): Promise<void> {
	files.mkdirp(scratchDir);
	const local = `${scratchDir}/new-manifest.json`;
	files.write(local, json);
	const target = `${normalizeRemoteBase(remoteBase)}${REMOTE_MANIFEST_NAME}`;
	const tmp = tmpNameFor(target, suffix);
	const result = await runner.run(`put ${quoteSftpArg(local)} ${quoteSftpArg(tmp)}\nrename ${quoteSftpArg(tmp)} ${quoteSftpArg(target)}\n`);
	if (result.code !== 0) {
		throw new UploadStepError(
			`Die Dateien sind hochgeladen, aber das Manifest auf dem Server konnte nicht geschrieben werden. ${explainSftpFailure(result)}${tail(result)}`,
			"manifest",
		);
	}
}

/** Creates the marker file in `root` unless it already exists. Returns true if it was created. */
export async function createMarker(
	runner: SftpRunner,
	files: LocalFiles,
	scratchDir: string,
	root: string,
	content: string,
	suffix: string,
): Promise<boolean> {
	files.mkdirp(scratchDir);
	const base = normalizeRemoteBase(root);
	const target = `${base}${MARKER_NAME}`;
	// One probe file per root: roots are checked one after another in the same scratch folder.
	const probe = `${scratchDir}/probe-${base.replace(/[^A-Za-z0-9]+/g, "_")}`;
	const got = await runner.run(buildGetBatch([{ remote: target, local: probe, optional: true }]));
	if (got.code !== 0) {
		throw new UploadStepError(`${explainSftpFailure(got)}${tail(got)}`, "preflight");
	}
	if (files.exists(probe)) {
		return false;
	}
	const local = `${scratchDir}/new-${base.replace(/[^A-Za-z0-9]+/g, "_")}`;
	files.write(local, content);
	const tmp = tmpNameFor(target, suffix);
	const put = await runner.run(`put ${quoteSftpArg(local)} ${quoteSftpArg(tmp)}\nrename ${quoteSftpArg(tmp)} ${quoteSftpArg(target)}\n`);
	if (put.code !== 0) {
		throw new UploadStepError(
			`Der Marker konnte nicht angelegt werden (existiert der Ordner ${base} auf dem Server?). ${explainSftpFailure(put)}${tail(put)}`,
			"marker",
		);
	}
	return true;
}
