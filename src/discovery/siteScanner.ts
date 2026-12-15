import { ValidationError } from "../errors";

export const WEB_PUBLISH_ROOT = "_WebPublish";
export const SITES_DIR = `${WEB_PUBLISH_ROOT}/sites`;

export interface SeriesInfo {
	/** Path of the series folder relative to the vault root, e.g. "_WebPublish/sites/einfuehrung/reihe-a". */
	seriesPath: string;
	/** Series folder name, e.g. "reihe-a". */
	name: string;
	/** Path of index.md relative to the vault root. */
	indexPath: string;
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

/**
 * A site is any folder under `_WebPublish/sites/<site-id>/` that contains a
 * series (a direct subfolder with `index.md`). `_site.md` is required
 * configuration and is never published; a site folder with series but without
 * `_site.md`, or with `_site.md` but without a series, is a clear error naming
 * the affected folder (plan sections 2 and 4). Deeper nesting inside a series
 * folder is ignored.
 */
export function scanSites(lister: VaultFileLister): ScanResult {
	const files = lister.listMarkdownFiles();
	const siteIds = new Set<string>();
	const seriesBySite = new Map<string, SeriesInfo[]>();
	const seriesSites = new Set<string>();

	for (const file of files) {
		const m = file.match(
			new RegExp(`^${escapeRe(SITES_DIR)}/([^/]+)/(?:([^/]+)/index\\.md|_site\\.md)$`),
		);
		if (!m) {
			continue;
		}
		const siteId = m[1];
		siteIds.add(siteId);
		if (m[2] !== undefined) {
			seriesSites.add(siteId);
			const list = seriesBySite.get(siteId) ?? [];
			list.push({
				seriesPath: `${SITES_DIR}/${siteId}/${m[2]}`,
				name: m[2],
				indexPath: file,
			});
			seriesBySite.set(siteId, list);
		}
	}

	if (siteIds.size === 0) {
		throw new ValidationError(
			`Keine Sites gefunden: Unter "${SITES_DIR}/<site-id>/" wurde kein Ordner mit _site.md bzw. einer Serie (Unterordner mit index.md) gefunden.`,
		);
	}

	const problems: string[] = [];
	const sites: SiteInfo[] = [];
	for (const id of [...siteIds].sort()) {
		const sitePath = `${SITES_DIR}/${id}`;
		const siteConfigPath = `${sitePath}/_site.md`;
		const hasConfig = files.includes(siteConfigPath);
		const series = (seriesBySite.get(id) ?? []).sort((a, b) =>
			a.name.localeCompare(b.name),
		);
		if (!hasConfig && series.length > 0) {
			problems.push(
				`_site.md fehlt im Site-Ordner "${sitePath}". Bitte eine _site.md mit den Projektangaben anlegen (siehe Projektplan Abschnitt 4); ohne sie wird nichts exportiert.`,
			);
			continue;
		}
		if (series.length === 0) {
			problems.push(
				`Site "${id}" (${sitePath}) enthält keine Serie: Es wird ein Unterordner mit index.md benötigt.`,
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

interface VaultFileLister {
	/** All markdown file paths in the vault, forward-slash separated, relative to vault root. */
	listMarkdownFiles(): string[];
}

function escapeRe(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
