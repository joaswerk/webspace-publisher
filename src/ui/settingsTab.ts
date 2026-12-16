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

		containerEl.createEl("h3", { text: "Share-Ziel (Einzelnotiz-Freigaben)" });

		new Setting(containerEl)
			.setName("Öffentliche Share-Basis-URL")
			.setDesc(
				"Zentrales Link-Ziel für alle Einzelnotiz-Shares (Option A), z. B. https://share.example.com/. Wird nicht pro Notiz gesetzt.",
			)
			.addText((text) =>
				text
					.setPlaceholder("https://share.example.com/")
					.setValue(this.plugin.settings.shareTarget.publicBaseUrl)
					.onChange(async (value) => {
						this.plugin.settings.shareTarget.publicBaseUrl = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Remote-Pfad des Share-Ziels")
			.setDesc(
				"Zielpfad auf dem Webspace für Shares (z. B. /www/htdocs/account/share/). Wird für den Upload in Phase 3 verwendet.",
			)
			.addText((text) =>
				text
					.setValue(this.plugin.settings.shareTarget.remotePath)
					.onChange(async (value) => {
						this.plugin.settings.shareTarget.remotePath = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Legal-Footer in Shares")
			.setDesc(
				"Impressum/Datenschutz in Shares anzeigen (Standard: EIN). Deaktivieren nur über diesen expliziten Schalter; Deaktivierung wird im Export kenntlich gemacht.",
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.shareFooterEnabled)
					.onChange(async (value) => {
						this.plugin.settings.shareFooterEnabled = value;
						await this.plugin.saveSettings();
					}),
			);

		containerEl.createEl("h3", { text: "HTML-Snippet" });

		new Setting(containerEl)
			.setName("Snippet-Asset-Basis-URL")
			.setDesc(
				"Öffentliche Basis-URL für Asset-Verweise im Snippet (z. B. die veröffentlichte Site-URL). Fehlt sie und das Snippet enthält Assets, wird vor dem Kopieren gewarnt.",
			)
			.addText((text) =>
				text
					.setPlaceholder("https://wissen.example.com/")
					.setValue(this.plugin.settings.snippetAssetBaseUrl)
					.onChange(async (value) => {
						this.plugin.settings.snippetAssetBaseUrl = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Kompaktes Stylesheet ins Snippet einbetten")
			.setDesc("Fügt einen <style>-Block mit präfixierten .aip-snippet-Regeln ein.")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.snippetIncludeStyles)
					.onChange(async (value) => {
						this.plugin.settings.snippetIncludeStyles = value;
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
