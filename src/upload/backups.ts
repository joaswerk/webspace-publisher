/** Names and retention of the local backup sets of one upload target. */

function pad(n: number): string {
	return String(n).padStart(2, "0");
}

/** `2026-12-18T19-58-00Z` (UTC, sorts chronologically, safe as a folder name). */
export function backupSetName(date: Date): string {
	return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}-${pad(date.getUTCMinutes())}-${pad(date.getUTCSeconds())}Z`;
}

const SET_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;

/** Only folders that look like a backup set, newest first. */
export function sortBackupSets(names: string[]): string[] {
	return names.filter((n) => SET_RE.test(n)).sort().reverse();
}

/** Oldest sets beyond `keep`; the newest set is never returned. */
export function setsToPrune(names: string[], keep: number): string[] {
	const sorted = sortBackupSets(names);
	return sorted.slice(Math.max(1, Math.floor(keep)));
}

/** Folder name for a target such as "ssh-u@host:/www/x/". */
export function targetFolderName(targetKey: string, hash8: string): string {
	const readable = targetKey.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
	return `${readable || "ziel"}-${hash8}`;
}

export interface PublishLogEntry {
	time: string;
	exportId: string;
	pluginVersion: string;
	target: string;
	result: "ok" | "error" | "abort";
	added: string[];
	changed: string[];
	deleted: string[];
	note?: string;
}

/** One JSON line; contains no secrets (only target, file names and result). */
export function formatLogLine(entry: PublishLogEntry): string {
	return `${JSON.stringify(entry)}\n`;
}

export function newExportId(date: Date, random4: string): string {
	return `${backupSetName(date)}-${random4}`;
}
