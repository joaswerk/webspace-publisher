import { App, Component, MarkdownRenderer, Notice, TFile, Vault } from "obsidian";
import { PageRenderer } from "../export/siteBuilder";

/**
 * Renders markdown with Obsidian's own renderer (plan section 5.1):
 * MarkdownRenderer.render is awaited, the render component is loaded and
 * unloaded in `finally`, and the finished DOM is serialized only after
 * rendering completed. Async embed completion is given one microtask turn;
 * remaining renderer-plugin gaps are reported as warnings upstream.
 */
export class ObsidianPageRenderer implements PageRenderer {
	constructor(
		private readonly app: App,
		private readonly component: Component,
	) {}

	async render(markdown: string, sourcePath: string): Promise<string> {
		const el = createEl("div");
		el.addClass("aip-render-root");
		try {
			await MarkdownRenderer.render(
				this.app,
				markdown,
				el,
				sourcePath,
				this.component,
			);
			await settleAsyncEmbeds();
			return el.innerHTML;
		} catch (e) {
			new Notice(
				`Rendering fehlgeschlagen für "${sourcePath}": ${String(e)}`,
			);
			throw e;
		}
	}
}

async function settleAsyncEmbeds(): Promise<void> {
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export function findVaultFile(vault: Vault, path: string): TFile | null {
	const file = vault.getAbstractFileByPath(path);
	return file instanceof TFile ? file : null;
}
