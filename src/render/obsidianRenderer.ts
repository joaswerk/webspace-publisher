import {
	App,
	Component,
	MarkdownRenderer,
	Notice,
	TFile,
	Vault,
	finishRenderMath,
	getLinkpath,
} from "obsidian";
import { PageRenderer } from "../export/siteBuilder";
import { removeEmbeddedProperties, removeUnpublishedEmbeds } from "./embedScope";

const RENDER_TIMEOUT_MS = 5000;
const POLL_MS = 50;
/** Upper bound for one render call: a hang must become an error message, never a silent stall. */
const HARD_TIMEOUT_MS = 30000;

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error(`${what} dauerte länger als ${ms / 1000} s und wurde abgebrochen.`)),
			ms,
		);
		p.then(
			(v) => {
				clearTimeout(timer);
				resolve(v);
			},
			(e) => {
				clearTimeout(timer);
				reject(e);
			},
		);
	});
}

/**
 * Renders markdown with Obsidian's own renderer (plan section 5.1): the
 * render component is loaded for the duration of the render and unloaded in
 * `finally`; the element is attached (hidden) so renderer plugins that need a
 * live DOM work; the DOM is serialized only after math rendering finished and
 * async embeds are loaded. Anything that cannot be confirmed as finished is
 * reported as a warning instead of being exported silently.
 */
export class ObsidianPageRenderer implements PageRenderer {
	constructor(private readonly app: App) {}

	async render(
		markdown: string,
		sourcePath: string,
		warn?: (message: string) => void,
		isPublished: (path: string) => boolean = () => false,
	): Promise<string> {
		const component = new Component();
		component.load();
		const el = createEl("div");
		el.addClass("aip-render-root");
		el.style.position = "absolute";
		el.style.left = "-10000px";
		el.style.top = "0";
		el.style.width = "800px";
		activeDocument.body.appendChild(el);
		try {
			await withTimeout(
				MarkdownRenderer.render(this.app, markdown, el, sourcePath, component),
				HARD_TIMEOUT_MS,
				`Rendern von "${sourcePath}"`,
			);
			// MathJax is loaded lazily by Obsidian; without any formula on the page
			// finishRenderMath() throws "MathJax is not defined" and aborts the export.
			if (el.querySelector(".math, mjx-container")) {
				await withTimeout(finishRenderMath(), RENDER_TIMEOUT_MS, "Formel-Rendering");
			}
			const settled = await waitForEmbeds(el);
			if (!settled) {
				warn?.(
					`Eingebettete Inhalte in "${sourcePath}" waren nach ${RENDER_TIMEOUT_MS / 1000} s noch nicht vollständig geladen - Export an dieser Stelle möglicherweise unvollständig.`,
				);
			}
			removeUnpublishedEmbeds(
				el,
				sourcePath,
				(target, from) => this.app.metadataCache.getFirstLinkpathDest(getLinkpath(target), from)?.path ?? null,
				isPublished,
				(message) => warn?.(message),
			);
			removeEmbeddedProperties(el);
			return el.innerHTML;
		} catch (e) {
			new Notice(`Rendering fehlgeschlagen für "${sourcePath}": ${String(e)}`);
			throw e;
		} finally {
			component.unload();
			el.remove();
		}
	}
}

/** Polls until no embed is still loading; false on timeout. */
async function waitForEmbeds(el: HTMLElement): Promise<boolean> {
	const deadline = Date.now() + RENDER_TIMEOUT_MS;
	await sleep(0);
	while (el.querySelector(".is-loading, .internal-embed:not(.is-loaded)")) {
		if (Date.now() > deadline) {
			return false;
		}
		await sleep(POLL_MS);
	}
	return true;
}

function sleep(ms: number): Promise<void> {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function findVaultFile(vault: Vault, path: string): TFile | null {
	const file = vault.getAbstractFileByPath(path);
	return file instanceof TFile ? file : null;
}
