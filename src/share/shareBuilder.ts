import { buildAssetManifest, assetUrlFor, createAssetLookup } from "../assets/assetManager";
import { parseArticleFrontmatter } from "../config/siteConfig";
import { YamlParser } from "../config/frontmatter";
import { ExportedFile, finishExport } from "../export/exportRecord";
import { ValidationError } from "../errors";
import {
	buildLegalFooter,
	buildMetaLine,
	collectEmbeds,
	createPageContext,
	descriptionFrom,
	finalizeRenderedHtml,
	PageAssets,
	UNCLEAR_COMMENT_WARNING,
} from "../export/pagePipeline";
import { PageRenderer, SourceIO, TargetIO } from "../export/siteBuilder";
import { IMAGE_TEXT_CSS, prepareImageSyntax } from "../render/imageText";
import { articleFeatureCss } from "../render/articleCss";
import { preserveBlankLines } from "../render/blankLines";
import { insertIntoHead } from "../site/pageChrome";
import { replaceTemplatePlaceholders } from "../render/placeholder";
import { BuildWarning, resolveWikilinksInSource } from "../render/linkResolver";
import { resolveTemplate } from "../templates/templateResolver";
import { escapeAttr } from "../util/html";
import { ShareRecord } from "./shareManager";

/** Output folder of the share target below the export root (shares are a separate publication target). */
export const SHARE_ROOT = "shares";
/** Optional project folder for share-specific templates (falls back to the default template). */
export const SHARE_TEMPLATE_PROJECT = "_WebPublish/shared-notes";

/**
 * `.htaccess` of every share (plan section 7). The headers block is wrapped in
 * <IfModule> so a server without mod_headers does not answer with HTTP 500;
 * the upload phase has to verify that the directives are actually effective.
 */
export const SHARE_HTACCESS = `Options -Indexes
<IfModule mod_headers.c>
Header set X-Robots-Tag "noindex, nofollow"
</IfModule>
`;

export interface ShareBuildInput {
	notePath: string;
	noteRaw: string;
	record: ShareRecord;
	allFiles: string[];
	language: string;
	/** Global switch; a note can additionally opt out with `legal_footer: false`. */
	legalFooterEnabled: boolean;
	impressumUrl: string;
	datenschutzUrl: string;
}

export interface ShareBuildReport {
	token: string;
	url: string;
	/** Folder of this share relative to the export root, e.g. "shares/s/<token>". */
	folder: string;
	written: string[];
	/** Outdated files of an earlier export of this share that were removed locally. */
	removed: string[];
	warnings: BuildWarning[];
	/** Things the user must know but that are not errors. */
	notices: string[];
	assets: Array<{ source: string; target: string }>;
	footerEnabled: boolean;
	templateHtmlOrigin: string;
	templateStyleOrigin: string;
}

/**
 * Builds one self-contained share: `s/<token>/index.html`, its own style.css,
 * only the assets this note uses, and `.htaccess`. Everything outside the note
 * is out of scope: links to other notes become plain text, transclusions are
 * omitted (and reported), no navigation, noindex.
 */
