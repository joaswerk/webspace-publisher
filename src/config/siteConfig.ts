import { ValidationError } from "../errors";
import { bool, parseDraft, parseFrontmatter, str, YamlParser } from "./frontmatter";
import { stripComments } from "../render/comments";

export const DEFAULT_LEGAL_URLS = {
	impressum: "https://joaswerk.de",
	datenschutz: "https://joaswerk.de",
} as const;

export interface SiteConfig {
	siteName: string;
	siteId: string;
	language: string;
	remoteHost: string;
	remotePath: string;
	publicBaseUrl: string;
	domainHomeUrl: string;
	domainHomeLabel: string;
	resourceUrl: string;
	resourceLabel: string;
	showSeriesIndex: boolean;
	seriesIndexLabel: string;
	impressumUrl: string;
	datenschutzUrl: string;
	robots: string;
	templateDir: string;
	favicon: string;
	includeMetaLine: boolean;
	pdfEmbed: boolean;
	/** Download external images and linked files (audio, video, documents) and export them (default: off). */
	exportExternalAssets: boolean;
	/** Main website (`main_site`): its menu, footer and stylesheets are taken over; empty = off. */
	mainSiteUrl: string;
	/** `css_mode`: link (default) the main site's stylesheets or copy them into the export. */
	cssMode: "link" | "copy";
	/** Optional `content_width` (e.g. "1000px"); empty = width comes from the main site's CSS / default template. */
	contentWidth: string;
	/** Defaults for the look of all pages (a page can override them). */
	look: PageLook;
	/** Folder navigation: bar under the main menu (default), sidebar, or none. Folder index pages can override it. */
	navLayout: NavLayout;
	indexed: boolean;
}

/** Reading width of the text area when a site sets no `content_width`. */
export const DEFAULT_CONTENT_WIDTH = "720px";

export type NavLayout = "bar" | "sidebar" | "none";

function parseNavLayout(raw: unknown, problems?: string[]): NavLayout | undefined {
	const v = str(raw);
	if (!v) {
		return undefined;
	}
	const l = v.toLowerCase();
	if (l === "bar" || l === "sidebar" || l === "none") {
		return l;
	}
	problems?.push(`nav_layout "${v}" ist ungültig (erlaubt: bar, sidebar, none)`);
	return undefined;
}

/** Banner, background and reading time; every field is optional so pages can override site values. */
export interface PageLook {
	/** Vault path of the banner image. */
	banner?: string;
	bannerWidth?: "full" | "content";
	backgroundColor?: string;
	/** Vault path of the background image. */
	backgroundImage?: string;
	readingTime?: boolean;
}

const COLOR_RE = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/;
const WIDTH_RE = /^\d+(\.\d+)?(px|rem|em|%|vw|ch)$/;

export function parsePageLook(
	data: Record<string, unknown>,
	problems?: string[],
): PageLook {
	const look: PageLook = {};
	const banner = str(data.banner);
	if (banner) {
		look.banner = banner;
	}
	const bw = str(data.banner_width);
	if (bw) {
		const v = bw.toLowerCase();
		if (v === "full" || v === "content") {
			look.bannerWidth = v;
		} else {
			problems?.push(`banner_width "${bw}" ist ungültig (erlaubt: full, content)`);
		}
	}
	const color = str(data.background_color);
	if (color) {
		if (COLOR_RE.test(color)) {
			look.backgroundColor = color;
		} else {
			problems?.push(`background_color "${color}" ist keine gültige CSS-Farbe`);
		}
	}
	const image = str(data.background_image);
	if (image) {
		look.backgroundImage = image;
	}
	if (typeof data.reading_time === "boolean") {
		look.readingTime = data.reading_time;
	}
	return look;
}

export interface LegalDefaults {
	impressum: string;
	datenschutz: string;
}

export function normalizeBaseUrl(url: string): string {
	return url.endsWith("/") ? url : url + "/";
}

/**
 * Parse and validate `_site.md`. Missing/invalid `_site.md` is a clear error
 * naming the affected folder - never a silent default (plan section 4).
 * Legal URLs: project value in `_site.md` wins over the plugin default
 * `https://joaswerk.de`; empty/missing falls back to the default.
 */
