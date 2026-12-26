import { NavLayout } from "../config/siteConfig";
import { linkUrlFor } from "../render/linkResolver";
import { escapeAttr, escapeHtml } from "../util/html";

/** What the navigation needs to know about one folder of the site. */
export interface LoadedFolderRef {
	name: string;
	/** Output path prefix, e.g. "reihe-a/unterordner". */
	slug: string;
	seriesPath: string;
	parentPath: string | null;
	/** Path relative to the site folder, e.g. "reihe-a/unterordner". */
	relPath: string;
	/** Menu label: title of the index page, else the folder name. */
	title: string;
	order: number | undefined;
	/** False if the index page has `overview: false`: the folder is only a menu heading. */
	hasPage: boolean;
	/** `nav_layout` of this folder's index page (inherited by sub folders). */
	navLayout: NavLayout | undefined;
}

export function compareOrder(
	oa: number | undefined,
	ob: number | undefined,
	na: string,
	nb: string,
): number {
	if (oa !== undefined && ob !== undefined && oa !== ob) {
		return oa - ob;
	}
	if (oa !== undefined && ob === undefined) {
		return -1;
	}
	if (ob !== undefined && oa === undefined) {
		return 1;
	}
	return na.localeCompare(nb, "de");
}

export function childFolders<T extends LoadedFolderRef>(all: T[], parentPath: string | null): T[] {
	return all
		.filter((f) => f.parentPath === parentPath)
		.sort((a, b) => compareOrder(a.order, b.order, a.name, b.name));
}

/** Layout of a folder: its own `nav_layout`, else the nearest parent's, else the site default. */
export function effectiveNavLayout(
	folder: LoadedFolderRef,
	all: LoadedFolderRef[],
	siteDefault: NavLayout,
): NavLayout {
	let cur: LoadedFolderRef | undefined = folder;
	while (cur) {
		if (cur.navLayout) {
			return cur.navLayout;
		}
		const parentPath: string | null = cur.parentPath;
		cur = parentPath === null ? undefined : all.find((f) => f.seriesPath === parentPath);
	}
	return siteDefault;
}

function renderLevel(
	all: LoadedFolderRef[],
	parentPath: string | null,
	current: { seriesPath: string; isIndex: boolean },
	relPrefix: string,
): string {
	const items = childFolders(all, parentPath).map((f) => {
		const isCurrent = f.seriesPath === current.seriesPath;
		const isParent = current.seriesPath.startsWith(`${f.seriesPath}/`);
		const kids = renderLevel(all, f.seriesPath, current, relPrefix);
		const classes = ["aip-tree-item"];
		if (isCurrent) {
			classes.push("aip-tree-item--active");
		} else if (isParent) {
			classes.push("aip-tree-item--parent");
		}
		if (kids) {
			classes.push("aip-tree-item--has-children");
		}
		const label = escapeHtml(f.title);
		const head = f.hasPage
			? `<a href="${escapeAttr(linkUrlFor(`${f.slug}/index.html`, "", relPrefix))}"${isCurrent && current.isIndex ? ` aria-current="page"` : ""}>${label}</a>`
			: `<span class="aip-tree-heading">${label}</span>`;
		return `<li class="${classes.join(" ")}">${head}${kids ? `<ul>${kids}</ul>` : ""}</li>`;
	});
	return items.join("");
}

/** The folder tree as navigation, or "" if the layout is none or the site has no folders. */
export function buildFolderNav(args: {
	folders: LoadedFolderRef[];
	current: { seriesPath: string; isIndex: boolean };
	layout: NavLayout;
	relPrefix: string;
}): string {
	if (args.layout === "none" || args.folders.length === 0) {
		return "";
	}
	const tree = renderLevel(args.folders, null, args.current, args.relPrefix);
	if (!tree) {
		return "";
	}
	return (
		`<div class="aip-nav aip-nav--${args.layout}" role="navigation" aria-label="Navigation">` +
		`<details class="aip-navbox" open><summary>Navigation</summary><ul class="aip-tree">${tree}</ul></details>` +
		`<script>${NAV_SCRIPT}</script></div>`
	);
}

/** Collapsed on narrow screens, always open on wide ones; without JavaScript it stays open. */
export const NAV_SCRIPT = `(function(){var m=window.matchMedia('(min-width: 901px)');var s=document.currentScript;var d=s&&s.parentNode&&s.parentNode.querySelector('.aip-navbox');if(!d){return;}function f(){d.open=m.matches;}f();if(m.addEventListener){m.addEventListener('change',f);}})();`;

export const NAV_CSS = `.aip-nav{margin:0 0 1.25rem}
.aip-tree,.aip-tree ul{list-style:none;margin:0;padding:0}
.aip-tree li{position:relative}
.aip-article .aip-tree,.aip-article .aip-tree ul{margin:0;padding:0}
.aip-article .aip-tree li{margin:0}
.aip-tree a,.aip-tree-heading{display:inline-block;padding:.3rem 0;text-decoration:none}
.aip-tree-heading{cursor:default}
.aip-tree-item--active>a{font-weight:700}
.aip-tree-item--parent>a,.aip-tree-item--parent>.aip-tree-heading{font-weight:600}
.aip-navbox>summary{display:none;cursor:pointer;padding:.4rem 0;font-weight:600}
.aip-nav--bar .aip-tree{display:flex;flex-wrap:wrap;gap:.1rem 1.5rem;align-items:flex-start}
.aip-nav--bar .aip-tree ul{display:none;position:absolute;left:0;top:100%;min-width:12rem;padding:.4rem .9rem;background:var(--aip-bg,#fff);border:1px solid rgba(128,128,128,.35);z-index:20}
.aip-nav--bar li:hover>ul,.aip-nav--bar li:focus-within>ul{display:block}
.aip-nav--sidebar .aip-tree ul{margin-left:1rem}
.aip-article:has(>.aip-nav--sidebar){display:grid;grid-template-columns:14rem minmax(0,1fr);column-gap:2rem}
.aip-article:has(>.aip-nav--sidebar)>*{grid-column:2}
.aip-article:has(>.aip-nav--sidebar)>.aip-nav--sidebar{grid-column:1;grid-row:1/span 50}
@media (max-width:900px){
.aip-navbox>summary{display:block}
.aip-nav--bar .aip-tree{flex-direction:column}
.aip-nav--bar .aip-tree ul{display:block;position:static;border:0;padding:0 0 0 1rem;min-width:0}
.aip-article:has(>.aip-nav--sidebar){display:block}
.aip-nav--sidebar .aip-tree ul{margin-left:1rem}
}`;