export async function buildShare(
	input: ShareBuildInput,
	source: SourceIO,
	target: TargetIO,
	renderer: PageRenderer,
	options: { parseYaml: YamlParser; allowUnstrippableImages?: boolean },
): Promise<ShareBuildReport> {
	const { notePath, record } = input;
	const warnings: BuildWarning[] = [];
	const warn = (sourcePath: string, message: string) => warnings.push({ sourcePath, message });
	const notices: string[] = [];

	if (/(^|\/)_site\.md$/.test(notePath)) {
		throw new ValidationError("_site.md ist Konfiguration und wird nie veröffentlicht.");
	}
	const fm = parseArticleFrontmatter(input.noteRaw, options.parseYaml);
	if (fm.draft) {
		throw new ValidationError(
			`"${notePath}" ist als Entwurf markiert (draft: ${fm.draftUnknown ?? "true"}) und kann nicht freigegeben werden.${fm.draftUnknown === undefined ? "" : " Unbekannte Werte zählen als Entwurf; zum Freigeben draft: false setzen."}`,
		);
	}

	const templateSet = await resolveTemplate(
		{ templateDir: "", sitePath: SHARE_TEMPLATE_PROJECT },
		source,
	);
	const lookup = createAssetLookup({ listAllFiles: () => input.allFiles });
	// Nothing but this note is in scope: no other note can be linked or embedded.
	const resolveNote = () => [] as [];

	const refs = new Set<string>();
	collectEmbeds(fm.cautiousBody, resolveNote, lookup, refs);
	const manifest = await buildAssetManifest(
		refs,
		lookup,
		(p) => source.readBinary(p),
		warn,
		{ allowUnstrippableImages: options.allowUnstrippableImages },
	);
	const assets: PageAssets = {
		lookup,
		manifest,
		urlFor: (r) => assetUrlFor(r.targetName, "", "assets"),
	};
	const warnHere = (m: string) => warn(notePath, m);
	if (fm.unclearComment) {
		warnHere(UNCLEAR_COMMENT_WARNING);
	}
	const { ctx, pdfTargets } = createPageContext({
		sourcePath: notePath,
		pdfEmbed: fm.pdfEmbed ?? false,
		relPrefix: "",
		resolveNote,
		assets,
		warn: warnHere,
	});
	const rendered = await renderer.render(
		resolveWikilinksInSource(prepareImageSyntax(preserveBlankLines(fm.body)), ctx),
		notePath,
		warnHere,
	);
	const html = finalizeRenderedHtml(rendered, {
		sourcePath: notePath,
		warn: warnHere,
		ctx,
		pdfTargets,
		assets,
	});

	const footerEnabled = input.legalFooterEnabled && fm.legalFooter !== false;
	if (!footerEnabled) {
		notices.push(
			"Impressum-/Datenschutz-Footer ist für diese Freigabe ABGESCHALTET (bewusste Einstellung)." +
				(fm.legalFooter === false ? ' Grund: legal_footer: false in der Notiz.' : " Grund: globale Einstellung."),
		);
	} else {
		if (!input.impressumUrl.trim()) {
			warn(notePath, "Impressum-URL fehlt - der Footer enthält keinen Impressum-Link.");
		}
		if (!input.datenschutzUrl.trim()) {
			warn(notePath, "Datenschutz-URL fehlt - der Footer enthält keinen Datenschutz-Link.");
		}
	}
	notices.push(
		"Ob .htaccess/mod_headers (Options -Indexes, X-Robots-Tag) auf dem Server wirken, kann erst beim Upload geprüft werden (Phase 3). Bis dahin schützt nur noch das noindex im HTML.",
	);

	const title = fm.title || (notePath.split("/").pop() as string).replace(/\.md$/i, "");
	const description = descriptionFrom(fm.description, fm.cautiousBody);
	const pageRaw = replaceTemplatePlaceholders(templateSet.templateHtml, {
		TITLE: { escaped: title },
		DESCRIPTION: { escaped: description },
		LANG: { escaped: input.language },
		CANONICAL_URL: { escaped: record.url },
		ROBOTS: { escaped: "noindex, nofollow" },
		OG_TITLE: { escaped: title },
		OG_DESCRIPTION: { escaped: description },
		OG_URL: { escaped: record.url },
		FAVICON_HREF: { raw: "" },
		STYLESHEET_HREF: { raw: `<link rel="stylesheet" href="${escapeAttr("style.css")}">` },
		MENU: { raw: "" },
		META_INFO: { raw: buildMetaLine(fm.updated, fm.body, fm.look.readingTime === true) },
		CONTENT: { raw: html },
		PREV_NEXT: { raw: "" },
		FOOTER: {
			raw: footerEnabled ? buildLegalFooter(input.impressumUrl, input.datenschutzUrl) : "",
		},
	});

	const extraCss = `${html.includes("aip-imgtext") ? IMAGE_TEXT_CSS : ""}${articleFeatureCss(html)}`;
	const page = extraCss ? insertIntoHead(pageRaw, `<style>${extraCss}</style>`)[0] : pageRaw;

	const folder = `${SHARE_ROOT}/s/${record.token}`;
	const written: string[] = [];
	await target.ensureDir(folder);
	await target.writeText(`${folder}/index.html`, page);
	written.push(`${folder}/index.html`);
	await target.writeText(`${folder}/style.css`, templateSet.styleCss);
	written.push(`${folder}/style.css`);
	await target.writeText(`${folder}/.htaccess`, SHARE_HTACCESS);
	written.push(`${folder}/.htaccess`);

	const published: ShareBuildReport["assets"] = [];
	const done = new Set<string>();
	if (manifest.size > 0) {
		await target.ensureDir(`${folder}/assets`);
	}
	for (const r of manifest.values()) {
		if (done.has(r.targetName)) {
			continue;
		}
		done.add(r.targetName);
		await target.writeBinary(`${folder}/assets/${r.targetName}`, r.content);
		written.push(`${folder}/assets/${r.targetName}`);
		published.push({ source: r.sourcePath, target: r.targetName });
	}

	const current: Record<string, ExportedFile> = {};
	for (const path of written) {
		current[path.slice(folder.length + 1)] = { kind: "site" };
	}
	current["index.html"] = { kind: "page", source: notePath };
	for (const a of published) {
		current[`assets/${a.target}`] = { kind: "asset", source: a.source };
	}
	const removed = await finishExport(target, folder, current, { full: true });

	return {
		token: record.token,
		url: record.url,
		folder,
		written,
		removed,
		warnings,
		notices,
		assets: published,
		footerEnabled,
		templateHtmlOrigin: templateSet.htmlOrigin,
		templateStyleOrigin: templateSet.styleOrigin,
	};
}