export function parseSiteConfig(
	raw: string,
	folder: string,
	parseYaml: YamlParser,
	legalDefaults: LegalDefaults = DEFAULT_LEGAL_URLS,
): SiteConfig {
	if (!raw.trim()) {
		throw new ValidationError(
			`_site.md fehlt oder ist leer im Ordner "${folder}". Bitte eine _site.md mit den Projektangaben anlegen (siehe Projektplan Abschnitt 4).`,
		);
	}
	const { data } = parseFrontmatter(raw, parseYaml);

	const siteName = str(data.site_name);
	const siteIdRaw = str(data.site_id);
	const publicBaseUrl = str(data.public_base_url);
	const remoteHost = str(data.remote_host) ?? "";
	const remotePath = str(data.remote_path) ?? "";

	const problems: string[] = [];
	if (!siteName) {
		problems.push("site_name fehlt");
	}
	if (!siteIdRaw) {
		problems.push("site_id fehlt");
	}
	if (!publicBaseUrl) {
		problems.push("public_base_url fehlt");
	}
	if (!remotePath) {
		problems.push("remote_path fehlt");
	}
	if (problems.length > 0) {
		throw new ValidationError(
			`Ungültiges _site.md im Ordner "${folder}": ${problems.join(
				"; ",
			)}. Bitte die Projektkonfiguration korrigieren.`,
		);
	}

	const lookProblems: string[] = [];
	const look = parsePageLook(data, lookProblems);
	const cssModeRaw = (str(data.css_mode) ?? "link").toLowerCase();
	if (cssModeRaw !== "link" && cssModeRaw !== "copy") {
		lookProblems.push(`css_mode "${cssModeRaw}" ist ungültig (erlaubt: link, copy)`);
	}
	const navLayout = parseNavLayout(data.nav_layout, lookProblems) ?? "bar";
	const widthRaw = str(data.content_width) ?? "";
	if (widthRaw && !WIDTH_RE.test(widthRaw)) {
		lookProblems.push(`content_width "${widthRaw}" ist ungültig (Beispiele: 1000px, 60rem, 90%)`);
	}
	const mainSiteUrl = str(data.main_site) ?? "";
	if (mainSiteUrl && !/^https?:\/\//i.test(mainSiteUrl)) {
		lookProblems.push(`main_site "${mainSiteUrl}" muss mit http:// oder https:// beginnen`);
	}
	if (lookProblems.length > 0) {
		throw new ValidationError(
			`Ungültiges _site.md im Ordner "${folder}": ${lookProblems.join("; ")}.`,
		);
	}

	const impressum = str(data.impressum_url) ?? "";
	const datenschutz = str(data.datenschutz_url) ?? "";

	return {
		siteName: siteName as string,
		siteId: siteIdRaw as string,
		language: str(data.language) ?? "de",
		remoteHost,
		remotePath,
		publicBaseUrl: normalizeBaseUrl(publicBaseUrl as string),
		domainHomeUrl: str(data.domain_home_url) ?? "",
		domainHomeLabel: str(data.domain_home_label) ?? "Startseite",
		resourceUrl: str(data.resource_url) ?? "",
		resourceLabel: str(data.resource_label) ?? "Ressourcen",
		showSeriesIndex: bool(data.show_series_index, true),
		seriesIndexLabel: str(data.series_index_label) ?? "Serienübersicht",
		impressumUrl: impressum || legalDefaults.impressum,
		datenschutzUrl: datenschutz || legalDefaults.datenschutz,
		robots: str(data.robots) ?? "index, follow",
		templateDir: str(data.template_dir) ?? "",
		favicon: str(data.favicon) ?? "",
		includeMetaLine: bool(data.include_meta_line, true),
		pdfEmbed: bool(data.pdf_embed, false),
		exportExternalAssets: bool(data.export_external_assets, false),
		indexed: bool(data.indexed, true),
		mainSiteUrl,
		cssMode: cssModeRaw === "copy" ? "copy" : "link",
		contentWidth: widthRaw || DEFAULT_CONTENT_WIDTH,
		look,
		navLayout,
	};
}

export interface ArticleFrontmatter {
	title: string;
	description: string;
	order: number | undefined;
	draft: boolean;
	/** Value of `draft` that is neither true nor false; the note then counts as a draft. */
	draftUnknown: string | undefined;
	slug: string;
	updated: string | undefined;
	pdfEmbed: boolean | undefined;
	snippetOnly: boolean;
	/** Optional marker/check date for shares (`expires_at`); never triggers deletion. */
	expiresAt: string | undefined;
	/** `legal_footer: false` switches the Impressum/Datenschutz footer off for this share only. */
	legalFooter: boolean | undefined;
	/** Banner, background and reading time of this page (override the site values). */
	look: PageLook;
	/** Folder index pages: false = no overview page, the folder only appears as a menu heading. Default true. */
	overview: boolean;
	/** Folder index pages: navigation layout for this folder and everything below (inherited). */
	navLayout: NavLayout | undefined;
	/** Note text without comments. */
	body: string;
	/** Like `body`, also without passages that may be a comment; for the description and the asset list. */
	cautiousBody: string;
	/** The text contains a comment that is not closed properly. */
	unclearComment: boolean;
}

export function parseArticleFrontmatter(
	raw: string,
	parseYaml: YamlParser,
): ArticleFrontmatter {
	const { data, body: fullBody } = parseFrontmatter(raw, parseYaml);
	const comments = stripComments(fullBody);
	const draft = parseDraft(data.draft);
	const title = str(data.title) ?? "";
	const orderRaw = data.order;
	const order =
		typeof orderRaw === "number" && Number.isFinite(orderRaw)
			? orderRaw
			: undefined;
	let updated: string | undefined;
	const updatedRaw = data.updated;
	if (updatedRaw instanceof Date) {
		updated = updatedRaw.toISOString().slice(0, 10);
	} else if (typeof updatedRaw === "string" && updatedRaw.trim()) {
		updated = updatedRaw.trim();
	} else if (typeof updatedRaw === "number") {
		updated = String(updatedRaw);
	}
	let expiresAt: string | undefined;
	const expiresRaw = data.expires_at;
	if (expiresRaw instanceof Date) {
		expiresAt = expiresRaw.toISOString().slice(0, 10);
	} else if (typeof expiresRaw === "string" && expiresRaw.trim()) {
		expiresAt = expiresRaw.trim();
	}
	const pdfEmbedRaw = data.pdf_embed;
	return {
		title,
		description: str(data.description) ?? "",
		order,
		draft: draft.draft,
		draftUnknown: draft.unknown,
		slug: str(data.slug) ?? "",
		updated,
		pdfEmbed:
			typeof pdfEmbedRaw === "boolean" ? pdfEmbedRaw : undefined,
		snippetOnly: bool(data.snippet_only, false),
		expiresAt,
		legalFooter: typeof data.legal_footer === "boolean" ? data.legal_footer : undefined,
		look: parsePageLook(data),
		overview: bool(data.overview, true),
		navLayout: parseNavLayout(data.nav_layout),
		body: comments.text,
		cautiousBody: comments.cautious,
		unclearComment: comments.unclear,
	};
}
