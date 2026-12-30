import {
	AssetLookup,
	AssetRecord,
	assetUrlFor,
	buildAssetManifest,
	createAssetLookup,
} from "../assets/assetManager";
import {
	ArticleFrontmatter,
	LegalDefaults,
	parseArticleFrontmatter,
	parseSiteConfig,
	SiteConfig,
} from "../config/siteConfig";
import { downloadExternalAssets, ExternalFetcher, withExternalAssets } from "../assets/externalAssets";
import { YamlParser } from "../config/frontmatter";
import { prettifyFolderName, SiteInfo } from "../discovery/siteScanner";
import { CollisionError } from "../errors";
import { assignSlugs, slugify } from "../slug";
import {
	BuildWarning,
	NoteTarget,
	linkUrlFor,
	resolveWikilinksInSource,
} from "../render/linkResolver";
import { replaceTemplatePlaceholders } from "../render/placeholder";
import { replaceSeriesList, SeriesListEntry } from "../render/postprocess";
import { resolveTemplate, TemplateReader } from "../templates/templateResolver";
import { escapeAttr, escapeHtml } from "../util/html";
import { prepareImageSyntax } from "../render/imageText";
import { articleFeatureCss } from "../render/articleCss";
import { preserveBlankLines } from "../render/blankLines";
import {
	DEFAULT_BODY_CLASS,
	DEFAULT_CONTENT_CLASS,
	loadMainSite,
	MainSiteCache,
	MainSiteData,
	renderSiteHeader,
	SITE_MENU_SCRIPT,
} from "../site/mainSite";
import { buildFolderNav, childFolders, compareOrder, effectiveNavLayout, LoadedFolderRef } from "../site/folderNav";
import { adaptTemplateForMainSite, buildHeadExtra, insertIntoHead, mergeLook } from "../site/pageChrome";
import { prepareSiteStyles, SiteStylesResult } from "../site/siteStyles";
import { ExportedFile, finishExport, RecordTarget } from "./exportRecord";
import {
	buildLegalFooter,
	buildMetaLine,
	collectEmbeds,
	createPageContext,
	descriptionFrom,
	encodePath,
	finalizeRenderedHtml,
	PageAssets,
	UNCLEAR_COMMENT_WARNING,
} from "./pagePipeline";

/** Read-only access to the vault (notes, templates, assets, favicon). */
export interface SourceIO extends TemplateReader {
	readBinary(path: string): Promise<Uint8Array | null>;
}

/**
 * Write access to the export target. All paths are relative to the export
 * root that the implementation was created with (e.g. "<site-id>/style.css").
 */
export interface TargetIO extends RecordTarget {
	writeText(path: string, content: string): Promise<void>;
	writeBinary(path: string, content: Uint8Array): Promise<void>;
	ensureDir(path: string): Promise<void>;
	/** Null if the file does not exist. */
	readText(path: string): Promise<string | null>;
	/** Deletes one file; a missing file is not an error. */
	remove(path: string): Promise<void>;
}

export interface PageRenderer {
	/** `warn` reports anything the renderer could not complete (async embeds, diagrams). */
	render(
		markdown: string,
		sourcePath: string,
		warn?: (message: string) => void,
		/** Which vault notes may appear as embeds, at any depth; default: none. */
		isPublished?: (path: string) => boolean,
	): Promise<string>;
}

export interface BuildOptions {
	parseYaml: YamlParser;
	legalDefaults: LegalDefaults;
	/** Export images although EXIF/GPS cannot be removed (default: false). */
	allowUnstrippableImages?: boolean;
	/** Downloader for `export_external_assets: true`; absent = original URLs stay. */
	externalFetcher?: ExternalFetcher;
	/** Cache for the main website data (`main_site`); last good result is used when it is unreachable. */
	mainSiteCache?: MainSiteCache;
}

export interface BuiltPage {
	outputPath: string;
	title: string;
}

export interface BuildReport {
	siteId: string;
	written: string[];
	/** Outdated files of earlier exports that were removed from the export folder. */
	removed: string[];
	warnings: BuildWarning[];
	excludedDrafts: string[];
	/** Notes marked `snippet_only: true`; they are not published as site pages. */
	excludedSnippetOnly: string[];
	/** Externally downloaded files (site option export_external_assets): source URL and exported file name. */
	externalAssets: Array<{ url: string; file: string }>;
	assets: Array<{ source: string; target: string }>;
	series: Array<{ name: string; articles: Array<{ title: string; file: string }> }>;
	/** Index pages the plugin created in the vault before this export (set by the caller). */
	createdIndexPages?: string[];
	templateHtmlOrigin: string;
	templateStyleOrigin: string;
}

