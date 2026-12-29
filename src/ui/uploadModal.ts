import { App, Modal } from "obsidian";
import type { UploadPlan } from "../upload/uploadPlan";

const LIST_LIMIT = 150;

export interface UploadModalInput {
	title: string;
	/** "user@host:/pfad/" */
	targetLabel: string;
	localRoot: string;
	plan: UploadPlan;
	/** Files in the export folder that do not belong to the export; they are not uploaded. */
	foreign: string[];
	/** The list on the server still names server and account and is rewritten with this upload. */
	renewList: boolean;
	/** Runs the upload; resolves with a result text or throws with a message. */
	run: () => Promise<{ summary: string; reportPath: string | null }>;
	openReport: (path: string) => void;
}

/**
 * Preview before every upload: what is new, changed, unchanged. Nothing is
 * transferred until the user confirms; nothing is ever deleted on the server.
 */
export class UploadModal extends Modal {
	constructor(
		app: App,
		private readonly input: UploadModalInput,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		const { plan } = this.input;
		contentEl.empty();
		contentEl.createEl("h2", { text: this.input.title });
		contentEl.createEl("p", { text: `Ziel: ${this.input.targetLabel}` });
		contentEl.createEl("p", { text: `Lokal: ${this.input.localRoot}` });
		const toSend = plan.added.length + plan.changed.length;
		contentEl.createEl("p", {
			text: `${plan.added.length} neu, ${plan.changed.length} geändert, ${plan.unchanged.length} unverändert (werden übersprungen). Auf dem Server wird nichts gelöscht.`,
		});
		if (this.input.renewList) {
			contentEl.createEl("p", {
				text: "Die Upload-Liste auf dem Server enthält noch Servername, Kontokennung und Pfad. Sie wird dabei durch eine Fassung ohne diese Angaben ersetzt.",
			});
		}
		this.renderList("Neu", plan.added.map((f) => f.rel));
		this.renderList("Geändert", plan.changed.map((f) => f.rel));

		this.renderList("Wird nicht hochgeladen, gehört nicht zum Export", this.input.foreign);

		const status = contentEl.createEl("p");
		const buttons = contentEl.createDiv();
		const go = buttons.createEl("button", { text: toSend > 0 ? `${toSend} Datei(en) hochladen` : this.input.renewList ? "Upload-Liste erneuern" : "Nichts zu übertragen" });
		go.disabled = toSend === 0 && !this.input.renewList;
		const cancel = buttons.createEl("button", { text: "Schließen" });
		cancel.addEventListener("click", () => this.close());
		go.addEventListener("click", () => {
			go.disabled = true;
			cancel.disabled = true;
			status.setText("Lade hoch … bitte warten.");
			this.input
				.run()
				.then((res) => {
					status.setText(res.summary);
					if (res.reportPath) {
						const b = buttons.createEl("button", { text: "Bericht öffnen" });
						const path = res.reportPath;
						b.addEventListener("click", () => {
							this.input.openReport(path);
							this.close();
						});
					}
				})
				.catch((e: unknown) => {
					status.setText(`Upload fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
				})
				.finally(() => {
					cancel.disabled = false;
				});
		});
	}

	private renderList(title: string, items: string[]): void {
		if (items.length === 0) {
			return;
		}
		this.contentEl.createEl("h4", { text: `${title} (${items.length})` });
		const ul = this.contentEl.createEl("ul");
		for (const item of items.slice(0, LIST_LIMIT)) {
			ul.createEl("li", { text: item });
		}
		if (items.length > LIST_LIMIT) {
			ul.createEl("li", { text: `… und ${items.length - LIST_LIMIT} weitere (siehe Bericht)` });
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
