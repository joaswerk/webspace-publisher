import { PageLook } from "../config/siteConfig";
import { escapeAttr } from "../util/html";
import { IMAGE_TEXT_CSS } from "../render/imageText";
import { NAV_CSS } from "./folderNav";
import { SITE_MENU_CSS } from "./mainSite";

/** Page value wins over site value, field by field (undefined never overrides). */
export function mergeLook(site: PageLook, page: PageLook): PageLook {
	const out: PageLook = { ...site };
	for (const key of Object.keys(page) as Array<keyof PageLook>) {
		if (page[key] !== undefined) {
			(out as Record<string, unknown>)[key] = page[key];
		}
	}
	return out;
}

export interface HeadExtraArgs {
	/** Stylesheet hrefs already spelled for this page. */
	styleHrefs: string[];
	mainSiteActive: boolean;
	contentWidth: string;
	backgroundColor?: string;
	backgroundImageUrl?: string;
	hasBanner: boolean;
	usesImageText: boolean;
	hasNav: boolean;
	/** CSS for content features present in the page (blank-line gaps, image alignment). */
	featureCss?: string;
}

/** Everything inserted before `</head>`: main site stylesheets and the plugin's own small CSS. */
export function buildHeadExtra(a: HeadExtraArgs): string {
	const parts: string[] = [];
	for (const href of a.styleHrefs) {
		parts.push(`<link rel="stylesheet" href="${escapeAttr(href)}">`);
	}
	const css: string[] = [];
	if (a.mainSiteActive) {
		css.push(
			`body .aip-main{max-width:none;margin:0;padding:1.5rem 0 3rem}body .aip-article{padding:0}`,
			SITE_MENU_CSS,
		);
	}
	if (a.contentWidth) {
		css.push(`:root{--aip-max-width:${a.contentWidth}}`);
		if (a.mainSiteActive) {
			// The main site's own rule is `max-width:1200px !important`; this one is more specific.
			css.push(
				`body #wbk-content .wbk-inner-content{max-width:${a.contentWidth} !important;margin-left:auto !important;margin-right:auto !important;box-sizing:border-box}`,
			);
		}
	}
	if (a.featureCss) {
		css.push(a.featureCss);
	}
	if (a.hasBanner) {
		css.push(
			`.aip-banner img{display:block;width:100%;height:auto}.aip-banner--content{margin:0 0 1rem}`,
		);
	}
	if (a.hasNav) {
		css.push(NAV_CSS);
	}
	if (a.usesImageText) {
		css.push(IMAGE_TEXT_CSS);
	}
	const bg: string[] = [];
	if (a.backgroundColor) {
		bg.push(`background-color:${a.backgroundColor}`);
	}
	if (a.backgroundImageUrl) {
		bg.push(
			`background-image:url("${a.backgroundImageUrl.replace(/["\\\n]/g, "")}")`,
			"background-size:cover",
			"background-position:center",
			"background-attachment:fixed",
		);
	}
	if (bg.length) {
		css.push(`body{${bg.join(";")}}`);
	}
	if (css.length) {
		parts.push(`<style>${css.join("\n")}</style>`);
	}
	return parts.join("\n");
}

/** Insert `extra` before `</head>`; returns [html, inserted]. */
export function insertIntoHead(html: string, extra: string): [string, boolean] {
	if (!extra) {
		return [html, true];
	}
	const i = html.search(/<\/head\s*>/i);
	if (i === -1) {
		return [html, false];
	}
	return [html.slice(0, i) + extra + "\n" + html.slice(i), true];
}

export interface MainSiteTemplateOptions {
	/** Classes for `<body>` (copied from the main page). */
	bodyClass: string;
	/** Classes for `#wbk-content` (copied from the main page). */
	contentClass: string;
}

/**
 * Prepare a template for the main site layout: the plugin menu wrapper is
 * dropped (the main site header replaces it); `<html>`/`<body>` get the classes
 * the main site's CSS and menu depend on; the article area gets the main site's
 * own content wrapper (width) and its text widget wrappers (typography, spacing).
 */
export function adaptTemplateForMainSite(
	template: string,
	opts: MainSiteTemplateOptions = { bodyClass: "", contentClass: "ct cm" },
): { html: string; wrapped: boolean } {
	let html = template.replace(/<header class="aip-header">\s*(\{\{MENU\}\})\s*<\/header>/i, "$1");
	html = html.replace(/<html\b([^>]*)>/i, (_m, attrs: string) =>
		/\sclass\s*=/.test(attrs) ? `<html${attrs}>` : `<html${attrs} class="nojs">`,
	);
	const bodyCls = `wbk-mnav-closed${opts.bodyClass ? ` ${opts.bodyClass}` : ""}`;
	html = html.replace(/<body\b([^>]*)>/i, (_m, attrs: string) =>
		/\sclass\s*=/.test(attrs) ? `<body${attrs}>` : `<body${attrs} class="${escapeAttr(bodyCls)}">`,
	);
	const hasMain = /<main\b[^>]*>/i.test(html) && /<\/main\s*>/i.test(html);
	if (hasMain) {
		html = html
			.replace(
				/(<main\b[^>]*>)/i,
				`$1<div id="wbk-content"${opts.contentClass ? ` class="${escapeAttr(opts.contentClass)}"` : ""}><div class="wbk-inner-content">`,
			)
			.replace(/<\/main\s*>/i, `</div></div></main>`);
	}
	if (/<article\b[^>]*>/i.test(html) && /<\/article\s*>/i.test(html)) {
		html = html
			.replace(
				/(<article\b[^>]*>)/i,
				`<div class="wbk-widget wbk-widget-text"><div class="wbk-widget-content wbk-widget-content-text"><div>$1`,
			)
			.replace(/<\/article\s*>/i, `</article></div></div></div>`);
	}
	return { html, wrapped: hasMain };
}
