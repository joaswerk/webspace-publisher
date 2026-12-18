import { App, Modal } from "obsidian";
import type { HostKeyEntry } from "../upload/hostKeys";

/** Generic confirmation with a list of lines; resolves true only on an explicit click. */
export function confirmDialog(
	app: App,
	title: string,
	lines: string[],
	confirmLabel: string,
	items: string[] = [],
): Promise<boolean> {
	return new Promise((resolve) => {
		let decided = false;
		const modal = new (class extends Modal {
			onOpen(): void {
				const { contentEl } = this;
				contentEl.empty();
				contentEl.createEl("h2", { text: title });
				for (const l of lines) {
					contentEl.createEl("p", { text: l });
				}
				if (items.length > 0) {
					const ul = contentEl.createEl("ul");
					for (const i of items) {
						ul.createEl("li", { text: i });
					}
				}
				const row = contentEl.createDiv();
				const ok = row.createEl("button", { text: confirmLabel, cls: "mod-warning" });
				const no = row.createEl("button", { text: "Abbrechen" });
				ok.addEventListener("click", () => {
					decided = true;
					resolve(true);
					this.close();
				});
				no.addEventListener("click", () => this.close());
			}
			onClose(): void {
				this.contentEl.empty();
				if (!decided) {
					resolve(false);
				}
			}
		})(app);
		modal.open();
	});
}

/** First contact with a server: shows the fingerprints; trust is given only by an explicit click. */
export function confirmHostKey(app: App, host: string, port: number, entries: HostKeyEntry[]): Promise<boolean> {
	return confirmDialog(
		app,
		"Server-Schlüssel bestätigen",
		[
			`Zum ersten Mal wird eine Verbindung zu ${host} (Port ${port}) aufgebaut. Der Server meldet diese Fingerabdrücke (Fingerprints):`,
			"Vergleiche sie, wenn möglich, mit den Angaben in deinem Hosting-Konto (KAS). Nur wenn sie stimmen, bestätigen. Der Schlüssel wird dann gespeichert; ändert er sich später, bricht jeder Upload ab.",
		],
		"Fingerprint stimmt, vertrauen",
		entries.map((e) => `${e.type}: ${e.fingerprint}`),
	);
}

/** Lets the user pick one backup set; resolves its name or null. */
export function chooseBackupSet(app: App, title: string, sets: Array<{ name: string; label: string }>): Promise<string | null> {
	return new Promise((resolve) => {
		let decided = false;
		const modal = new (class extends Modal {
			onOpen(): void {
				const { contentEl } = this;
				contentEl.empty();
				contentEl.createEl("h2", { text: title });
				contentEl.createEl("p", { text: "Neueste zuerst. Es wird noch nichts verändert; vor dem Zurückspielen zeigt eine Vorschau alle Dateien." });
				for (const s of sets) {
					const b = contentEl.createEl("button", { text: s.label });
					b.addEventListener("click", () => {
						decided = true;
						resolve(s.name);
						this.close();
					});
					contentEl.createEl("br");
				}
			}
			onClose(): void {
				this.contentEl.empty();
				if (!decided) {
					resolve(null);
				}
			}
		})(app);
		modal.open();
	});
}
