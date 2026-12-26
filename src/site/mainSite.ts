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
 * Data taken over from the main website (`main_site` in `_site.md`): the main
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
	/** Classes of the main page's `<body>` (without the open/closed menu state); optional in older caches. */
	bodyClass?: string;
	/** Classes of the main page's `#wbk-content` (e.g. "ct cm"); optional in older caches. */
	contentClass?: string;
}

/** Used when the main page does not tell (or an older cache lacks the fields). */
export const DEFAULT_BODY_CLASS =
	"wbk-no-logo wbk-no-actionbar1 wbk-no-actionbar2 wbk-no-title wbk-no-subtitle wbk-no-languages wbk-has-mainnav wbk-no-subnav";
export const DEFAULT_CONTENT_CLASS = "ct cm";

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

	const body = findElement(html, (t) => t === "body");
	const bodyTokens = classTokens(getAttr(body?.attrs ?? "", "class")).filter(
		(c) => c !== "wbk-mnav-opened" && c !== "wbk-mnav-closed",
	);
	const content = findElement(html, (_t, a) => getAttr(a, "id") === "wbk-content");
	const contentTokens = classTokens(getAttr(content?.attrs ?? "", "class"));

	return {
		sourceUrl: pageUrl,
		fetchedAt: new Date().toISOString(),
		bodyClass: bodyTokens.join(" "),
		contentClass: contentTokens.join(" "),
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
		warn(`main_site "${url}" ist keine gültige http(s)-Adresse; Export ohne Hauptseiten-Menü.`);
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

const EXPAND_BUTTON =
	`<button class="expand" aria-haspopup="true" aria-expanded="false" aria-label="Untermenü"><svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" version="1.1" width="32" height="32" viewBox="0 0 32 32"><path d="M 5.0834812,6.9296576 1.4713978,10.54174 15.999998,25.070342 30.528602,10.54174 26.916518,6.9296576 15.999998,17.846175 z" /></svg></button>`;

/** Menu button of the main site (opens the slide-in menu on narrow screens). */
const MNAV_BUTTON =
	`<a href="#" id="wbk-mnav-button" aria-haspopup="true" aria-expanded="false" aria-label="Navigation anzeigen">` +
	`<svg aria-hidden="true" class="opener" xmlns="http://www.w3.org/2000/svg" version="1.1" width="46" height="46" viewBox="0 0 46 46"><path d="m 4,33 38,0 0,4 -38,0 z m 0,-12 38,0 0,4 -38,0 z M 4,9 42,9 42,13 4,13 z" /></svg>` +
	`<svg aria-hidden="true" class="hider" xmlns="http://www.w3.org/2000/svg" version="1.1" width="46" height="46" viewBox="0 0 46 46"><path d="M 10.96875,8.15625 8.15625,10.96875 20.1875,23 8.15625,35.03125 10.96875,37.84375 23,25.8125 35.03125,37.84375 37.84375,35.03125 25.8125,23 37.84375,10.96875 35.03125,8.15625 23,20.1875 10.96875,8.15625 z" /></svg>` +
	`</a>`;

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
				? `${EXPAND_BUTTON}<ul${item.subClass ? ` class="${escapeAttr(item.subClass)}"` : ""}>${childHtml}</ul>`
				: "";
			return `<li${cls}><a${aCls} href="${escapeAttr(item.href)}"${cur}><span class="txt">${escapeHtml(item.label)}</span></a>${sub}</li>`;
		})
		.join("");
}

/**
 * Header with the same structure and ids as the main site (menu button,
 * `header#tpl-header > div.nav-box > nav > ul#wbk-main-nav`), so that the main
 * site's own CSS applies to the menu, its sub menus and the mobile menu.
 * `currentUrl` is the public URL of the exported page.
 */