export interface SiteBuildInput {
	/** The complete site with ALL series (menu, links and sitemap need them). */
	site: SiteInfo;
	/**
	 * If set, only these series are written (partial export). Menu, series
	 * links and sitemap are still built from all series of the site.
	 */
	onlySeriesPaths?: string[];
	/** All markdown file paths in the vault, vault-relative, forward slashes. */
	markdownFiles: string[];
	/** All file paths in the vault (any type), vault-relative. */
	allFiles: string[];
}

interface LoadedNote {
	vaultPath: string;
	fileName: string;
	baseName: string;
	frontmatter: ArticleFrontmatter;
	isIndex: boolean;
}

interface LoadedFolder extends LoadedFolderRef {
	notes: LoadedNote[];
	indexFm: ArticleFrontmatter;
	indexRaw: string;
}

export async function buildSite(
	input: SiteBuildInput,
	source: SourceIO,
	target: TargetIO,
	renderer: PageRenderer,
	options: BuildOptions,
): Promise<BuildReport> {
	const { site, markdownFiles, allFiles } = input;
	const warnings: BuildWarning[] = [];
	const warn = (sourcePath: string, message: string) =>
		warnings.push({ sourcePath, message });

	const configRaw = await source.readText(site.siteConfigPath);
	if (configRaw === null) {
		throw new Error(
			`_site.md fehlt: "${site.siteConfigPath}" konnte nicht gelesen werden. Bitte die Projektkonfiguration anlegen.`,
		);
	}
	const config = parseSiteConfig(
		configRaw,
		site.sitePath,
		options.parseYaml,
		options.legalDefaults,
	);

	const templateSet = await resolveTemplate(
		{ templateDir: config.templateDir, sitePath: site.sitePath },
		source,
	);

	let lookup: AssetLookup = createAssetLookup({ listAllFiles: () => allFiles });

	// Main website (main_site): menu, footer, stylesheets - read at every export.
	let mainSite: MainSiteData | null = null;
	let siteStyles: SiteStylesResult | null = null;
	if (config.mainSiteUrl) {
		const warnMain = (m: string) => warn(site.siteConfigPath, m);
		mainSite = await loadMainSite(config.mainSiteUrl, options.externalFetcher, options.mainSiteCache, warnMain);
		if (mainSite) {
			siteStyles = await prepareSiteStyles(
				mainSite.stylesheets,
				config.cssMode,
				options.externalFetcher,
				warnMain,
			);
			if (mainSite.foreignStylesheets.length > 0) {
				warnMain(
					`Stylesheets anderer Hosts auf der Hauptseite wurden ignoriert: ${mainSite.foreignStylesheets.join(", ")}.`,
				);
			}
		}
	}

	const buildRoot = `${site.id}`;
	// Folder slugs are unique among siblings; a nested folder's output path is
	// "<parent slug>/<own slug>".
	const folderSlugs = new Map<string, string>();
	const parentKeys = [...new Set(site.series.map((s) => s.parentPath))];
	for (const parent of parentKeys) {
		const siblings = site.series.filter((s) => s.parentPath === parent);
		try {
			for (const [key, slug] of assignSlugs(siblings.map((s) => ({ key: s.seriesPath, label: s.name })))) {
				folderSlugs.set(key, slug);
			}
		} catch (e) {
			if (e instanceof CollisionError) {
				throw new CollisionError(
					`Ordner "${parent ?? site.sitePath}": ${e.message}`,
				);
			}
			throw e;
		}
	}
	const fullSlugs = new Map<string, string>();
	for (const folder of [...site.series].sort((a, b) => a.seriesPath.split("/").length - b.seriesPath.split("/").length)) {
		const own = folderSlugs.get(folder.seriesPath) as string;
		const parentSlug = folder.parentPath ? fullSlugs.get(folder.parentPath) : undefined;
		fullSlugs.set(folder.seriesPath, parentSlug ? `${parentSlug}/${own}` : own);
	}

	const loadedSeries: LoadedFolder[] = [];
	const snippetOnly: string[] = [];
	const draftNotes: Array<{ path: string; seriesPath: string; unknown: string | undefined; isIndex: boolean }> = [];

	for (const series of site.series) {
		const seriesSlug = fullSlugs.get(series.seriesPath) as string;
		const notes: LoadedNote[] = [];
		for (const file of markdownFiles) {
			if (!file.startsWith(`${series.seriesPath}/`) || file === series.indexPath) {
				continue;
			}
			const rest = file.slice(series.seriesPath.length + 1);
			if (rest.includes("/")) {
				continue;
			}
			const raw = await source.readText(file);
			if (raw === null) {
				warn(file, `Notiz "${file}" konnte nicht gelesen werden und wird übersprungen.`);
				continue;
			}
			const fm = parseArticleFrontmatter(raw, options.parseYaml);
			if (fm.draft) {
				draftNotes.push({ path: file, seriesPath: series.seriesPath, unknown: fm.draftUnknown, isIndex: false });
				continue;
			}
			if (fm.snippetOnly) {
				snippetOnly.push(file);
				continue;
			}
			notes.push({
				vaultPath: file,
				fileName: rest,
				baseName: rest.replace(/\.md$/i, ""),
				frontmatter: fm,
				isIndex: false,
			});
		}
		// A missing index.md is a generated overview page (SERIES_LIST only).
		const indexRaw = series.hasIndexFile
			? await source.readText(series.indexPath)
			: `---\ntitle: "${prettifyFolderName(series.name).replace(/"/g, "'")}"\n---\n\nSERIES_LIST\n`;
		if (indexRaw === null) {
			throw new Error(`index.md des Ordners konnte nicht gelesen werden: "${series.indexPath}".`);
		}
		const indexFm = parseArticleFrontmatter(indexRaw, options.parseYaml);
		if (indexFm.draft) {
			draftNotes.push({ path: series.indexPath, seriesPath: series.seriesPath, unknown: indexFm.draftUnknown, isIndex: true });
		}
		notes.sort((a, b) =>
			compareOrder(a.frontmatter.order, b.frontmatter.order, a.fileName, b.fileName),
		);
		loadedSeries.push({
			name: series.name,
			slug: seriesSlug,
			seriesPath: series.seriesPath,
			parentPath: series.parentPath,
			relPath: series.seriesPath.slice(site.sitePath.length + 1),
			title: indexFm.title || series.name,
			order: indexFm.order,
			// A draft index.md has no page of its own; the folder stays a heading for its other notes.
			hasPage: indexFm.overview && !indexFm.draft,
			navLayout: indexFm.navLayout,
			notes,
			indexFm,
			indexRaw,
		});
	}

	// Slugs only have to be unique within one series: every series has its own
	// output folder, so identical file names in different series do not clash.
	const articleSlugs = new Map<string, string>();
	for (const s of loadedSeries) {
		const entries: Array<{ key: string; label: string }> = [
			{ key: `${s.seriesPath}/index.md`, label: "index" },
		];
		for (const n of s.notes) {
			entries.push({
				key: n.vaultPath,
				label: n.frontmatter.slug || n.baseName,
			});
		}
		try {
			for (const [key, slug] of assignSlugs(entries)) {
				articleSlugs.set(key, slug);
			}
		} catch (e) {
			if (e instanceof CollisionError) {
				throw new CollisionError(`Serie "${s.name}": ${e.message}`);
			}
			throw e;
		}
	}

	const selectedSeries = input.onlySeriesPaths
		? loadedSeries.filter((s) => input.onlySeriesPaths?.includes(s.seriesPath))
		: loadedSeries;

	const noteTargets = new Map<string, NoteTarget>();
	const byBase = new Map<string, NoteTarget[]>();
	for (const s of loadedSeries) {
		if (s.hasPage) {
			const indexOut = `${s.slug}/index.html`;
			const indexTarget: NoteTarget = {
				path: `${s.seriesPath}/index.md`,
				title: s.name,
				outputFile: indexOut,
			};
			noteTargets.set(indexTarget.path, indexTarget);
			pushTarget(byBase, s.name, indexTarget);
		}
		for (const n of s.notes) {
			const slug = articleSlugs.get(n.vaultPath) as string;
			const target: NoteTarget = {
				path: n.vaultPath,
				title: n.frontmatter.title || n.baseName,
				outputFile: `${s.slug}/${slug}.html`,
			};
			noteTargets.set(n.vaultPath, target);
			pushTarget(byBase, n.baseName, target);
		}
	}

	function resolveNote(target: string): NoteTarget[] | "ambiguous" {
		const t = target.trim().replace(/\.md$/i, "");
		const exact = noteTargets.get(t) ?? noteTargets.get(`${t}.md`);
		if (exact) {
			return [exact];
		}
		const matches = byBase.get(t.toLowerCase()) ?? [];
		return matches.length > 1 ? "ambiguous" : matches;
	}

	const drafts: string[] = [];
	for (const d of draftNotes) {
		if (!selectedSeries.some((s) => s.seriesPath === d.seriesPath)) {
			continue;
		}
		drafts.push(d.path);
		if (d.unknown !== undefined) {
			warn(d.path, `draft: "${d.unknown}" ist weder true noch false. Die Notiz zählt vorsichtshalber als Entwurf und wird nicht exportiert. Zum Veröffentlichen draft: false setzen.`);
		}
		if (d.isIndex) {
			warn(d.path, "Die Übersichtsseite ist ein Entwurf und wird nicht exportiert. Der Ordner erscheint im Menü nur als Überschrift, seine übrigen Notizen werden veröffentlicht.");
		}
	}

	/** Files (and external URLs) the published pages of these folders show. */
	const collectReferences = (folders: LoadedFolder[], refs: Set<string>, urls?: Set<string>): void => {
		for (const s of folders) {
			for (const fm of [...(s.hasPage ? [s.indexFm] : []), ...s.notes.map((n) => n.frontmatter)]) {
				collectEmbeds(fm.cautiousBody, resolveNote, lookup, refs, urls);
				const lookHere = mergeLook(config.look, fm.look);
				for (const img of [lookHere.banner, lookHere.backgroundImage]) {
					if (img) {
						refs.add(img);
					}
				}
			}
		}
	};
	const embedRefs = new Set<string>();
	const externalUrls = new Set<string>();
	collectReferences(selectedSeries, embedRefs, config.exportExternalAssets ? externalUrls : undefined);

	const external = config.exportExternalAssets
		? await downloadExternalAssets(externalUrls, options.externalFetcher, warn)
		: undefined;
	if (external) {
		lookup = withExternalAssets(lookup, external);
		for (const url of external.virtualByUrl.keys()) {
			embedRefs.add(url);
		}
	}

	const manifest = await buildAssetManifest(
		embedRefs,
		lookup,
		async (path) => external?.bytesByVirtual.get(path) ?? (await source.readBinary(path)),
		warn,
		{ allowUnstrippableImages: options.allowUnstrippableImages },
	);

	const written: string[] = [];
	const writtenSet = new Set<string>();
	const exported: Record<string, ExportedFile> = {};
	async function recordWrite(path: string, origin: ExportedFile = { kind: "site" }): Promise<void> {
		exported[path.slice(buildRoot.length + 1)] = origin;
		if (!writtenSet.has(path)) {
			written.push(path);
			writtenSet.add(path);
		}
	}

	const pageOutDir = (relOut: string) => {
		const i = relOut.lastIndexOf("/");
		return i === -1 ? buildRoot : `${buildRoot}/${relOut.slice(0, i)}`;
	};

	/** Folders whose overview page comes from a real index.md (not a generated one). */
	const indexFiles = new Set(site.series.filter((s) => s.hasIndexFile).map((s) => s.seriesPath));
	for (const s of selectedSeries) {
		for (const n of s.notes) {
			const slug = articleSlugs.get(n.vaultPath) as string;
			const relOut = `${s.slug}/${slug}.html`;
			await target.ensureDir(pageOutDir(relOut));
			const html = await renderNote({
				notePath: n.vaultPath,
				frontmatter: n.frontmatter,
				fallbackTitle: n.baseName,
				relOut,
				config,
				series: s,
				position: null,
				resolveNote,
				lookup,
				manifest,
				renderer,
				warn,
				templateSet,
				loadedSeries,
				mainSite,
				siteStyles,
			});
			await target.writeText(`${buildRoot}/${relOut}`, html);
			await recordWrite(`${buildRoot}/${relOut}`, { kind: "page", source: n.vaultPath });
		}

		if (!s.hasPage) {
			continue;
		}
		const indexSlug = articleSlugs.get(`${s.seriesPath}/index.md`) as string;
		const indexRel = `${s.slug}/${indexSlug === "index" ? "index" : indexSlug}.html`;
		await target.ensureDir(pageOutDir(indexRel));
		const indexHtml = await renderNote({
			notePath: `${s.seriesPath}/index.md`,
			frontmatter: s.indexFm,
			fallbackTitle: s.name,
			relOut: indexRel,
			config,
			series: s,
			position: null,
			isSeriesIndex: true,
			resolveNote,
			lookup,
			manifest,
			renderer,
			warn,
			templateSet,
			loadedSeries,
			mainSite,
			siteStyles,
		});
		await target.writeText(`${buildRoot}/${indexRel}`, indexHtml);
		await recordWrite(`${buildRoot}/${indexRel}`, {
			kind: "page",
			...(indexFiles.has(s.seriesPath) ? { source: `${s.seriesPath}/index.md` } : {}),
		});
	}

	const assetsDir = `${buildRoot}/assets`;
	await target.ensureDir(assetsDir);
	const assets: BuildReport["assets"] = [];
	for (const record of manifest.values()) {
		if (manifestSourcesByTarget(manifest).get(record.targetName) !== record.sourcePath) {
			continue;
		}
		await target.writeBinary(`${assetsDir}/${record.targetName}`, record.content);
		await recordWrite(`${assetsDir}/${record.targetName}`, { kind: "asset", source: record.sourcePath });
		assets.push({ source: record.sourcePath, target: record.targetName });
	}

	await target.ensureDir(buildRoot);
	await target.writeText(`${buildRoot}/style.css`, templateSet.styleCss);
	await recordWrite(`${buildRoot}/style.css`);

	for (const f of siteStyles?.files ?? []) {
		const dir = f.path.slice(0, f.path.lastIndexOf("/"));
		await target.ensureDir(`${buildRoot}/${dir}`);
		if (f.bytes) {
			await target.writeBinary(`${buildRoot}/${f.path}`, f.bytes);
		} else {
			await target.writeText(`${buildRoot}/${f.path}`, f.text ?? "");
		}
		await recordWrite(`${buildRoot}/${f.path}`);
	}

	if (config.favicon) {
		const favPath = `${site.sitePath}/${config.favicon.replace(/^\//, "")}`;
		const fav = await source.readBinary(favPath);
		if (fav) {
			const favRel = config.favicon.replace(/^\//, "");
			await target.ensureDir(pageOutDir(favRel));
			await target.writeBinary(`${buildRoot}/${favRel}`, fav);
			await recordWrite(`${buildRoot}/${favRel}`);
		} else {
			warn(config.favicon, `Favicon "${favPath}" wurde nicht gefunden.`);
		}
	}

	if (config.indexed && !/noindex/i.test(config.robots)) {
		const urls: string[] = [];
		for (const s of loadedSeries) {
			if (s.hasPage) {
				urls.push(`${config.publicBaseUrl}${encodePath(`${s.slug}/index.html`)}`);
			}
			for (const n of s.notes) {
				const slug = articleSlugs.get(n.vaultPath) as string;
				urls.push(`${config.publicBaseUrl}${encodePath(`${s.slug}/${slug}.html`)}`);
			}
		}
		const today = new Date().toISOString().slice(0, 10);
		const sitemap =
			`<?xml version="1.0" encoding="UTF-8"?>\n` +
			`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
			urls
				.map(
					(u) =>
						`\t<url>\n\t\t<loc>${escapeHtml(u)}</loc>\n\t\t<lastmod>${today}</lastmod>\n\t</url>`,
				)
				.join("\n") +
			`\n</urlset>\n`;
		await target.writeText(`${buildRoot}/sitemap.xml`, sitemap);
		await recordWrite(`${buildRoot}/sitemap.xml`);
	}

	// Remove own files that are no longer current. A partial export knows all valid pages, but
	// not the exact files of the other folders: those stay as long as a published note uses them.
	const full = input.onlySeriesPaths === undefined;
	const validPages = new Set([...noteTargets.values()].map((t) => t.outputFile));
	const usedSources = new Set<string>();
	if (!full) {
		const refs = new Set<string>();
		collectReferences(loadedSeries, refs);
		for (const ref of refs) {
			lookup.resolve(ref).forEach((path) => usedSources.add(path));
		}
	}
	const removed = await finishExport(target, buildRoot, exported, {
		full,
		keep: (rel, file) =>
			file.kind === "page"
				? validPages.has(rel)
				: file.kind === "asset" && file.source !== undefined && (file.source.startsWith("external/") || usedSources.has(file.source)),
	});

	return {
		siteId: site.id,
		written,
		removed: removed.map((rel) => `${buildRoot}/${rel}`),
		warnings,
		excludedDrafts: drafts,
		excludedSnippetOnly: snippetOnly.filter((p) =>
			selectedSeries.some(
				(s) => p.startsWith(`${s.seriesPath}/`) && !p.slice(s.seriesPath.length + 1).includes("/"),
			),
		),
		externalAssets: external
			? [...external.virtualByUrl].flatMap(([url, virtual]) => {
					const rec = manifest.get(virtual);
					return rec ? [{ url, file: rec.targetName }] : [];
				})
			: [],
		assets,
		series: selectedSeries.map((s) => ({
			name: s.relPath,
			articles: s.notes.map((n) => ({
				title: n.frontmatter.title || n.baseName,
				file: `${s.slug}/${articleSlugs.get(n.vaultPath)}.html`,
			})),
		})),
		templateHtmlOrigin: templateSet.htmlOrigin,
		templateStyleOrigin: templateSet.styleOrigin,
	};
}

function manifestSourcesByTarget(
	manifest: Map<string, AssetRecord>,
): Map<string, string> {
	const m = new Map<string, string>();
	for (const record of manifest.values()) {
		if (!m.has(record.targetName) || m.get(record.targetName) === record.sourcePath) {
			m.set(record.targetName, record.sourcePath);
		}
	}
	return m;
}

function folderListEntry(
	folder: LoadedFolder,
	all: LoadedFolder[],
	relPrefix: string,
	resolveNote: (t: string) => NoteTarget[] | "ambiguous",
): SeriesListEntry {
	if (folder.hasPage) {
		return { title: folder.title, url: linkUrlFor(`${folder.slug}/index.html`, "", relPrefix), folder: true };
	}
	// No overview page of its own: show the folder as a heading with its contents below.
	const items: Array<{ order: number | undefined; sortName: string; entry: SeriesListEntry }> = [
		...folder.notes.map((n) => {
			const t = resolveNote(n.vaultPath);
			const target = Array.isArray(t) ? t[0] : null;
			return {
				order: n.frontmatter.order,
				sortName: n.fileName,
				entry: {
					title: n.frontmatter.title || n.baseName,
					url: target ? linkUrlFor(target.outputFile, "", relPrefix) : "#",
				},
			};
		}),
		...childFolders(all, folder.seriesPath).map((f) => ({
			order: f.order,
			sortName: f.name,
			entry: folderListEntry(f, all, relPrefix, resolveNote),
		})),
	];
	return {
		title: folder.title,
		folder: true,
		children: items
			.sort((a, b) => compareOrder(a.order, b.order, a.sortName, b.sortName))
			.map((i) => i.entry),
	};
}

function pushTarget(map: Map<string, NoteTarget[]>, key: string, t: NoteTarget): void {
	const list = map.get(key.toLowerCase()) ?? [];
	list.push(t);
	map.set(key.toLowerCase(), list);
}

interface RenderNoteArgs {
	notePath: string;
	frontmatter: ArticleFrontmatter;
	fallbackTitle: string;
	relOut: string;
	config: SiteConfig;
	series: LoadedFolder;
	position: number | null;
	isSeriesIndex?: boolean;
	resolveNote: (t: string) => NoteTarget[] | "ambiguous";
	lookup: AssetLookup;
	manifest: Map<string, AssetRecord>;
	renderer: PageRenderer;
	warn: (sourcePath: string, message: string) => void;
	templateSet: { templateHtml: string };
	loadedSeries: LoadedFolder[];
	mainSite: MainSiteData | null;
	siteStyles: SiteStylesResult | null;
}

async function renderNote(args: RenderNoteArgs): Promise<string> {
	const {
		notePath,
		frontmatter,
		fallbackTitle,
		relOut,
		config,
		series,
		isSeriesIndex,
		resolveNote,
		lookup,
		manifest,
		renderer,
		warn,
	} = args;

	const depth = relOut.split("/").length - 1;
	const relPrefix = depth === 0 ? "" : Array(depth).fill("..").join("/");

	const assets: PageAssets = {
		lookup,
		manifest,
		urlFor: (record) => assetUrlFor(record.targetName, relPrefix, "assets"),
	};
	const warnHere = (message: string) => warn(notePath, message);
	if (frontmatter.unclearComment) {
		warnHere(UNCLEAR_COMMENT_WARNING);
	}
	const { ctx, pdfTargets } = createPageContext({
		sourcePath: notePath,
		pdfEmbed: frontmatter.pdfEmbed ?? config.pdfEmbed,
		relPrefix,
		resolveNote,
		assets,
		warn: warnHere,
	});

	const preprocessed = resolveWikilinksInSource(prepareImageSyntax(preserveBlankLines(frontmatter.body)), ctx);
	const rendered = await renderer.render(preprocessed, notePath, warnHere, ctx.isExported);
	let html = finalizeRenderedHtml(rendered, {
		sourcePath: notePath,
		warn: warnHere,
		ctx,
		pdfTargets,
		assets,
	});

	const title = frontmatter.title || fallbackTitle;

	if (isSeriesIndex) {
		const noteEntries = series.notes.map((n) => {
			const t = resolveNote(n.vaultPath);
			const target = Array.isArray(t) ? t[0] : null;
			return {
				order: n.frontmatter.order,
				sortName: n.fileName,
				entry: {
					title: n.frontmatter.title || n.baseName,
					url: target ? linkUrlFor(target.outputFile, "", relPrefix) : "#",
				} as SeriesListEntry,
			};
		});
		const folderEntries = childFolders(args.loadedSeries, series.seriesPath).map((f) => ({
			order: f.order,
			sortName: f.name,
			entry: folderListEntry(f, args.loadedSeries, relPrefix, resolveNote),
		}));
		const articles = [...noteEntries, ...folderEntries]
			.sort((a, b) => compareOrder(a.order, b.order, a.sortName, b.sortName))
			.map((e) => e.entry);
		const [withList, markerPresent] = replaceSeriesList(html, articles);
		html = withList;
		if (!markerPresent) {
			warn(
				notePath,
				`SERIES_LIST fehlt in "${notePath}"; es wurde keine Artikelliste eingefügt (kein ungefragtes Einfügen).`,
			);
		}
	}

	const menu = buildMenu(config);
	const navLayout = config.showSeriesIndex
		? effectiveNavLayout(series, args.loadedSeries, config.navLayout)
		: "none";
	const navHtml = buildFolderNav({
		folders: args.loadedSeries,
		current: { seriesPath: series.seriesPath, isIndex: isSeriesIndex === true },
		layout: navLayout,
		relPrefix,
	});
	const navInBar = navLayout === "bar" ? navHtml : "";
	const navInArticle = navLayout === "sidebar" ? navHtml : "";
	const look = mergeLook(config.look, frontmatter.look);
	const metaLine = config.includeMetaLine
		? buildMetaLine(frontmatter.updated, frontmatter.body, look.readingTime === true)
		: "";
	const prevNext = buildPrevNext(series, notePath, resolveNote, relPrefix, config);

	const canonical = `${config.publicBaseUrl}${encodePath(relOut)}`;
	const stylesheetHref = relPrefix ? `${relPrefix}/style.css` : "style.css";
	const faviconHref = config.favicon
		? relPrefix
			? `${relPrefix}/${encodePath(config.favicon)}`
			: encodePath(config.favicon)
		: "";
	const description = descriptionFrom(frontmatter.description, frontmatter.cautiousBody, (t) => {
		const found = resolveNote(t);
		return Array.isArray(found) && found.length === 1 ? found[0].title : null;
	});

	// Banner and background images (vault files, exported like other images).
	const imageUrl = (path: string | undefined, what: string): string | undefined => {
		if (!path) {
			return undefined;
		}
		const url = ctx.assetUrl(path);
		if (!url) {
			warnHere(`${what} "${path}" wurde im Vault nicht eindeutig gefunden oder konnte nicht exportiert werden.`);
		}
		return url ?? undefined;
	};
	const bannerUrl = imageUrl(look.banner, "Banner");
	const backgroundUrl = imageUrl(look.backgroundImage, "Hintergrundbild");
	const bannerHtml = (kind: "full" | "content"): string =>
		bannerUrl && (look.bannerWidth ?? "full") === kind
			? `<div class="aip-banner aip-banner--${kind}"><img src="${escapeAttr(bannerUrl)}" alt=""></div>`
			: "";

	const { mainSite, siteStyles } = args;
	let templateHtml = args.templateSet.templateHtml;
	let menuRaw = menu;
	let metaRaw = metaLine;
	let footerRaw = buildLegalFooter(config.impressumUrl, config.datenschutzUrl);
	let styleHrefs: string[] = [];
	if (mainSite) {
		const adapted = adaptTemplateForMainSite(templateHtml, {
			bodyClass: mainSite.bodyClass || DEFAULT_BODY_CLASS,
			contentClass: mainSite.contentClass || DEFAULT_CONTENT_CLASS,
		});
		templateHtml = adapted.html;
		if (!adapted.wrapped) {
			warnHere("Die Vorlage hat kein <main>-Element; der Inhalt bekommt keinen Hauptseiten-Wrapper (Breite kommt dann nur aus style.css).");
		}
		menuRaw = `${renderSiteHeader(mainSite, canonical)}<script>${SITE_MENU_SCRIPT}</script>${bannerHtml("full")}`;
		metaRaw = `${bannerHtml("content")}${menu}${navInBar}${navInArticle}${metaLine}`;
		if (mainSite.footerHtml) {
			// The main site's footer background, height and margins sit on the <footer> element.
			footerRaw = `<footer>${mainSite.footerHtml}</footer>`;
		}
		const prefix = relPrefix ? `${relPrefix}/` : "";
		styleHrefs = (siteStyles?.hrefs ?? []).map((h) => (siteStyles?.mode === "copy" ? `${prefix}${h}` : h));
	} else {
		menuRaw = `${menu}${navInBar}${bannerHtml("full")}`;
		metaRaw = `${bannerHtml("content")}${navInArticle}${metaLine}`;
	}
	const headExtra = buildHeadExtra({
		styleHrefs,
		mainSiteActive: mainSite !== null,
		contentWidth: config.contentWidth,
		backgroundColor: look.backgroundColor,
		backgroundImageUrl: backgroundUrl,
		hasBanner: bannerUrl !== undefined,
		usesImageText: html.includes("aip-imgtext"),
		hasNav: navHtml !== "",
		featureCss: articleFeatureCss(html),
	});

	let page = replaceTemplatePlaceholders(templateHtml, {
		TITLE: { escaped: title },
		DESCRIPTION: { escaped: description },
		LANG: { escaped: config.language },
		CANONICAL_URL: { escaped: canonical },
		ROBOTS: { escaped: config.robots },
		OG_TITLE: { escaped: title },
		OG_DESCRIPTION: { escaped: description },
		OG_URL: { escaped: canonical },
		FAVICON_HREF: faviconHref
			? { raw: `<link rel="icon" href="${escapeAttr(faviconHref)}">` }
			: { raw: "" },
		STYLESHEET_HREF: {
			raw: `<link rel="stylesheet" href="${escapeAttr(stylesheetHref)}">`,
		},
		MENU: { raw: menuRaw },
		META_INFO: { raw: metaRaw },
		CONTENT: { raw: html },
		PREV_NEXT: { raw: prevNext },
		FOOTER: { raw: footerRaw },
	});
	const [withHead, inserted] = insertIntoHead(page, headExtra);
	if (!inserted) {
		warnHere("Die Vorlage hat kein </head>; Stylesheets und Gestaltung der Hauptseite konnten nicht eingefügt werden.");
	}
	page = withHead;
	return page;
}

/** Links to the main domain and to the resource page (optional; the folder tree is built separately). */
function buildMenu(config: SiteConfig): string {
	const items: string[] = [];
	if (config.domainHomeUrl) {
		items.push(
			`<a href="${escapeAttr(config.domainHomeUrl)}">${escapeHtml(config.domainHomeLabel)}</a>`,
		);
	}
	if (config.resourceUrl) {
		items.push(
			`<a href="${escapeAttr(config.resourceUrl)}">${escapeHtml(config.resourceLabel)}</a>`,
		);
	}
	return `<div class="aip-menu" role="navigation" aria-label="Seitenlinks">${items.join("\n")}</div>`;
}

function buildPrevNext(
	series: { notes: LoadedNote[]; name: string; slug: string; hasPage: boolean },
	notePath: string,
	resolveNote: (t: string) => NoteTarget[] | "ambiguous",
	relPrefix: string,
	config: SiteConfig,
): string {
	if (!series.notes.some((n) => n.vaultPath === notePath)) {
		return "";
	}
	const idx = series.notes.findIndex((n) => n.vaultPath === notePath);
	const parts: string[] = [];
	if (idx > 0) {
		const prev = series.notes[idx - 1];
		const t = resolveNote(prev.vaultPath);
		if (Array.isArray(t) && t.length === 1) {
			parts.push(
				`<a class="aip-prev" href="${escapeAttr(linkUrlFor(t[0].outputFile, "", relPrefix))}">← ${escapeHtml(prev.frontmatter.title || prev.baseName)}</a>`,
			);
		}
	}
	if (series.hasPage) {
		const seriesIndexUrl = linkUrlFor(`${series.slug}/index.html`, "", relPrefix);
		parts.push(
			`<a class="aip-series-home" href="${escapeAttr(seriesIndexUrl)}">${escapeHtml(config.seriesIndexLabel)}</a>`,
		);
	}
	if (idx < series.notes.length - 1) {
		const next = series.notes[idx + 1];
		const t = resolveNote(next.vaultPath);
		if (Array.isArray(t) && t.length === 1) {
			parts.push(
				`<a class="aip-next" href="${escapeAttr(linkUrlFor(t[0].outputFile, "", relPrefix))}">${escapeHtml(next.frontmatter.title || next.baseName)} →</a>`,
			);
		}
	}
	return `<div class="aip-pager" role="navigation" aria-label="Weiter lesen">${parts.join("\n")}</div>`;
}

export function seriesIndexFileName(seriesName: string): string {
	return `${slugify(seriesName)}/index.html`;
}
