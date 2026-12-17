/**
 * File types that are exported as assets. Anything else linked from a note
 * (html, scripts, executables, unknown extensions) is deliberately NOT exported.
 */
export type MediaKind = "image" | "audio" | "video" | "pdf" | "file";

const KINDS = new Map<string, MediaKind>();
for (const e of ["jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff", "svg", "avif"]) {
	KINDS.set(e, "image");
}
for (const e of ["mp3", "m4a", "wav", "ogg", "oga", "opus", "flac", "aac"]) {
	KINDS.set(e, "audio");
}
for (const e of ["mp4", "webm", "mov", "m4v", "ogv"]) {
	KINDS.set(e, "video");
}
KINDS.set("pdf", "pdf");
for (const e of ["txt", "csv", "zip", "docx", "xlsx", "pptx", "odt", "ods", "odp", "rtf"]) {
	KINDS.set(e, "file");
}

/** Kind of a vault path or URL by its extension (query/fragment ignored); null = not exportable. */
export function mediaKindOf(pathOrUrl: string): MediaKind | null {
	const clean = pathOrUrl.split(/[?#]/)[0].toLowerCase();
	const m = clean.match(/\.([a-z0-9]+)$/);
	return m ? (KINDS.get(m[1]) ?? null) : null;
}

export function isExternalUrl(s: string): boolean {
	return /^https?:\/\//i.test(s.trim());
}