export function renderSiteHeader(data: MainSiteData, currentUrl: string): string {
	const current = pathOf(currentUrl);
	const cls = data.navClass ? ` class="${escapeAttr(data.navClass)}"` : "";
	return (
		MNAV_BUTTON +
		`<header id="tpl-header"><div class="nav-box" id="nav-box">` +
		`<nav><ul id="wbk-main-nav"${cls}>${renderItems(data.items, current)}</ul></nav>` +
		`<div id="wbk-anchoroffset"></div>` +
		`</div></header>`
	);
}

/**
 * Small embedded menu script. The main site's CSS does all the drawing and reacts
 * to state classes that the main site's own script sets; this script sets the same
 * ones: `wbk-mnav-opened`/`wbk-mnav-closed` on the body (menu button), `expanded`
 * on a menu item (arrow button; also the tap on narrow screens), `hover` (mouse
 * and keyboard focus on wide screens). It also keeps the page content below the
 * fixed menu bar on wide screens. Without JavaScript the menu stays a plain list.
 */
export const SITE_MENU_SCRIPT = `(function(){
var d=document,r=d.documentElement,b=d.body;
r.className=(r.className.replace(/(^|\\s)nojs(?=\\s|$)/g,' ')+' aip-js').replace(/\\s+/g,' ').trim();
var nav=d.getElementById('wbk-main-nav');if(!nav){return;}
var btn=d.getElementById('wbk-mnav-button');
var box=d.getElementById('nav-box');
function wide(){return window.matchMedia('(min-width: 834.01px) and (min-height: 566.01px)').matches;}
function setOpen(o){b.classList.toggle('wbk-mnav-opened',o);b.classList.toggle('wbk-mnav-closed',!o);if(btn){btn.setAttribute('aria-expanded',o?'true':'false');}}
function collapse(except){var e=nav.querySelectorAll('li.expanded');for(var i=0;i<e.length;i++){if(e[i]!==except&&!e[i].contains(except)){e[i].classList.remove('expanded');var x=e[i].querySelector(':scope > button.expand');if(x){x.setAttribute('aria-expanded','false');}}}}
if(btn){
btn.classList.add('wbk-mnav-ready');
btn.addEventListener('click',function(ev){ev.preventDefault();setOpen(!b.classList.contains('wbk-mnav-opened'));});
}
var lis=nav.querySelectorAll('li.hasChildren');
for(var i=0;i<lis.length;i++){(function(li){
var x=li.querySelector(':scope > button.expand');
if(x){x.addEventListener('click',function(ev){ev.preventDefault();ev.stopPropagation();var o=!li.classList.contains('expanded');if(o){collapse(li);}li.classList.toggle('expanded',o);x.setAttribute('aria-expanded',o?'true':'false');});}
li.addEventListener('mouseenter',function(){if(wide()){li.classList.add('hover');}});
li.addEventListener('mouseleave',function(){li.classList.remove('hover');});
li.addEventListener('focusin',function(){if(wide()){li.classList.add('hover');}});
li.addEventListener('focusout',function(ev){if(!li.contains(ev.relatedTarget)){li.classList.remove('hover');}});
})(lis[i]);}
d.addEventListener('keydown',function(ev){if(ev.key==='Escape'){setOpen(false);collapse(null);var h=nav.querySelectorAll('li.hover');for(var i=0;i<h.length;i++){h[i].classList.remove('hover');}}});
function pad(){var content=d.getElementById('wbk-content');if(!box||!content){return;}var fixed=window.getComputedStyle(box).position==='fixed';if(fixed){content.style.setProperty('padding-top',box.offsetHeight+'px','important');}else{content.style.removeProperty('padding-top');}}
pad();window.addEventListener('resize',pad);window.addEventListener('load',pad);
})();`;

/** Plugin-owned CSS for the taken-over menu parts (kept minimal; the main site's CSS does the styling). */
/** The text widget wrapper of the main site is inline-block (shrinks to its content); the article must fill the column. */
export const SITE_MENU_CSS = `#wbk-content{box-sizing:border-box}body #wbk-content .wbk-widget-text>.wbk-widget-content-text{display:block !important;width:100% !important;max-width:100% !important}body #wbk-content .aip-article{text-align:left}`;
