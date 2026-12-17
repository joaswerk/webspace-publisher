import { App, PluginSettingTab, Setting } from "obsidian";
import { canUseNodeFs } from "../util/platform";
import type WebspacePublisherPlugin from "../main";
import { defaultSettings } from "../settings";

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

		if (canUseNodeFs()) {
			new Setting(containerEl)
				.setName("Exportpfad-Modus")
				.setDesc(
					"Standard: Downloads-Ordner (~/Downloads/WebPublish, wird bei Bedarf angelegt). Alternativ der Vault-Ordner _WebPublish/_build/ oder ein eigener Ordner. Ein eigener Ordner muss bereits existieren; ist er nicht erreichbar oder beschreibbar, bricht der Export mit Fehler ab (kein Fallback).",
				)
				.addDropdown((drop) =>
					drop
						.addOption("downloads", "Downloads-Ordner (~/Downloads/WebPublish)")
						.addOption("vault-default", "Vault-Ordner (_WebPublish/_build/)")
						.addOption("custom", "Benutzerdefinierter lokaler Ordner")
						.setValue(this.plugin.settings.buildPathMode)
						.onChange(async (value) => {
							this.plugin.settings.buildPathMode =
								value === "custom" ? "custom" : value === "vault-default" ? "vault-default" : "downloads";
							await this.plugin.saveSettings();
							this.display();
						}),
				);
		} else {
			containerEl.createEl("p", {
				text: "Mobil wird immer in den Vault-Ordner exportiert. Ein freier Exportordner und später der Upload sind nur am Desktop verfügbar.",
			});
		}

		new Setting(containerEl)
			.setName("Bericht als Datei speichern")
			.setDesc("Jeder Export legt einen Bericht als Markdown-Datei in _WebPublish/_reports/ ab, den du jederzeit in Obsidian öffnen kannst.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.writeReports).onChange(async (v) => {
					this.plugin.settings.writeReports = v;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Vault-Exportpfad")
			.setDesc("Gilt nur im Modus \"Vault-Ordner\" und mobil (Standard: _WebPublish/_build/).")
			.addText((text) =>
				text
					.setValue(this.plugin.settings.vaultBuildPath)
					.onChange(async (value) => {
						this.plugin.settings.vaultBuildPath = value;
						await this.plugin.saveSettings();
					}),
			);

		if (canUseNodeFs() && this.plugin.settings.buildPathMode === "custom") {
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

		containerEl.createEl("h3", { text: "Freigaben (Share)" });
		const st = this.plugin.settings.shareTarget;
		new Setting(containerEl)
			.setName("Share-Ziel: öffentliche Basis-URL")
			.setDesc("Zentrales Ziel aller Freigaben, z. B. https://share.example.com/. Links haben die Form <Basis>/s/<Token>/index.html.")
			.addText((t) =>
				t.setValue(st.publicBaseUrl).onChange(async (v) => {
					st.publicBaseUrl = v.trim();
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Share-Ziel: Profilname")
			.setDesc("Nur Beschriftung; wird ab Phase 3 (Upload) für das Verbindungsprofil genutzt.")
			.addText((t) =>
				t.setValue(st.profile).onChange(async (v) => {
					st.profile = v.trim();
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Share-Ziel: Remote-Pfad")
			.setDesc("Dokumentenwurzel auf dem Server (ab Phase 3).")
			.addText((t) =>
				t.setValue(st.remotePath).onChange(async (v) => {
					st.remotePath = v.trim();
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Namensschema neuer Freigaben")
			.setDesc(
				"Token: zufälliger, nicht erratbarer Ordnername (Standard, der Link ist das Geheimnis). Dateiname: lesbarer Link aus dem Notiznamen, aber ERRATBAR - nicht für vertrauliche Inhalte. Eine Änderung gilt beim nächsten Export einer Notiz und erzeugt dafür einen neuen Link; der alte Ordner bleibt bestehen.",
			)
			.addDropdown((drop) =>
				drop
					.addOption("token", "Token (privat)")
					.addOption("filename", "Dateiname (erratbar)")
					.setValue(this.plugin.settings.shareNaming)
					.onChange(async (v) => {
						this.plugin.settings.shareNaming = v === "filename" ? "filename" : "token";
						await this.plugin.saveSettings();
					}),
			);
		new Setting(containerEl)
			.setName("Ablaufprüfung beim Start")
			.setDesc("Weist auf Freigaben mit abgelaufenem expires_at hin. Es wird nie automatisch gelöscht.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.shareExpiryCheckOnStart).onChange(async (v) => {
					this.plugin.settings.shareExpiryCheckOnStart = v;
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Impressum-/Datenschutz-Footer bei Freigaben")
			.setDesc("Standardmäßig an. Das Abschalten wird im Bericht jeder Freigabe angezeigt.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.legalFooterEnabled).onChange(async (v) => {
					this.plugin.settings.legalFooterEnabled = v;
					await this.plugin.saveSettings();
				}),
			);

		containerEl.createEl("h3", { text: "Snippets und Bilder" });
		new Setting(containerEl)
			.setName("Snippet-Asset-Basis-URL")
			.setDesc("Absolute URL, unter der die Bilder eines Snippets liegen. Leer = public_base_url der Site der Notiz + assets/.")
			.addText((t) =>
				t.setValue(this.plugin.settings.snippetAssetBaseUrl).onChange(async (v) => {
					this.plugin.settings.snippetAssetBaseUrl = v.trim();
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Kompaktes Stylesheet im Snippet")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.snippetIncludeStyle).onChange(async (v) => {
					this.plugin.settings.snippetIncludeStyle = v;
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Bilder mit nicht entfernbaren Metadaten trotzdem exportieren")
			.setDesc("Aus: solche Bilder (z. B. TIFF) werden nicht exportiert und gemeldet. An: Export samt EXIF/GPS.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.allowUnstrippableImages).onChange(async (v) => {
					this.plugin.settings.allowUnstrippableImages = v;
					await this.plugin.saveSettings();
				}),
			);

		const reset = new Setting(containerEl).setName("Standards zurücksetzen");
		reset.addButton((btn) =>
			btn.setButtonText("Zurücksetzen").onClick(async () => {
				this.plugin.settings = defaultSettings();
				await this.plugin.saveSettings();
				this.display();
			}),
		);
	}
}
