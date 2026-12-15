import { App, PluginSettingTab, Setting } from "obsidian";
import type WebspacePublisherPlugin from "../main";
import { DEFAULT_SETTINGS } from "../settings";

export class WebspacePublisherSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: WebspacePublisherPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl("h2", { text: "Webspace Publisher – Einstellungen" });

		new Setting(containerEl)
			.setName("Exportpfad-Modus")
			.setDesc(
				"Standard ist der Vault-Ordner _WebPublish/_build/. Alternativ ein absoluter lokaler Ordner; ist dieser nicht erreichbar oder beschreibbar, bricht der Export mit Fehler ab (kein Fallback in den Vault).",
			)
			.addDropdown((drop) =>
				drop
					.addOption("vault-default", "Vault-Standard (_WebPublish/_build/)")
					.addOption("custom", "Benutzerdefinierter lokaler Ordner")
					.setValue(this.plugin.settings.buildPathMode)
					.onChange(async (value) => {
						this.plugin.settings.buildPathMode =
							value === "custom" ? "custom" : "vault-default";
						await this.plugin.saveSettings();
						this.display();
					}),
			);

		new Setting(containerEl)
			.setName("Vault-Exportpfad")
			.setDesc("Exportpfad innerhalb des Vaults (Standard: _WebPublish/_build/).")
			.addText((text) =>
				text
					.setValue(this.plugin.settings.vaultBuildPath)
					.onChange(async (value) => {
						this.plugin.settings.vaultBuildPath = value;
						await this.plugin.saveSettings();
					}),
			);

		if (this.plugin.settings.buildPathMode === "custom") {
			new Setting(containerEl)
				.setName("Benutzerdefinierter Exportordner")
				.setDesc("Absoluter lokaler Ordner außerhalb des Vaults.")
				.addText((text) =>
					text
						.setPlaceholder("/pfad/zu/export-ordner")
						.setValue(this.plugin.settings.customBuildPath)
						.onChange(async (value) => {
							this.plugin.settings.customBuildPath = value;
							await this.plugin.saveSettings();
						}),
				);
		}

		new Setting(containerEl)
			.setName("Standard-Impressum-URL")
			.setDesc(
				"Plugin-Standard für Impressum; ein Projektwert in _site.md hat Vorrang.",
			)
			.addText((text) =>
				text
					.setValue(this.plugin.settings.defaultLegalUrls.impressum)
					.onChange(async (value) => {
						this.plugin.settings.defaultLegalUrls.impressum = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Standard-Datenschutz-URL")
			.setDesc(
				"Plugin-Standard für Datenschutz; ein Projektwert in _site.md hat Vorrang.",
			)
			.addText((text) =>
				text
					.setValue(this.plugin.settings.defaultLegalUrls.datenschutz)
					.onChange(async (value) => {
						this.plugin.settings.defaultLegalUrls.datenschutz = value;
						await this.plugin.saveSettings();
					}),
			);

		const reset = new Setting(containerEl).setName("Standards zurücksetzen");
		reset.addButton((btn) =>
			btn.setButtonText("Zurücksetzen").onClick(async () => {
				this.plugin.settings = { ...DEFAULT_SETTINGS };
				await this.plugin.saveSettings();
				this.display();
			}),
		);
	}
}
