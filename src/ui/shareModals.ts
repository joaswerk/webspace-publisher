import { App, Modal, Notice } from "obsidian";
import { ShareMetadata } from "../share/shareManager";
import { ShareBuildResult } from "../export/shareBuilder";

/**
 * Modal after a share export: shows the stable public URL for copying and the
 * written files. Upload to the remote target happens in Phase 3; the page is
 * currently written to the local build output.
 */
export class CreateShareModal extends Modal {
	constructor(
		app: App,
		private readonly meta: ShareMetadata,
		private readonly result: ShareBuildResult,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Share erstellt/aktualisiert" });

		const urlBox = contentEl.createDiv();
		urlBox.createEl("p", { text: "Öffentliche URL (stabil über Updates):" });
		const urlEl = urlBox.createEl("code", { text: this.meta.url });
		urlEl.addClass("aip-share-url");

		const copy = contentEl.createEl("button", { text: "URL kopieren" });
		copy.addEventListener("click", () => {
			void navigator.clipboard.writeText(this.meta.url).then(() => {
				new Notice("Share-URL kopiert.");
			});
		});

		if (this.meta.expiresAt) {
			contentEl.createEl("p", {
				text: `Ablaufdatum: ${this.meta.expiresAt} (nur Markierung - nichts wird automatisch gelöscht)`,
			});
		}

		contentEl.createEl("h3", { text: "Geschriebene Dateien (lokal)" });
		const ul = contentEl.createEl("ul");
		for (const f of this.result.written) {
			ul.createEl("li", { text: f });
		}

		const close = contentEl.createEl("button", { text: "Schließen" });
		close.addEventListener("click", () => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/**
 * Share overview with expiry status. Deletion of a share entry happens only
 * after an explicit confirmation here (Option B) - nothing is deleted
 * automatically, and expiry never deletes on its own.
 */
export class ShareListModal extends Modal {
	constructor(
		app: App,
		private readonly items: Array<{
			meta: ShareMetadata;
			expired: boolean;
		}>,
		private readonly actions: {
			onDelete: (meta: ShareMetadata) => Promise<void>;
		},
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Shares" });

		if (this.items.length === 0) {
			contentEl.createEl("p", { text: "Noch keine Shares erstellt." });
		}

		for (const { meta, expired } of this.items) {
			const row = contentEl.createDiv();
			row.addClass("aip-share-row");
			row.createEl("strong", { text: meta.notePath });
			row.createEl("div", {
				text: `${meta.url}${expired ? " · ABGELAUFEN" : ""}${meta.expiresAt ? ` · läuft/gelaufen am ${meta.expiresAt}` : ""}`,
			});
			const btn = row.createEl("button", {
				text: "Eintrag löschen …",
			});
			btn.addEventListener("click", () => {
				const confirmRow = row.createDiv();
				confirmRow.createEl("span", {
					text: "Wirklich löschen? (Metadaten-Eintrag; Remote-Dateien werden erst nach Bestätigung in der Serververwaltung entfernt.)",
				});
				const yes = confirmRow.createEl("button", { text: "Ja, löschen" });
				yes.addEventListener("click", () => {
					void this.actions.onDelete(meta).then(() => {
						new Notice("Share-Eintrag gelöscht.");
						row.remove();
					});
				});
				const no = confirmRow.createEl("button", { text: "Abbrechen" });
				no.addEventListener("click", () => confirmRow.remove());
			});
		}

		const close = contentEl.createEl("button", { text: "Schließen" });
		close.addEventListener("click", () => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
