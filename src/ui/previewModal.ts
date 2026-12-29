import { App, Modal } from "obsidian";
import { BuildReport } from "../export/siteBuilder";

/**
 * Pre-export report modal (plan section 10): shows target, scope, warnings,
 * excluded drafts and written files. In Phase 1 (local export without network)
 * there is nothing to confirm for upload; the report is informational.
 */
export class PreviewModal extends Modal {
	constructor(
		app: App,
		private readonly report: BuildReport,
		private readonly buildPath: string,
		private readonly reportPath: string | null = null,
		private readonly openReport: (path: string) => void = () => undefined,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Exportbericht" });

		const summary = contentEl.createEl("p");
		summary.setText(
			`Site "${this.report.siteId}" wurde nach "${this.buildPath}" exportiert. ` +
				`${this.report.written.length} Datei(en) geschrieben.`,
		);

		if (this.reportPath) {
			const row = contentEl.createEl("p", { text: `Bericht gespeichert: ${this.reportPath} ` });
			const b = row.createEl("button", { text: "Bericht öffnen" });
			const path = this.reportPath;
			b.addEventListener("click", () => {
				this.openReport(path);
				this.close();
			});
		}

		if (this.report.warnings.length > 0) {
			contentEl.createEl("h3", { text: `Warnungen (${this.report.warnings.length})` });
			const ul = contentEl.createEl("ul");
			for (const w of this.report.warnings) {
				ul.createEl("li", { text: `${w.sourcePath}: ${w.message}` });
			}
		}

		if (this.report.excludedDrafts.length > 0) {
			contentEl.createEl("h3", { text: "Ausgeschlossene Entwürfe (draft)" });
			const ul = contentEl.createEl("ul");
			for (const d of this.report.excludedDrafts) {
				ul.createEl("li", { text: d });
			}
		}

		if (this.report.removed.length > 0) {
			contentEl.createEl("h3", { text: "Aus dem Exportordner entfernt (nicht mehr aktuell)" });
			const ul = contentEl.createEl("ul");
			for (const f of this.report.removed) {
				ul.createEl("li", { text: f });
			}
		}

		if (this.report.excludedSnippetOnly.length > 0) {
			contentEl.createEl("h3", { text: "Nur für Snippets (snippet_only: true), nicht als Seite exportiert" });
			const ul = contentEl.createEl("ul");
			for (const d of this.report.excludedSnippetOnly) {
				ul.createEl("li", { text: d });
			}
		}

		if (this.report.externalAssets.length > 0) {
			contentEl.createEl("h3", { text: `Extern geladene Dateien (${this.report.externalAssets.length})` });
			contentEl.createEl("p", { text: "Bitte die Nutzungsrechte dieser Dateien prüfen." });
			const ulx = contentEl.createEl("ul");
			for (const a of this.report.externalAssets) {
				ulx.createEl("li", { text: `${a.url} -> ${a.file}` });
			}
		}

		contentEl.createEl("h3", { text: "Geschriebene Dateien" });
		const ul = contentEl.createEl("ul");
		for (const f of this.report.written) {
			ul.createEl("li", { text: f });
		}

		const close = contentEl.createEl("button", { text: "Schließen" });
		close.addEventListener("click", () => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
