import { sha256Hex } from "../util/sha256";

/** A local file that belongs to an upload, relative to the upload's local root (forward slashes). */
export interface LocalFile {
	rel: string;
	size: number;
	hash: string;
}

export interface ManifestEntry {
	hash: string;
	size: number;
	uploadedAt: string;
}

/**
 * Local record of what was uploaded to one remote target. It is never used to
 * delete anything on the server (deleting belongs to a later phase).
 */
export interface UploadManifest {
	version: 1;
	/** "host:/remote/path/" - a manifest only applies to exactly this target. */
	target: string;
	files: Record<string, ManifestEntry>;
	/** Export that last wrote this manifest, and the plugin version (traceability). */
	exportId?: string;
	pluginVersion?: string;
}

export interface UploadPlan {
	added: LocalFile[];
	changed: LocalFile[];
	unchanged: LocalFile[];
}

export function emptyManifest(target: string): UploadManifest {
	return { version: 1, target, files: {} };
}

/**
 * The manifest as it is stored on the server. Anyone who knows its address can read it, so it
 * holds no server name, account or path; it always belongs to the folder it lies in.
 */
export function remoteManifestJson(manifest: UploadManifest): string {
	const { target: _target, ...rest } = manifest;
	return JSON.stringify(rest, null, 2);
}

/** True if a list on the server still names server, account and path (written up to 0.8.2). */
export function revealsTarget(text: string | null): boolean {
	return text !== null && /"target"\s*:/.test(text);
}

/**
 * Parses a stored manifest. Anything unreadable or for another target counts as "nothing
 * uploaded yet"; a manifest without a target belongs to the folder it was read from.
 */
export function parseManifest(text: string | null, target: string): UploadManifest {
	if (!text) {
		return emptyManifest(target);
	}
	try {
		const data = JSON.parse(text) as Partial<UploadManifest> | null;
		if (!data || data.version !== 1 || (data.target !== undefined && data.target !== target) || typeof data.files !== "object" || !data.files) {
			return emptyManifest(target);
		}
		const files: Record<string, ManifestEntry> = {};
		for (const [rel, e] of Object.entries(data.files)) {
			if (e && typeof e.hash === "string" && typeof e.size === "number") {
				files[rel] = { hash: e.hash, size: e.size, uploadedAt: String(e.uploadedAt ?? "") };
			}
		}
		return { version: 1, target, files };
	} catch {
		return emptyManifest(target);
	}
}

export function planUpload(files: LocalFile[], manifest: UploadManifest): UploadPlan {
	const plan: UploadPlan = { added: [], changed: [], unchanged: [] };
	for (const f of files) {
		const known = manifest.files[f.rel];
		if (!known) {
			plan.added.push(f);
		} else if (known.hash !== f.hash || known.size !== f.size) {
			plan.changed.push(f);
		} else {
			plan.unchanged.push(f);
		}
	}
	return plan;
}

/** Manifest after a successful upload of `uploaded`; entries of files not in this run stay untouched. */
export function applyUploaded(manifest: UploadManifest, uploaded: LocalFile[], now: Date): UploadManifest {
	const files = { ...manifest.files };
	for (const f of uploaded) {
		files[f.rel] = { hash: f.hash, size: f.size, uploadedAt: now.toISOString() };
	}
	return { version: 1, target: manifest.target, files };
}

/** Stable, file-name-safe name for the manifest of a target. */
export function manifestFileName(target: string): string {
	const readable = target
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40);
	return `${readable || "ziel"}-${sha256Hex(target).slice(0, 8)}.json`;
}

export interface LocalDirIO {
	/** Entries of a directory; symbolic links must be reported with isSymlink = true. */
	list(dir: string): Array<{ name: string; isDir: boolean; isSymlink: boolean }>;
	read(path: string): Uint8Array;
}

export interface ExportFiles {
	files: LocalFile[];
	/** Belongs to the export but is not on disk. */
	missing: string[];
	/** Lies in the folder but does not belong to the export: never uploaded. */
	foreign: string[];
}

/**
 * The files of an export (`rels`, from the export record) with hash and size. macOS may show
 * a name in another case or Unicode form than it was written, so names are compared tolerantly
 * if there is no exact match. Symbolic links are never followed.
 */
export function collectExportFiles(root: string, rels: string[], io: LocalDirIO): ExportFiles {
	const base = root.replace(/\/+$/, "");
	const onDisk = new Set<string>();
	const walk = (dir: string): void => {
		for (const e of io.list(dir ? `${base}/${dir}` : base)) {
			const rel = dir ? `${dir}/${e.name}` : e.name;
			if (e.isSymlink || IGNORED_NAMES.has(e.name)) {
				continue;
			}
			if (e.isDir) {
				walk(rel);
			} else {
				onDisk.add(rel);
			}
		}
	};
	walk("");
	const fold = (s: string): string => s.normalize("NFC").toLowerCase();
	const folded = new Map([...onDisk].map((rel) => [fold(rel), rel]));
	const used = new Set<string>();
	const result: ExportFiles = { files: [], missing: [], foreign: [] };
	for (const rel of [...rels].sort((a, b) => a.localeCompare(b))) {
		const actual = onDisk.has(rel) ? rel : folded.get(fold(rel));
		if (actual === undefined) {
			result.missing.push(rel);
			continue;
		}
		used.add(actual);
		const bytes = io.read(`${base}/${actual}`);
		result.files.push({ rel, size: bytes.length, hash: sha256Hex(bytes) });
	}
	result.foreign = [...onDisk].filter((rel) => !used.has(rel)).sort();
	return result;
}

const IGNORED_NAMES = new Set([".DS_Store", "Thumbs.db"]);

/**
 * Collects all files below `root` with hash and size. Dot files (such as
 * .htaccess) are included, symbolic links are skipped, never followed.
 */
export function collectLocalFiles(root: string, io: LocalDirIO): LocalFile[] {
	const out: LocalFile[] = [];
	const walk = (dirAbs: string, relPrefix: string): void => {
		const entries = io.list(dirAbs).sort((a, b) => a.name.localeCompare(b.name));
		for (const e of entries) {
			if (e.isSymlink || IGNORED_NAMES.has(e.name)) {
				continue;
			}
			const abs = `${dirAbs}/${e.name}`;
			const rel = relPrefix ? `${relPrefix}/${e.name}` : e.name;
			if (e.isDir) {
				walk(abs, rel);
			} else {
				const bytes = io.read(abs);
				out.push({ rel, size: bytes.length, hash: sha256Hex(bytes) });
			}
		}
	};
	walk(root.replace(/\/+$/, ""), "");
	return out;
}
