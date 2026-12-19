import { ExternalFetcher } from "../assets/externalAssets";
import { escapeAttr, escapeHtml, stripTags } from "../util/html";
import {
	childElements,
	decodeEntities,
	findElement,
	findElements,
	getAttr,
	stripNonMarkup,
} from "../util/htmlTree";

/**
 * Data taken over from the main website (`hauptseite` in `_site.md`): the main
 * menu (with submenus), the footer and the stylesheet addresses. Everything is
 * read at each export; the last successful result is cached so that an export
 * still works when the main site is unreachable.
 */
export interface MenuItem {
	label: string;
	/** Absolute http(s)/mailto/tel URL or "#". */
	href: string;
	liClasses: string[];
	aClass: string;
	/** Class of the nested `<ul>`. */
	subClass: string;
	children: MenuItem[];
}

export interface MainSiteData {
	sourceUrl: string;
	fetchedAt: string;
	items: MenuItem[];
	/** Class of the main `<ul id="wbk-main-nav">`. */
	navClass: string;
	/** Outer HTML of `#wbk-footer` with absolute URLs; empty if the page has none. */
	footerHtml: string;
	/** Same-origin stylesheets of the main page, in page order (full URLs incl. ?v=). */
	stylesheets: string[];
	/** Number of stylesheet links on other hosts that were ignored. */
	foreignStylesheets: string[];
}

export interface MainSiteCache {
	get(url: string): MainSiteData | undefined;
	set(url: string, data: MainSiteData): void | Promise<void>;
}

const NAV_ID = "wbk-main-nav";
const FOOTER_ID = "wbk-footer";

function classTokens(raw: string | null): string[] {
	return (raw ?? "")
		.split(/\s+/)
		.map((c) => c.trim())
		.filter((c) => /^[\w-]+$/.test(c));
}

/** Absolute, safe URL (http/https/mailto/tel) relative to `base`; "#" for anything else. */
export function absoluteUrl(href: string, base: string): string {
	const h = href.trim();
	if (!h || h.startsWith("#")) {
		return h || "#";
	}
	try {
		const u = new URL(h, base);
		return /^(https?:|mailto:|tel:)$/.test(u.protocol) ? u.toString() : "#";
	} catch {
		return "#";
	}
}

function parseList(ulInner: string, base: string): MenuItem[] {
	const items: MenuItem[] = [];
	for (const li of childElements(ulInner, "li")) {
		const sub = findElement(li.inner, (t) => t === "ul");
		const own = sub ? li.inner.slice(0, sub.start) : li.inner;
		const a = findElement(own, (t) => t === "a");
		const label = decodeEntities(stripTags(a ? a.inner : own)).replace(/\s+/g, " ").trim();
		if (!label) {
			continue;
		}
		items.push({
			label,
			href: a ? absoluteUrl(getAttr(a.attrs, "href") ?? "", base) : "#",
			liClasses: classTokens(getAttr(li.attrs, "class")).filter(
				(c) => c !== "active" && c !== "activeParent",
			),
			aClass: classTokens(getAttr(a?.attrs ?? "", "class")).join(" "),
			subClass: sub ? classTokens(getAttr(sub.attrs, "class")).join(" ") : "",
			children: sub ? parseList(sub.inner, base) : [],
		});
	}
	return items;
}

