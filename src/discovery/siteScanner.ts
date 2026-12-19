import { ValidationError } from "../errors";

export const WEB_PUBLISH_ROOT = "_WebPublish";
export const SITES_DIR = `${WEB_PUBLISH_ROOT}/sites`;

export interface SeriesInfo {
	/** Path of the folder relative to the vault root, e.g. "_WebPublish/sites/einfuehrung/reihe-a/unterordner". */
	seriesPath: string;
	/** Folder name, e.g. "unterordner". */
	name: string;
	/** Path of index.md relative to the vault root (the file may not exist yet; see `hasIndexFile`). */
	indexPath: string;
	/** True if index.md exists. Otherwise the folder gets a generated overview page. */
	hasIndexFile: boolean;
	/** Path of the parent folder, or null for a folder directly in the site folder. */
	parentPath: string | null;
}

export interface SiteInfo {
	/** Path of the site folder relative to the vault root. */
	sitePath: string;
	/** Site folder name (site-id), e.g. "einfuehrung". */
	id: string;
	/** Path of _site.md relative to the vault root. */
	siteConfigPath: string;
	series: SeriesInfo[];
}

export interface ScanResult {
	sites: SiteInfo[];
}

/** Folders named like this (at any depth) and everything below are never exported. */
export const EXCLUDE_PREFIX = "%";
/** Reserved folder name directly in a site folder (optional project template). */
const RESERVED_SITE_FOLDERS = new Set(["template"]);

/**
 * A site is a folder under `_WebPublish/sites/<site-id>/` with a `_site.md`.
 * Every folder inside it (any depth) that contains Markdown notes, directly or
 * further down, is part of the site; the folder tree is the menu structure.
 * `index.md` is optional (a missing one is generated), folders starting with
 * `%` and the reserved `template/` folder are skipped. `_site.md` is required
 * configuration and is never published; a site folder with notes but without
 * `_site.md`, or with `_site.md` but without any folder with notes, is a clear
 * error naming the affected folder.
 */
export function scanSites(lister: VaultFileLister): ScanResult {
	const files = lister.listMarkdownFiles();
	const fileSet = new Set(files);
	const siteIds = new Set<string>();
	const foldersBySite = new Map<string, Set<string>>();
	const prefix = `${SITES_DIR}/`;

	for (const file of files) {
		if (!file.startsWith(prefix)) {
			continue;
		}
		const parts = file.slice(prefix.length).split("/");
		const siteId = parts[0];
		if (parts.length === 2 && parts[1] === "_site.md") {
			siteIds.add(siteId);
			continue;
		}
		// parts: [site, folder..., file]; notes directly in the site folder are not part of a folder
		const folders = parts.slice(1, -1);
		if (folders.length === 0) {
			continue;
		}
		if (RESERVED_SITE_FOLDERS.has(folders[0]) || folders.some((f) => f.startsWith(EXCLUDE_PREFIX))) {
			continue;
		}
		siteIds.add(siteId);
		const set = foldersBySite.get(siteId) ?? new Set<string>();
		for (let i = 1; i <= folders.length; i++) {
			set.add(folders.slice(0, i).join("/"));
		}
		foldersBySite.set(siteId, set);
	}

	if (siteIds.size === 0) {
		throw new ValidationError(
			`Keine Sites gefunden: Unter "${SITES_DIR}/<site-id>/" wurde kein Ordner mit _site.md bzw. einem Unterordner mit Notizen gefunden.`,
		);
	}

	const problems: string[] = [];
	const sites: SiteInfo[] = [];
	for (const id of [...siteIds].sort()) {
		const sitePath = `${SITES_DIR}/${id}`;
		const siteConfigPath = `${sitePath}/_site.md`;
		const hasConfig = fileSet.has(siteConfigPath);
		const series: SeriesInfo[] = [...(foldersBySite.get(id) ?? [])]
			.sort((a, b) => a.localeCompare(b, "de"))
			.map((rel) => {
				const i = rel.lastIndexOf("/");
				const seriesPath = `${sitePath}/${rel}`;
				return {
					seriesPath,
					name: i === -1 ? rel : rel.slice(i + 1),
					indexPath: `${seriesPath}/index.md`,
					hasIndexFile: fileSet.has(`${seriesPath}/index.md`),
					parentPath: i === -1 ? null : `${sitePath}/${rel.slice(0, i)}`,
				};
			});
		if (!hasConfig && series.length > 0) {
			problems.push(
				`_site.md fehlt im Site-Ordner "${sitePath}". Bitte eine _site.md mit den Projektangaben anlegen (siehe Anleitung); ohne sie wird nichts exportiert.`,
			);
			continue;
		}
		if (series.length === 0) {
			problems.push(
				`Site "${id}" (${sitePath}) enthält keinen Unterordner mit Notizen. Lege einen Ordner mit mindestens einer Notiz an (Ordner mit % am Anfang werden nie exportiert).`,
			);
			continue;
		}
		sites.push({ sitePath, id, siteConfigPath, series });
	}

	if (problems.length > 0) {
		throw new ValidationError(problems.join("\n"));
	}

	return { sites };
}

/**
 * Folders that have notes (directly or below) but no `index.md`: the places
 * where an index page can be created. Same rules as `scanSites`.
 */
export function findMissingIndexPages(lister: VaultFileLister): Array<{ folderPath: string; indexPath: string; name: string }> {
	const files = lister.listMarkdownFiles();
	const fileSet = new Set(files);
	const prefix = `${SITES_DIR}/`;
	const result: Array<{ folderPath: string; indexPath: string; name: string }> = [];
	const seen = new Set<string>();
	for (const file of files) {
		if (!file.startsWith(prefix)) {
			continue;
		}
		const parts = file.slice(prefix.length).split("/");
		const folders = parts.slice(1, -1);
		if (folders.length === 0 || RESERVED_SITE_FOLDERS.has(folders[0]) || folders.some((f) => f.startsWith(EXCLUDE_PREFIX))) {
			continue;
		}
		for (let i = 1; i <= folders.length; i++) {
			const folderPath = `${prefix}${parts[0]}/${folders.slice(0, i).join("/")}`;
			if (seen.has(folderPath)) {
				continue;
			}
			seen.add(folderPath);
			const indexPath = `${folderPath}/index.md`;
			if (!fileSet.has(indexPath)) {
				result.push({ folderPath, indexPath, name: folders[i - 1] });
			}
		}
	}
	return result.sort((a, b) => a.folderPath.localeCompare(b.folderPath, "de"));
}

/** Readable title from a folder name: "reihe-a" -> "Reihe A", "01_einstieg" -> "Einstieg". */
export function prettifyFolderName(name: string): string {
	const cleaned = name
		.replace(/^\d+[-_. ]+/, "")
		.replace(/[-_]+/g, " ")
		.trim();
	const base = cleaned || name;
	return base
		.split(" ")
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(" ");
}

/** Content of a newly created folder index page. */
export function indexPageTemplate(folderName: string): string {
	return `---\ntitle: "${prettifyFolderName(folderName).replace(/"/g, "'")}"\noverview: true\n---\n\nSERIES_LIST\n`;
}

interface VaultFileLister {
	/** All markdown file paths in the vault, forward-slash separated, relative to vault root. */
	listMarkdownFiles(): string[];
}
