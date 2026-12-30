import { sha256Hex } from "../util/sha256";
import { ValidationError } from "../errors";
import { sanitizeSvg } from "../security/htmlSanitizer";
import { stripExif } from "./exif";
import { mediaKindOf } from "./fileTypes";

export interface AssetRecord {
	/** Vault source path. */
	sourcePath: string;
	/** Final file name, e.g. "foto.a1b2c3d4.jpg". */
	targetName: string;
	/** SHA-256 content hash (hex). */
	hash: string;
	/** Binary content after EXIF/GPS removal. */
	content: Uint8Array;
}

export interface AssetManifestOptions {
	/** Export images even if metadata cannot be removed (default: false = exclude and warn). */
	allowUnstrippableImages?: boolean;
}

export interface VaultFileResolver {
	/** All file paths in the vault (any extension), forward slashes, vault-relative. */
	listAllFiles(): string[];
}

export interface AssetLookup {
	/** Resolve an embed target (basename, path or vault path) to a vault path; empty array = unresolved. */
	resolve(target: string): string[];
}

export function createAssetLookup(resolver: VaultFileResolver): AssetLookup {
	const all = resolver.listAllFiles();
	const byBase = new Map<string, string[]>();
	for (const f of all) {
		const base = f.split("/").pop() as string;
		const list = byBase.get(base.toLowerCase()) ?? [];
		list.push(f);
		byBase.set(base.toLowerCase(), list);
	}
	return {
		resolve(target: string): string[] {
			const t = target.trim().replace(/^\.?\//, "");
			if (!t || /^https?:\/\//i.test(t)) {
				// External URLs never map to vault files (a same-named local file must not match).
				return [];
			}
			if (all.includes(t)) {
				return [t];
			}
			const byName = byBase.get(t.toLowerCase());
			if (byName && byName.length > 0) {
				return byName;
			}
			if (!t.includes("/")) {
				return [];
			}
			// Path-like reference (e.g. "attachments/pic.png" or "../img/pic.png"):
			// try a suffix match on the vault path, then the bare file name.
			const clean = t.replace(/^(\.\.\/)+/, "").toLowerCase();
			const suffix = all.filter(
				(f) => f.toLowerCase() === clean || f.toLowerCase().endsWith(`/${clean}`),
			);
			if (suffix.length > 0) {
				return suffix;
			}
			const base = (t.split("/").pop() as string).toLowerCase();
			return byBase.get(base) ?? [];
		},
	};
}

/**
 * Build the asset manifest for the referenced assets (plan section 5.4):
 * - file names are sanitized (no separators/traversal/control characters),
 * - content hash in the file name (`name.<hash8>.ext`) distinguishes same-named
 *   files and avoids cache collisions,
 * - identical content reuses one asset.
 */
export function buildAssetManifest(
	sources: Iterable<string>,
	lookup: AssetLookup,
	readBinary: (path: string) => Promise<Uint8Array | null>,
	warn: (sourcePath: string, message: string) => void,
	options: AssetManifestOptions = {},
): Promise<Map<string, AssetRecord>> {
	const jobs: Array<Promise<void>> = [];
	const manifest = new Map<string, AssetRecord>();
	const byTarget = new Map<string, string>();
	for (const source of new Set(sources)) {
		jobs.push(
			(async () => {
				const matches = lookup.resolve(source);
				if (matches.length === 0) {
					warn(source, `Eingebettete Datei "${source}" wurde im Vault nicht gefunden.`);
					return;
				}
				if (matches.length > 1) {
					warn(
						source,
						`Mehrdeutige Datei "${source}" (${matches.join(", ")}) - Asset wird nicht exportiert.`,
					);
					return;
				}
				const vaultPath = matches[0];
				if (manifest.has(vaultPath)) {
					return;
				}
				if (/\.(md|canvas)$/i.test(vaultPath)) {
					warn(vaultPath, `"${vaultPath}" ist eine Notiz oder ein Canvas und wird nicht als Datei exportiert.`);
					return;
				}
				const content = await readBinary(vaultPath);
				if (!content) {
					warn(vaultPath, `Datei "${vaultPath}" konnte nicht gelesen werden.`);
					return;
				}
				let finalContent = content;
				if (/\.(jpe?g|png|gif|webp|bmp|tiff?|avif)$/i.test(vaultPath)) {
					const res = stripExif(content, vaultPath);
					if (res.strippable) {
						finalContent = res.bytes;
					} else if (options.allowUnstrippableImages) {
						warn(
							vaultPath,
							`Metadaten (EXIF/GPS) konnten aus "${vaultPath}" nicht entfernt werden; die Datei wird laut Einstellung trotzdem unverändert exportiert.`,
						);
					} else {
						warn(
							vaultPath,
							`Metadaten (EXIF/GPS) konnten aus "${vaultPath}" nicht entfernt werden (Format nicht unterstützt oder Datei beschädigt) - Bild wird NICHT exportiert. Bitte in JPEG/PNG/WebP umwandeln oder in den Einstellungen den unveränderten Export erlauben.`,
						);
						return;
					}
				} else if (mediaKindOf(vaultPath) === "video") {
					warn(
						vaultPath,
						`Video "${vaultPath}" wird unverändert exportiert. Es kann den Aufnahmeort (GPS) enthalten; das Plugin kann ihn aus Videos nicht entfernen. Bitte vor dem Hochladen prüfen.`,
					);
				} else if (/\.svg$/i.test(vaultPath)) {
					const original = new TextDecoder().decode(content);
					const cleaned = sanitizeSvg(original);
					if (cleaned !== original) {
						warn(
							vaultPath,
							`SVG "${vaultPath}" enthielt aktive Inhalte (Skripte, Event-Handler o. Ä.), die entfernt wurden.`,
						);
						finalContent = new TextEncoder().encode(cleaned);
					}
				}
				const base = sanitizeAssetName(stripExtension(vaultPath.split("/").pop() as string));
				const ext = sanitizeExtension(vaultPath.split(".").pop() as string);
				const hash = sha256Hex(finalContent);
				const short = hash.slice(0, 8);
				const targetName = ext ? `${base}.${short}.${ext}` : `${base}.${short}`;
				const owner = byTarget.get(targetName);
				if (owner !== undefined && owner !== vaultPath) {
					const existing = manifest.get(owner);
					if (existing && existing.hash === hash) {
						manifest.set(vaultPath, existing);
						return;
					}
					throw new ValidationError(
						`Asset-Namenskollision "${targetName}" (${vaultPath} vs. ${owner}) - Export abgebrochen.`,
					);
				}
				byTarget.set(targetName, vaultPath);
				manifest.set(vaultPath, {
					sourcePath: vaultPath,
					targetName,
					hash,
					content: finalContent,
				});
			})(),
		);
	}
	return Promise.all(jobs).then(() => manifest);
}

/** Rebuild a URL for an asset relative to the current page. */
export function assetUrlFor(
	targetName: string,
	relPrefix: string,
	assetsDir: string,
): string {
	const segments = assetsDir.split("/").filter(Boolean).concat(targetName);
	const path = segments.map((s) => encodeURIComponent(s)).join("/");
	return relPrefix ? `${relPrefix}/${path}` : path;
}

export function sanitizeAssetName(base: string): string {
	let s = base.normalize("NFC");
	s = s.replace(/[\\/]/g, "-");
	// eslint-disable-next-line no-control-regex -- control characters are exactly what is removed here
	s = s.replace(/[\u0000-\u001f\u007f]/g, "");
	s = s.replace(/\.{2,}/g, "-");
	s = s.replace(/\s+/g, "-");
	s = s.replace(/[^A-Za-z0-9._-]+/g, "-");
	s = s.replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "");
	if (!s || s === ".") {
		s = "asset";
	}
	return s;
}

function sanitizeExtension(ext: string): string {
	const s = ext.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
	return s === "jpeg" ? "jpg" : s;
}

function stripExtension(name: string): string {
	const i = name.lastIndexOf(".");
	return i > 0 ? name.slice(0, i) : name;
}