/** Rewrite href/src in a fragment to absolute URLs; drop scripts and event handlers. */
function absolutizeFragment(html: string, base: string): string {
	return stripNonMarkup(html)
		.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
		.replace(
			/\s(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
			(_m, attr: string, dq?: string, sq?: string) =>
				` ${attr}="${escapeAttr(absoluteUrl(decodeEntities(dq ?? sq ?? ""), base))}"`,
		);
}

/** Parse the main page. Pure function; throws if no main menu is found. */
export function parseMainSite(rawHtml: string, pageUrl: string): MainSiteData {
	// Comments, scripts and styles may contain markup-like text; never search in them.
	const html = stripNonMarkup(rawHtml);
	const nav = findElement(html, (t, a) => t === "ul" && getAttr(a, "id") === NAV_ID);
	if (!nav) {
		throw new Error(`Kein Hauptmenü (#${NAV_ID}) auf der Hauptseite gefunden.`);
	}
	const items = parseList(nav.inner, pageUrl);
	if (items.length === 0) {
		throw new Error(`Das Hauptmenü (#${NAV_ID}) enthält keine Einträge.`);
	}

	const footer = findElement(html, (_t, a) => getAttr(a, "id") === FOOTER_ID);
	let origin = "";
	try {
		origin = new URL(pageUrl).origin;
	} catch {
		/* checked by the caller */
	}
	const stylesheets: string[] = [];
	const foreign: string[] = [];
	for (const l of findElements(html, (t, a) => t === "link" && /stylesheet/i.test(getAttr(a, "rel") ?? ""))) {
		const href = getAttr(l.attrs, "href");
		if (!href) {
			continue;
		}
		const abs = absoluteUrl(href, pageUrl);
		if (abs === "#") {
			continue;
		}
		if (new URL(abs).origin === origin) {
			if (!stylesheets.includes(abs)) {
				stylesheets.push(abs);
			}
		} else {
			foreign.push(abs);
		}
	}

	return {
		sourceUrl: pageUrl,
		fetchedAt: new Date().toISOString(),
		items,
		navClass: classTokens(getAttr(nav.attrs, "class")).join(" "),
		footerHtml: footer ? absolutizeFragment(html.slice(footer.start, footer.end), pageUrl) : "",
		stylesheets,
		foreignStylesheets: foreign,
	};
}

export function isValidMainSiteUrl(url: string): boolean {
	try {
		return /^https?:$/.test(new URL(url).protocol);
	} catch {
		return false;
	}
}

function isMainSiteData(v: unknown): v is MainSiteData {
	if (!v || typeof v !== "object") {
		return false;
	}
	const d = v as Partial<MainSiteData>;
	return (
		typeof d.sourceUrl === "string" &&
		Array.isArray(d.items) &&
		d.items.length > 0 &&
		Array.isArray(d.stylesheets) &&
		typeof d.footerHtml === "string"
	);
}

/**
 * Load the main page for an export. Order: fresh download -> cache (warning) ->
 * null (warning; the export then continues without the main site menu).
 */
export async function loadMainSite(
	url: string,
	fetcher: ExternalFetcher | undefined,
	cache: MainSiteCache | undefined,
	warn: (message: string) => void,
): Promise<MainSiteData | null> {
	if (!isValidMainSiteUrl(url)) {
		warn(`hauptseite "${url}" ist keine gültige http(s)-Adresse; Export ohne Hauptseiten-Menü.`);
		return null;
	}
	let failure = "kein Downloader verfügbar";
	if (fetcher) {
		try {
			const res = await fetcher.fetch(url);
			const data = parseMainSite(new TextDecoder("utf-8").decode(res.bytes), url);
			await cache?.set(url, data);
			return data;
		} catch (e) {
			failure = e instanceof Error ? e.message : String(e);
		}
	}
	const cached = cache?.get(url);
	if (isMainSiteData(cached)) {
		warn(
			`Hauptseite ${url} nicht verfügbar (${failure}); Menü, Footer und Stylesheets stammen aus dem Zwischenspeicher vom ${cached.fetchedAt.slice(0, 10)}.`,
		);
		return cached;
	}
	warn(`Hauptseite ${url} nicht verfügbar (${failure}) und kein Zwischenspeicher vorhanden; Export ohne Hauptseiten-Menü.`);
	return null;
}

function pathOf(url: string): string | null {
	try {
		const u = new URL(url);
		return decodeURIComponent(u.pathname).replace(/\/index\.html?$/i, "/").replace(/\/+$/, "") || "/";
	} catch {
		return null;
	}
}

type Match = "self" | "within" | null;

/** self = same page; within = the page lies below this item's path (e.g. /kurse/ for /kurse/x/a.html). */
function matchOf(item: MenuItem, current: string | null): Match {
	if (current === null || item.href === "#") {
		return null;
	}
	const p = pathOf(item.href);
	if (p === null) {
		return null;
	}
	if (p === current) {
		return "self";
	}
	return p !== "/" && current.startsWith(`${p}/`) ? "within" : null;
}

function hasActive(items: MenuItem[], current: string | null): boolean {
	return items.some((i) => matchOf(i, current) !== null || hasActive(i.children, current));
}

function renderItems(items: MenuItem[], current: string | null): string {
	return items
		.map((item) => {
			const m = matchOf(item, current);
			const childHtml = renderItems(item.children, current);
			const classes = [...item.liClasses];
			if (item.children.length > 0 && !classes.includes("hasChildren")) {
				classes.push("hasChildren");
			}
			if (m === "self") {
				classes.push("active");
			} else if (m === "within" || hasActive(item.children, current)) {
				classes.push("activeParent");
			}
			const cls = classes.length ? ` class="${escapeAttr(classes.join(" "))}"` : "";
			const aCls = item.aClass ? ` class="${escapeAttr(item.aClass)}"` : "";
			const cur = m === "self" ? ` aria-current="page"` : "";
			const sub = item.children.length
				? `<ul${item.subClass ? ` class="${escapeAttr(item.subClass)}"` : ""}>${childHtml}</ul>`
				: "";
			return `<li${cls}><a${aCls} href="${escapeAttr(item.href)}"${cur}>${escapeHtml(item.label)}</a>${sub}</li>`;
		})
		.join("");
}

/**
 * Header with the same structure and ids as the main site
 * (`header#tpl-header > div.nav-box > nav > ul#wbk-main-nav`) so that the main
 * site's own CSS applies. `currentUrl` is the public URL of the exported page.
 */
export function renderSiteHeader(data: MainSiteData, currentUrl: string): string {
	const current = pathOf(currentUrl);
	const cls = data.navClass ? ` class="${escapeAttr(data.navClass)}"` : "";
	return (
		`<header id="tpl-header"><div class="nav-box">` +
		`<button type="button" class="aip-nav-toggle" aria-label="Menü" aria-expanded="false" aria-controls="${"wbk-main-nav"}" hidden>☰</button>` +
		`<nav><ul id="wbk-main-nav"${cls}>${renderItems(data.items, current)}</ul></nav>` +
		`</div></header>`
	);
}

/**
 * Small embedded menu script: mobile toggle, tap to open submenus on narrow
 * screens (first tap opens, second follows the link) and keyboard access.
 * Without JavaScript the menu stays a plain, fully usable list.
 */
export const SITE_MENU_SCRIPT = `(function(){
var d=document,r=d.documentElement;r.className+=' aip-js';
var h=d.getElementById('tpl-header');if(!h){return;}
var b=h.querySelector('.aip-nav-toggle'),n=d.getElementById('wbk-main-nav');if(!b||!n){return;}
b.hidden=false;
function narrow(){return window.matchMedia('(max-width: 900px)').matches;}
b.addEventListener('click',function(){var o=h.classList.toggle('aip-nav-open');b.setAttribute('aria-expanded',o?'true':'false');});
var lis=n.querySelectorAll('li');
for(var i=0;i<lis.length;i++){(function(li){
var a=li.querySelector(':scope > a'),u=li.querySelector(':scope > ul');if(!a||!u){return;}
a.addEventListener('click',function(e){if(narrow()&&!li.classList.contains('aip-open')){e.preventDefault();li.classList.add('aip-open');}});
li.addEventListener('focusin',function(){li.classList.add('aip-open');});
li.addEventListener('focusout',function(e){if(!li.contains(e.relatedTarget)){li.classList.remove('aip-open');}});
})(lis[i]);}
d.addEventListener('keydown',function(e){if(e.key==='Escape'){h.classList.remove('aip-nav-open');b.setAttribute('aria-expanded','false');var o=n.querySelectorAll('.aip-open');for(var i=0;i<o.length;i++){o[i].classList.remove('aip-open');}}});
})();`;

/** Plugin-owned CSS for the taken-over menu parts (kept minimal; the main site's CSS does the styling). */
export const SITE_MENU_CSS = `.aip-nav-toggle{display:none;background:none;border:0;font-size:1.6rem;line-height:1;padding:.4rem .8rem;cursor:pointer;color:inherit}
@media (max-width:900px){
.aip-js .aip-nav-toggle{display:block}
.aip-js #tpl-header #wbk-main-nav{display:none}
.aip-js #tpl-header.aip-nav-open #wbk-main-nav{display:block}
.aip-js #tpl-header #wbk-main-nav li.aip-open>ul{display:block}
}
@media (min-width:901px){#tpl-header #wbk-main-nav li.aip-open>ul{display:block}}`;
