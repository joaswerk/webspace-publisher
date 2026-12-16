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
import { YamlParser } from "../config/frontmatter";
import { SiteInfo } from "../discovery/siteScanner";
import { CollisionError } from "../errors";
import { assignSlugs, slugify } from "../slug";
import {
	BuildWarning,
	LinkContext,
	NoteTarget,
	linkUrlFor,
	resolveWikilinksInSource,
} from "../render/linkResolver";
import { replaceTemplatePlaceholders } from "../render/placeholder";
import {
	injectHeadingIds,
	replacePdfMarkers,
	replaceSeriesList,
} from "../render/postprocess";
import { sanitizeHtml } from "../security/htmlSanitizer";
import { resolveTemplate, TemplateReader } from "../templates/templateResolver";
import { escapeAttr, escapeHtml, readingMinutes } from "../util/html";

export interface BuildIO extends TemplateReader {
	readBinary(path: string): Promise<Uint8Array | null>;
	writeText(path: string, content: string): Promise<void>;
	writeBinary(path: string, content: Uint8Array): Promise<void>;
	exists(path: string): Promise<boolean>;
	ensureDir(path: string): Promise<void>;
}

export interface PageRenderer {
	render(markdown: string, sourcePath: string): Promise<string>;
}

export interface BuildOptions {
	parseYaml: YamlParser;
	legalDefaults: LegalDefaults;
}

export interface BuiltPage {
	outputPath: string;
	title: string;
}

export interface BuildReport {
	siteId: string;
	written: string[];
	warnings: BuildWarning[];
	excludedDrafts: string[];
	assets: Array<{ source: string; target: string }>;
	series: Array<{ name: string; articles: Array<{ title: string; file: string }> }>;
	templateHtmlOrigin: string;
	templateStyleOrigin: string;
}

export interface SiteBuildInput {
	site: SiteInfo;
	/** All markdown file paths in the vault, vault-relative, forward slashes. */
	markdownFiles: string[];
	/** All file paths in the vault (any type), vault-relative. */
	allFiles: string[];
	/** Output root for the build, relative to the IO root (e.g. "_WebPublish/_build" for the vault default, or an absolute path for a custom folder). */
	buildRoot: string;
}

interface LoadedNote {
	vaultPath: string;
	fileName: string;
	baseName: string;
	frontmatter: ArticleFrontmatter;
	isIndex: boolean;
}


function registerOutput(
	out: string,
	source: string,
	byOutput: Map<string, string>,
	collisions: string[],
): void {
	const key = out.toLowerCase();
	const existing = byOutput.get(key);
	if (existing !== undefined) {
		collisions.push(`"${out}": "${source}" kollidiert mit "${existing}"`);
		return;
	}
	byOutput.set(key, source);
}

