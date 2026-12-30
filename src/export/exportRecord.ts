import { YamlParser } from "../config/frontmatter";
import { parseArticleFrontmatter } from "../config/siteConfig";

/**
 * Record of what the plugin itself wrote into one export folder. It lets an export remove its
 * own outdated files (and nothing else) and tells the upload which files belong to the export.
 * It lies next to the export folders, never inside one, so it is never published.
 */
export const RECORD_DIR = ".webspace-publisher";

/** page = from a note, asset = image/file used by pages, site = style sheet, sitemap, favicon … */
export type ExportedKind = "page" | "asset" | "site";

export interface ExportedFile {
	kind: ExportedKind;
	/** Vault path of the note or file it was made from (absent for generated files). */
	source?: string;
	/** Also used by a copied HTML snippet: stays until the user removes it. */
	snippet?: boolean;
}

export interface ExportRecord {
	version: 1;
	/** False until the whole folder was exported once with this record. */
	complete: boolean;
	/** Path relative to the export folder -> origin. */
	files: Record<string, ExportedFile>;
}

/** Record file of an export folder such as "einfuehrung" or "shares/s/<token>". */
export function recordPath(exportDir: string): string {
	return `${RECORD_DIR}/${exportDir.split("/").map(encodeURIComponent).join("__")}.json`;
}

function isSafeRel(rel: string): boolean {
	return rel !== "" && !rel.startsWith("/") && !rel.includes("\\") && !rel.split("/").some((p) => p === "" || p === "." || p === "..");
}

/** Notes and canvases are never published as files; an entry for one makes nothing uploadable. */
const ORIGINAL_NOTE_RE = /\.(md|canvas)$/i;

/** Null if there is no readable record. Unsafe paths are dropped. */
export function parseRecord(text: string | null): ExportRecord | null {
	if (!text) {
		return null;
	}
	try {
		const data = JSON.parse(text) as Partial<ExportRecord> | null;
		if (!data || data.version !== 1 || typeof data.files !== "object" || !data.files) {
			return null;
		}
		const files: Record<string, ExportedFile> = {};
		for (const [rel, f] of Object.entries(data.files)) {
			if (f && isSafeRel(rel) && !ORIGINAL_NOTE_RE.test(rel) && (f.kind === "page" || f.kind === "asset" || f.kind === "site")) {
				files[rel] = {
					kind: f.kind,
					...(typeof f.source === "string" ? { source: f.source } : {}),
					...(f.snippet === true ? { snippet: true } : {}),
				};
			}
		}
		return { version: 1, complete: data.complete === true, files };
	} catch {
		return null;
	}
}

export interface RecordTarget {
	readText(path: string): Promise<string | null>;
	writeText(path: string, content: string): Promise<void>;
	ensureDir(path: string): Promise<void>;
	remove(path: string): Promise<void>;
}

export async function readRecord(target: RecordTarget, exportDir: string): Promise<ExportRecord | null> {
	return parseRecord(await target.readText(recordPath(exportDir)));
}

async function writeRecord(target: RecordTarget, exportDir: string, record: ExportRecord): Promise<void> {
	await target.ensureDir(RECORD_DIR);
	await target.writeText(recordPath(exportDir), `${JSON.stringify(record, null, "\t")}\n`);
}

/**
 * Updates the record after an export and removes the plugin's own files that are no longer
 * current. `keep` decides for a partial export which earlier files are still valid.
 * Returns the removed files. Files the record does not know are never touched.
 */
export async function finishExport(
	target: RecordTarget,
	exportDir: string,
	current: Record<string, ExportedFile>,
	options: { full: boolean; keep?: (rel: string, file: ExportedFile) => boolean },
): Promise<string[]> {
	const previous = await readRecord(target, exportDir);
	const files: Record<string, ExportedFile> = { ...current };
	const outdated: string[] = [];
	for (const [rel, file] of Object.entries(previous?.files ?? {})) {
		if (files[rel]) {
			if (file.snippet) {
				files[rel] = { ...files[rel], snippet: true };
			}
		} else if (file.snippet || (!options.full && options.keep?.(rel, file))) {
			files[rel] = file;
		} else {
			outdated.push(rel);
		}
	}
	// The record first: if removing fails, the leftover is at least never uploaded.
	await writeRecord(target, exportDir, {
		version: 1,
		complete: options.full || previous?.complete === true,
		files,
	});
	// macOS and Windows do not distinguish upper and lower case in file names.
	const inUse = new Set(Object.keys(files).map((f) => f.toLowerCase()));
	const removed: string[] = [];
	for (const rel of outdated) {
		if (!inUse.has(rel.toLowerCase())) {
			await target.remove(`${exportDir}/${rel}`);
			removed.push(rel);
		}
	}
	return removed.sort();
}

/** Registers files a copied snippet needs, so they are uploaded and not cleaned up. */
export async function addSnippetFiles(
	target: RecordTarget,
	exportDir: string,
	assets: Array<{ rel: string; source: string }>,
): Promise<void> {
	const record = (await readRecord(target, exportDir)) ?? { version: 1 as const, complete: false, files: {} };
	for (const a of assets) {
		record.files[a.rel] = { ...(record.files[a.rel] ?? { kind: "asset", source: a.source }), snippet: true };
	}
	await writeRecord(target, exportDir, record);
}

/**
 * Notes whose exported page must not be uploaded any more: since the export they became a
 * draft or snippet-only, lost their overview page, or were deleted or moved. A share only
 * depends on draft and on the note still being there.
 */
export async function withdrawnNotes(
	record: ExportRecord,
	readNote: (path: string) => Promise<string | null>,
	parseYaml: YamlParser,
	isShare: boolean,
): Promise<string[]> {
	const result = new Set<string>();
	for (const file of Object.values(record.files)) {
		if (file.kind !== "page" || !file.source) {
			continue;
		}
		const raw = await readNote(file.source);
		if (raw === null) {
			result.add(file.source);
			continue;
		}
		try {
			const fm = parseArticleFrontmatter(raw, parseYaml);
			const isIndex = file.source.endsWith("/index.md");
			if (fm.draft || (!isShare && (isIndex ? !fm.overview : fm.snippetOnly))) {
				result.add(file.source);
			}
		} catch {
			// Unreadable properties: nobody can tell whether the note is a draft.
			result.add(file.source);
		}
	}
	return [...result].sort();
}
