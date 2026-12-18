import { App, Modal, Notice } from "obsidian";
import { ShareBuildReport } from "../share/shareBuilder";
import { CorruptShare, expiryStatus, ShareNaming, ShareRecord } from "../share/shareManager";

async function copyText(text: string, what: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		new Notice(`${what} in die Zwischenablage kopiert.`);
	} catch (e) {
		new Notice(`${what} konnte nicht kopiert werden: ${String(e)}`, 0);
	}
}

/** Result of one share export: link, warnings, notices, written files. */
export class ShareResultModal extends Modal {
	constructor(
		app: App,
		private readonly report: ShareBuildReport,
		private readonly isNew: boolean,
		private readonly exportRoot: string,
		private readonly expiresAt: string | undefined,
		private readonly naming: ShareNaming = "token",
		private readonly previousUrl?: string,
		private readonly reportPath: string | null = null,
		private readonly openReport: (path: string) => void = () => undefined,
		private readonly onUpload?: () => void,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("webspace-publisher-report");
		contentEl.createEl("h2", { text: this.isNew ? "Freigabe erstellt" : "Freigabe aktualisiert" });
		contentEl.createEl("p", {
			text: `Lokal exportiert nach "${this.exportRoot}/${this.report.folder}". Der Link ist erst erreichbar, wenn der Share hochgeladen ist (Befehl „Share der aktuellen Notiz hochladen (SFTP)“).`,
		});
		contentEl.createEl("p", { text: this.report.url, cls: "webspace-publisher-url" });
		if (this.expiresAt) {
			contentEl.createEl("p", { text: `Ablauf-Marke (expires_at): ${this.expiresAt}. Es wird nichts automatisch gelöscht.` });
		}
		if (this.naming === "filename") {
			contentEl.createEl("p", {
				text: "Achtung: Dieser Link ist aus dem Notiznamen abgeleitet und damit erratbar. Nicht für vertrauliche Inhalte verwenden.",
				cls: "webspace-publisher-expired",
			});
		}
		if (this.previousUrl) {
			contentEl.createEl("p", {
				text: `Das Namensschema wurde geändert: Es gibt einen neuen Link. Der bisherige Link ${this.previousUrl} bleibt als Ordner bestehen (der Export löscht nie) und wird in Phase 4 mit Bestätigung entfernt.`,
			});
		}
		if (this.reportPath) {
			const row = contentEl.createEl("p", { text: `Bericht gespeichert: ${this.reportPath} ` });
			const rb = row.createEl("button", { text: "Bericht öffnen" });
			const rp = this.reportPath;
			rb.addEventListener("click", () => {
				this.openReport(rp);
				this.close();
			});
		}
		const copy = contentEl.createEl("button", { text: "Link kopieren" });
		copy.addEventListener("click", () => void copyText(this.report.url, "Link"));
		if (this.onUpload) {
			const up = contentEl.createEl("button", { text: "Jetzt hochladen (SFTP)" });
			up.addEventListener("click", () => {
				this.close();
				this.onUpload?.();
			});
		}

		if (this.report.notices.length > 0) {
			contentEl.createEl("h3", { text: "Hinweise" });
			const ul = contentEl.createEl("ul");
			for (const n of this.report.notices) {
				ul.createEl("li", { text: n });
			}
		}
		if (this.report.warnings.length > 0) {
			contentEl.createEl("h3", { text: `Warnungen (${this.report.warnings.length})` });
			const ul = contentEl.createEl("ul");
			for (const w of this.report.warnings) {
				ul.createEl("li", { text: `${w.sourcePath}: ${w.message}` });
			}
		}
		contentEl.createEl("h3", { text: "Geschriebene Dateien" });
		const files = contentEl.createEl("ul");
		for (const f of this.report.written) {
			files.createEl("li", { text: f });
		}
		contentEl.createEl("button", { text: "Schließen" }).addEventListener("click", () => this.close());
	}
}

/** Overview of all shares, expired ones marked; nothing is deleted here (Phase 4, with confirmation). */
export class SharesOverviewModal extends Modal {
	constructor(
		app: App,
		private readonly records: ShareRecord[],
		private readonly corrupt: CorruptShare[],
		private readonly now: Date,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("webspace-publisher-report");
		contentEl.createEl("h2", { text: `Freigaben (${this.records.length})` });
		if (this.records.length === 0 && this.corrupt.length === 0) {
			contentEl.createEl("p", { text: "Noch keine Freigaben." });
		}
		const sorted = [...this.records].sort((a, b) => a.notePath.localeCompare(b.notePath));
		for (const r of sorted) {
			const status = expiryStatus(r, this.now);
			const box = contentEl.createDiv({ cls: "webspace-publisher-share" });
			box.createEl("strong", { text: r.notePath });
			box.createEl("div", { text: r.url });
			box.createEl("div", {
				text: `${r.naming === "filename" ? "Name (erratbar)" : "Token"}: ${r.token} · erstellt ${r.createdAt.slice(0, 10)} · aktualisiert ${r.updatedAt.slice(0, 10)}`,
			});
			if (status === "expired") {
				box.createEl("div", {
					text: `ABGELAUFEN (expires_at: ${r.expiresAt}). Es wird nichts automatisch gelöscht; Entfernen auf dem Server folgt in Phase 4 mit Bestätigung.`,
					cls: "webspace-publisher-expired",
				});
			} else if (status === "active") {
				box.createEl("div", { text: `Läuft ab: ${r.expiresAt}` });
			} else if (status === "invalid") {
				box.createEl("div", { text: `expires_at "${r.expiresAt}" ist kein gültiges Datum.`, cls: "webspace-publisher-expired" });
			}
			box.createEl("button", { text: "Link kopieren" }).addEventListener("click", () => void copyText(r.url, "Link"));
		}
		if (this.corrupt.length > 0) {
			contentEl.createEl("h3", { text: `Beschädigte Einträge (${this.corrupt.length})` });
			const ul = contentEl.createEl("ul");
			for (const c of this.corrupt) {
				ul.createEl("li", { text: `${c.id}: ${c.reason} (Kopie: ${c.backupPath}). Die Originaldatei wurde nicht verändert.` });
			}
		}
		contentEl.createEl("button", { text: "Schließen" }).addEventListener("click", () => this.close());
	}
}