export async function buildSite(
	input: SiteBuildInput,
	io: BuildIO,
	renderer: PageRenderer,
	options: BuildOptions,
): Promise<BuildReport> {
	const { site, markdownFiles, allFiles } = input;
	const buildBase = input.buildRoot.replace(/\/+$/, "");
	const warnings: BuildWarning[] = [];
	const warn = (sourcePath: string, message: string) =>
		warnings.push({ sourcePath, message });

	const configRaw = await io.readText(site.siteConfigPath);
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
		io,
	);

	const lookup: AssetLookup = createAssetLookup({ listAllFiles: () => allFiles });

	const buildRoot = buildBase ? `${buildBase}/${site.id}` : site.id;
	const seriesSlugs = assignSlugs(
		site.series.map((s) => ({ key: s.seriesPath, label: s.name })),
	);

	const loadedSeries: Array<{
		name: string;
		slug: string;
		seriesPath: string;
		notes: LoadedNote[];
	}> = [];

	for (const series of site.series) {
		const seriesSlug = seriesSlugs.get(series.seriesPath) as string;
		const notes: LoadedNote[] = [];
		for (const file of markdownFiles) {
			if (!file.startsWith(`${series.seriesPath}/`) || file === series.indexPath) {
				continue;
			}
			const rest = file.slice(series.seriesPath.length + 1);
			const raw = await io.readText(file);
			if (raw === null) {
				warn(file, `Notiz "${file}" konnte nicht gelesen werden und wird übersprungen.`);
				continue;
			}
			const fm = parseArticleFrontmatter(raw, options.parseYaml);
			if (fm.draft) {
				continue;
			}
			notes.push({
				vaultPath: file,
				fileName: rest,
				baseName: (rest.split("/").pop() as string).replace(/\.md$/i, ""),
				frontmatter: fm,
				isIndex: false,
			});
		}
		const indexRaw = await io.readText(series.indexPath);
		if (indexRaw === null) {
			throw new Error(`index.md der Serie fehlt: "${series.indexPath}".`);
		}
		notes.sort((a, b) => {
			const oa = a.frontmatter.order;
			const ob = b.frontmatter.order;
			if (oa !== undefined && ob !== undefined && oa !== ob) {
				return oa - ob;
			}
			if (oa !== undefined) {
				return -1;
			}
			if (ob !== undefined) {
				return 1;
			}
			return a.fileName.localeCompare(b.fileName, "de");
		});
		loadedSeries.push({
			name: series.name,
			slug: seriesSlug,
			seriesPath: series.seriesPath,
			notes,
		});
	}

	const articleSlugs = new Map<string, string>();
	{
		articleSlugs.set(`${loadedSeries[0]?.seriesPath ?? ""}/index.md`, "index");
		const problems: string[] = [];
		for (const s of loadedSeries) {
			articleSlugs.set(`${s.seriesPath}/index.md`, "index");
			for (const n of s.notes) {
				const slug = slugify(n.frontmatter.slug || n.baseName);
				if (!slug) {
					problems.push(
						`"${n.vaultPath}" erzeugt einen leeren Slug (leeres Ergebnis ist ein Fehler)`,
					);
					continue;
				}
				articleSlugs.set(n.vaultPath, slug);
			}
		}
		if (problems.length > 0) {
			throw new CollisionError(
				`Leere Slugs nach Normalisierung - Export abgebrochen (keine automatische Suffix-Vergabe):\n${problems.join("\n")}`,
			);
		}
	}

	const articleOutput = new Map<string, string>();
	{
		const byOutput = new Map<string, string>();
		const collisions: string[] = [];
		for (const s of loadedSeries) {
			const indexOut = `${buildRoot}/${s.slug}/index.html`;
			registerOutput(indexOut, `${s.seriesPath}/index.md`, byOutput, collisions);
			for (const n of s.notes) {
				const relDir = n.fileName.includes("/")
					? n.fileName.slice(0, n.fileName.lastIndexOf("/")).split("/").map((seg) => slugify(seg)).join("/")
					: "";
				const slug = articleSlugs.get(n.vaultPath) as string;
				const out = relDir
					? `${buildRoot}/${s.slug}/${relDir}/${slug}.html`
					: `${buildRoot}/${s.slug}/${slug}.html`;
				registerOutput(out, n.vaultPath, byOutput, collisions);
				articleOutput.set(n.vaultPath, relDir ? `${s.slug}/${relDir}/${slug}.html` : `${s.slug}/${slug}.html`);
			}
		}
		if (collisions.length > 0) {
			throw new CollisionError(
				`Kollisionen bei Ausgabedateien nach Normalisierung - Export abgebrochen (keine automatische Suffix-Vergabe):\n${collisions.join("\n")}`,
			);
		}
	}

	const noteTargets = new Map<string, NoteTarget>();
	const byBase = new Map<string, NoteTarget[]>();
	for (const s of loadedSeries) {
		const indexOut = `${s.slug}/index.html`;
		const indexTarget: NoteTarget = {
			path: `${s.seriesPath}/index.md`,
			title: s.name,
			outputFile: indexOut,
		};
		noteTargets.set(indexTarget.path, indexTarget);
		pushTarget(byBase, s.name, indexTarget);
		for (const n of s.notes) {
			const target: NoteTarget = {
				path: n.vaultPath,
				title: n.frontmatter.title || n.baseName,
				outputFile: articleOutput.get(n.vaultPath) as string,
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
		const byName = byBase.get(t.toLowerCase()) ?? [];
		if (byName.length > 1) {
			return "ambiguous";
		}
		if (byName.length === 1) {
			return byName;
		}
		const suffix = `/${t}.md`.toLowerCase();
		const bySuffix = [...noteTargets.values()].filter((nt) =>
			nt.path.toLowerCase().endsWith(suffix),
		);
		return bySuffix.length === 1 ? bySuffix : "ambiguous";
	}

	const drafts: string[] = [];
	for (const series of site.series) {
		for (const file of markdownFiles) {
			if (!file.startsWith(`${series.seriesPath}/`) || file === series.indexPath) {
				continue;
			}
			const raw = await io.readText(file);
			if (raw === null) {
				continue;
			}
			if (parseArticleFrontmatter(raw, options.parseYaml).draft) {
				drafts.push(file);
			}
		}
	}

	const embedRefs = new Set<string>();
	for (const s of loadedSeries) {
		const sources = [
			`${s.seriesPath}/index.md`,
			...s.notes.map((n) => n.vaultPath),
		];
		for (const path of sources) {
			const raw = await io.readText(path);
			if (raw === null) {
				continue;
			}
			collectEmbeds(raw, path, resolveNote, lookup, embedRefs);
		}
	}

	const manifest = await buildAssetManifest(
		embedRefs,
		lookup,
		(path) => io.readBinary(path),
		warn,
	);

	const pdfMarkers = new Map<string, { target: string }>();
	let pdfCounter = 0;

	const written: string[] = [];
	const writtenSet = new Set<string>();
	async function recordWrite(path: string): Promise<void> {
		if (!writtenSet.has(path)) {
			written.push(path);
			writtenSet.add(path);
		}
	}

	const pageOutDir = (relOut: string) => {
		const i = relOut.lastIndexOf("/");
		return i === -1 ? buildRoot : `${buildRoot}/${relOut.slice(0, i)}`;
	};

	for (const s of loadedSeries) {
		for (const n of s.notes) {
			const relOut = articleOutput.get(n.vaultPath) as string;
			await io.ensureDir(pageOutDir(relOut));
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
				pdfMarkers,
				pdfCounterRef: { get: () => pdfCounter, set: (v: number) => (pdfCounter = v) },
				io,
				renderer,
				warn,
				templateSet,
				loadedSeries,
			});
			await io.writeText(`${buildRoot}/${relOut}`, html);
			await recordWrite(`${buildRoot}/${relOut}`);
		}

		const indexSlug = articleSlugs.get(`${s.seriesPath}/index.md`) as string;
		const indexRel = `${s.slug}/${indexSlug === "index" ? "index" : indexSlug}.html`;
		const indexFm = parseArticleFrontmatter(
			(await io.readText(s.seriesPath + "/index.md")) as string,
			options.parseYaml,
		);
		await io.ensureDir(pageOutDir(indexRel));
		const indexHtml = await renderNote({
			notePath: `${s.seriesPath}/index.md`,
			frontmatter: indexFm,
			fallbackTitle: s.name,
			relOut: indexRel,
			config,
			series: s,
			position: null,
			isSeriesIndex: true,
			resolveNote,
			lookup,
			manifest,
			pdfMarkers,
			pdfCounterRef: { get: () => pdfCounter, set: (v: number) => (pdfCounter = v) },
			io,
			renderer,
			warn,
			templateSet,
			loadedSeries,
		});
		await io.writeText(`${buildRoot}/${indexRel}`, indexHtml);
		await recordWrite(`${buildRoot}/${indexRel}`);
	}

	const assetsDir = `${buildRoot}/assets`;
	await io.ensureDir(assetsDir);
	const assets: BuildReport["assets"] = [];
	for (const record of manifest.values()) {
		if (manifestSourcesByTarget(manifest).get(record.targetName) !== record.sourcePath) {
			continue;
		}
		await io.writeBinary(`${assetsDir}/${record.targetName}`, record.content);
		await recordWrite(`${assetsDir}/${record.targetName}`);
		assets.push({ source: record.sourcePath, target: record.targetName });
	}

	await io.ensureDir(buildRoot);
	await io.writeText(`${buildRoot}/style.css`, templateSet.styleCss);
	await recordWrite(`${buildRoot}/style.css`);

	if (config.favicon) {
		const favPath = `${site.sitePath}/${config.favicon.replace(/^\//, "")}`;
		const fav = await io.readBinary(favPath);
		if (fav) {
			await io.ensureDir(pageOutDir(`${buildRoot}/${config.favicon.replace(/^\//, "")}`));
			await io.writeBinary(`${buildRoot}/${config.favicon.replace(/^\//, "")}`, fav);
			await recordWrite(`${buildRoot}/${config.favicon.replace(/^\//, "")}`);
		} else {
			warn(config.favicon, `Favicon "${favPath}" wurde nicht gefunden.`);
		}
	}

	if (config.indexed && config.robots.includes("index")) {
		const urls: string[] = [];
		for (const s of loadedSeries) {
			urls.push(`${config.publicBaseUrl}${encodePath(`${s.slug}/index.html`)}`);
			for (const n of s.notes) {
				urls.push(`${config.publicBaseUrl}${encodePath(articleOutput.get(n.vaultPath) as string)}`);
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
		await io.writeText(`${buildRoot}/sitemap.xml`, sitemap);
		await recordWrite(`${buildRoot}/sitemap.xml`);
	}

	return {
		siteId: site.id,
		written,
		warnings,
		excludedDrafts: drafts,
		assets,
		series: loadedSeries.map((s) => ({
			name: s.name,
			articles: s.notes.map((n) => ({
				title: n.frontmatter.title || n.baseName,
				file: articleOutput.get(n.vaultPath) as string,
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

function pushTarget(map: Map<string, NoteTarget[]>, key: string, t: NoteTarget): void {
	const list = map.get(key.toLowerCase()) ?? [];
	list.push(t);
	map.set(key.toLowerCase(), list);
}

function encodePath(p: string): string {
	return p.split("/").map((s) => encodeURIComponent(s)).join("/");
}

const WIKILINK_EMBED_RE = /!\[\[([^\][\n]+?)\]\]/g;
const MD_IMAGE_RE = /!\[[^\]]*\]\(([^)\s]+)\)/g;

function collectEmbeds(
	raw: string,
	sourcePath: string,
	resolveNote: (t: string) => NoteTarget[] | "ambiguous",
	lookup: AssetLookup,
	out: Set<string>,
): void {
	for (const m of raw.matchAll(WIKILINK_EMBED_RE)) {
		const target = m[1].split("|")[0].trim();
		const notes = resolveNote(target);
		if (notes === "ambiguous" || notes.length === 0) {
			const assets = lookup.resolve(target);
			for (const a of assets) {
				out.add(a);
			}
			if (assets.length === 0) {
				out.add(target);
			}
		}
	}
	for (const m of raw.matchAll(MD_IMAGE_RE)) {
		const url = m[1];
		if (/^(https?:|data:|#|mailto:)/i.test(url)) {
			continue;
		}
		out.add(url);
	}
}

interface RenderNoteArgs {
	notePath: string;
	frontmatter: ArticleFrontmatter;
	fallbackTitle: string;
	relOut: string;
	config: SiteConfig;
	series: { name: string; slug: string; seriesPath: string; notes: LoadedNote[] };
	position: number | null;
	isSeriesIndex?: boolean;
	resolveNote: (t: string) => NoteTarget[] | "ambiguous";
	lookup: AssetLookup;
	manifest: Map<string, AssetRecord>;
	pdfMarkers: Map<string, { target: string }>;
	pdfCounterRef: { get(): number; set(v: number): void };
	io: BuildIO;
	renderer: PageRenderer;
	warn: (sourcePath: string, message: string) => void;
	templateSet: { templateHtml: string };
	loadedSeries: Array<{
		name: string;
		slug: string;
		seriesPath: string;
		notes: LoadedNote[];
	}>;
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
		pdfMarkers,
		pdfCounterRef,
		io,
		renderer,
		warn,
	} = args;

	const raw = (await io.readText(notePath)) as string;
	const depth = relOut.split("/").length - 1;
	const relPrefix = depth === 0 ? "" : Array(depth).fill("..").join("/");

	const bySource = new Map<string, AssetRecord>();
	for (const record of manifest.values()) {
		bySource.set(record.sourcePath, record);
	}

	const pdfIds = new Map<string, string>();
	const ctx: LinkContext = {
		sourcePath: notePath,
		pdfEmbed: frontmatter.pdfEmbed ?? config.pdfEmbed,
		relPrefix,
		resolveNote,
		isExported: (path) => {
			const t = resolveNote(path);
			return t !== "ambiguous" && t.length === 1;
		},
		assetUrl: (target) => {
			const assets = lookup.resolve(target);
			if (assets.length !== 1) {
				return null;
			}
			const record = bySource.get(assets[0]);
			if (!record) {
				return null;
			}
			return assetUrlFor(record.targetName, relPrefix, "assets");
		},
		warn: (message) => warn(notePath, message),
		registerPdf: (target) => {
			const id = `pdf${pdfCounterRef.get()}`;
			pdfCounterRef.set(pdfCounterRef.get() + 1);
			pdfIds.set(id, target);
			pdfMarkers.set(id, { target });
			return id;
		},
	};

	const body = frontmatter.body;
	const preprocessed = resolveWikilinksInSource(body, ctx);
	const rendered = await renderer.render(preprocessed, notePath);

	let html = sanitizeHtml(rendered);
	html = injectHeadingIds(html, notePath);
	html = replacePdfMarkers(
		html,
		(id) => {
			const marker = pdfIds.get(id);
			if (!marker) {
				return null;
			}
			const assets = lookup.resolve(marker);
			if (assets.length !== 1) {
				return null;
			}
			const record = bySource.get(assets[0]);
			if (!record) {
				return null;
			}
			return {
				url: assetUrlFor(record.targetName, relPrefix, "assets"),
				title: marker.replace(/^.*\//, ""),
			};
		},
		ctx.pdfEmbed,
	);

	const title = frontmatter.title || fallbackTitle;

	if (isSeriesIndex) {
		const articles = series.notes.map((n) => {
			const slug = resolveNote(n.vaultPath);
			const t = Array.isArray(slug) ? slug[0] : null;
			return {
				title: n.frontmatter.title || n.baseName,
				url: t
					? linkUrlFor(t.outputFile, "", relPrefix)
					: "#",
			};
		});
		const [withList, markerPresent] = replaceSeriesList(html, articles);
		html = withList;
		if (!markerPresent) {
			warn(
				notePath,
				`SERIES_LIST fehlt in "${notePath}"; es wurde keine Artikelliste eingefügt (kein ungefragtes Einfügen).`,
			);
		}
	}

	const menu = buildMenu(config, args.loadedSeries, series, relPrefix);
	const metaLine = config.includeMetaLine
		? buildMetaLine(frontmatter, raw)
		: "";
	const prevNext = buildPrevNext(series, notePath, resolveNote, relPrefix, config);
	const footer = buildFooter(config);

	const canonical = `${config.publicBaseUrl}${encodePath(relOut)}`;
	const stylesheetHref = relPrefix ? `${relPrefix}/style.css` : "style.css";
	const faviconHref = config.favicon
		? relPrefix
			? `${relPrefix}/${encodePath(config.favicon)}`
			: encodePath(config.favicon)
		: "";
	const description =
		frontmatter.description ||
		stripMarkdown(raw.slice(0, 200)).trim();

	return replaceTemplatePlaceholders(args.templateSet.templateHtml, {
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
		MENU: { raw: menu },
		META_INFO: { raw: metaLine },
		CONTENT: { raw: html },
		PREV_NEXT: { raw: prevNext },
		FOOTER: { raw: footer },
	});
}

function buildMenu(
	config: SiteConfig,
	loadedSeries: Array<{ name: string; slug: string; seriesPath: string }>,
	current: { seriesPath: string },
	relPrefix: string,
): string {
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
	if (config.showSeriesIndex) {
		for (const s of loadedSeries) {
			const href = linkUrlFor(`${s.slug}/index.html`, "", relPrefix);
			const cls =
				s.seriesPath === current.seriesPath
					? ` class="aip-menu-item aip-menu-item--active"`
					: ` class="aip-menu-item"`;
			items.push(`<a${cls} href="${escapeAttr(href)}">${escapeHtml(s.name)}</a>`);
		}
	}
	return `<nav class="aip-menu">${items.join("\n")}</nav>`;
}

function buildMetaLine(fm: ArticleFrontmatter, raw: string): string {
	const parts: string[] = [];
	const updated = fm.updated;
	if (updated) {
		parts.push(`Stand: ${escapeHtml(updated)}`);
	}
	parts.push(`ca. ${readingMinutes(raw)} Min. Lesezeit`);
	return `<p class="aip-meta">${parts.join(" · ")}</p>`;
}

function buildPrevNext(
	series: { notes: LoadedNote[]; name: string; slug: string },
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
	const seriesIndexUrl = linkUrlFor(`${series.slug}/index.html`, "", relPrefix);
	parts.push(
		`<a class="aip-series-home" href="${escapeAttr(seriesIndexUrl)}">${escapeHtml(config.seriesIndexLabel)}</a>`,
	);
	if (idx < series.notes.length - 1) {
		const next = series.notes[idx + 1];
		const t = resolveNote(next.vaultPath);
		if (Array.isArray(t) && t.length === 1) {
			parts.push(
				`<a class="aip-next" href="${escapeAttr(linkUrlFor(t[0].outputFile, "", relPrefix))}">${escapeHtml(next.frontmatter.title || next.baseName)} →</a>`,
			);
		}
	}
	return `<nav class="aip-pager">${parts.join("\n")}</nav>`;
}

function buildFooter(config: SiteConfig): string {
	const links: string[] = [];
	if (config.impressumUrl) {
		links.push(
			`<a href="${escapeAttr(config.impressumUrl)}" target="_blank" rel="noopener">Impressum</a>`,
		);
	}
	if (config.datenschutzUrl) {
		links.push(
			`<a href="${escapeAttr(config.datenschutzUrl)}" target="_blank" rel="noopener">Datenschutz</a>`,
		);
	}
	return `<footer class="aip-footer"><p>${links.join(" · ")}</p></footer>`;
}

function stripMarkdown(s: string): string {
	return s
		.replace(/---[\s\S]*?---/, "")
		.replace(/[#>*_`\[\]!-]/g, " ")
		.replace(/\s+/g, " ");
}

export function seriesIndexFileName(seriesName: string): string {
	return `${slugify(seriesName)}/index.html`;
}
