import { ValidationError } from "../errors";
import { bool, parseFrontmatter, str, YamlParser } from "./frontmatter";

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
	indexed: boolean;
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
	};
}

export interface ArticleFrontmatter {
	title: string;
	description: string;
	order: number | undefined;
	draft: boolean;
	slug: string;
	updated: string | undefined;
	pdfEmbed: boolean | undefined;
	snippetOnly: boolean;
	/** Optional marker/check date for shares (`expires_at`); never triggers deletion. */
	expiresAt: string | undefined;
	/** `legal_footer: false` switches the Impressum/Datenschutz footer off for this share only. */
	legalFooter: boolean | undefined;
	body: string;
}

export function parseArticleFrontmatter(
	raw: string,
	parseYaml: YamlParser,
): ArticleFrontmatter {
	const { data, body } = parseFrontmatter(raw, parseYaml);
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
		draft: bool(data.draft, false),
		slug: str(data.slug) ?? "",
		updated,
		pdfEmbed:
			typeof pdfEmbedRaw === "boolean" ? pdfEmbedRaw : undefined,
		snippetOnly: bool(data.snippet_only, false),
		expiresAt,
		legalFooter: typeof data.legal_footer === "boolean" ? data.legal_footer : undefined,
		body,
	};
}
