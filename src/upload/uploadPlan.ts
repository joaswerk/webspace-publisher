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

/** Parses a stored manifest. Anything unreadable or for another target counts as "nothing uploaded yet". */
export function parseManifest(text: string | null, target: string): UploadManifest {
	if (!text) {
		return emptyManifest(target);
	}
	try {
		const data = JSON.parse(text) as Partial<UploadManifest> | null;
		if (!data || data.version !== 1 || data.target !== target || typeof data.files !== "object" || !data.files) {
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
