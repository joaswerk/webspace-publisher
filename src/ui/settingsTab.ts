import { App, PluginSettingTab, Setting } from "obsidian";
import { canUseNodeFs } from "../util/platform";
import type WebspacePublisherPlugin from "../main";
import { defaultSettings } from "../settings";
import { pickFilePath, pickFolderPath } from "./nativePicker";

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
			.setName("Indexseiten automatisch anlegen")
			.setDesc("Wenn ein Ordner mit Notizen unter _WebPublish/sites/ keine index.md hat, legt das Plugin eine an (nur neue Dateien, nie überschreiben). Geschieht beim Hineinziehen eines Ordners und vor jedem Export; neue Dateien stehen im Bericht.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.autoCreateIndexPages).onChange(async (v) => {
					this.plugin.settings.autoCreateIndexPages = v;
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
				.setDesc("Absoluter lokaler Ordner außerhalb des Vaults. Mit „Auswählen…“ öffnet sich der Finder.")
				.addText((text) =>
					text
						.setPlaceholder("/pfad/zu/export-ordner")
						.setValue(this.plugin.settings.customBuildPath)
						.onChange(async (value) => {
							this.plugin.settings.customBuildPath = value;
							await this.plugin.saveSettings();
						}),
				)
				.addButton((btn) =>
					btn.setButtonText("Auswählen…").onClick(async () => {
						const picked = await pickFolderPath();
						if (picked) {
							this.plugin.settings.customBuildPath = picked;
							await this.plugin.saveSettings();
							this.display();
						}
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
			.setDesc("Nur eine Beschriftung, ohne Funktion.")
			.addText((t) =>
				t.setValue(st.profile).onChange(async (v) => {
					st.profile = v.trim();
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Share-Ziel: Remote-Pfad")
			.setDesc("Ordner auf dem Server, in dem die Freigaben liegen (z. B. /www/htdocs/w0123456/share/). Dort entsteht s/<Token>/. Wird beim Upload der Freigaben gebraucht.")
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

		if (canUseNodeFs()) {
			containerEl.createEl("h3", { text: "Upload (SFTP)" });
			containerEl.createEl("p", {
				text: "Der Upload nutzt das SFTP-Programm deines Rechners und meldet sich nur per SSH-Schlüssel an (kein Passwort). Hochgeladen wird erst nach einer Vorschau und deiner Bestätigung; auf dem Server wird nie etwas gelöscht. Der Zielordner jeder Site steht in der _site.md (remote_path).",
			});
			const sf = this.plugin.settings.sftp;
			new Setting(containerEl)
				.setName("Server (Host)")
				.setDesc("z. B. dein All-Inkl-Server wie w0123456.kasserver.com. Eine Site kann in der _site.md mit remote_host einen anderen Server angeben.")
				.addText((t) =>
					t.setPlaceholder("w0123456.kasserver.com").setValue(sf.host).onChange(async (v) => {
						sf.host = v.trim();
						await this.plugin.saveSettings();
					}),
				);
			new Setting(containerEl)
				.setName("Benutzername")
				.setDesc("SSH-/SFTP-Benutzer (bei All-Inkl z. B. ssh-…).")
				.addText((t) =>
					t.setValue(sf.user).onChange(async (v) => {
						sf.user = v.trim();
						await this.plugin.saveSettings();
					}),
				);
			new Setting(containerEl)
				.setName("Port")
				.setDesc("Standard: 22.")
				.addText((t) =>
					t.setValue(String(sf.port)).onChange(async (v) => {
						const n = Number(v.trim());
						sf.port = Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 22;
						await this.plugin.saveSettings();
					}),
				);
			new Setting(containerEl)
				.setName("SSH-Schlüsseldatei")
				.setDesc("Pfad zur privaten Schlüsseldatei (z. B. ~/.ssh/id_ed25519, aber als vollständiger Pfad). Ist der Schlüssel mit einer Passphrase geschützt, muss er im macOS-Schlüsselbund oder in ssh-agent geladen sein.")
				.addText((t) =>
					t.setPlaceholder("/Users/name/.ssh/id_ed25519").setValue(sf.keyPath).onChange(async (v) => {
						sf.keyPath = v.trim();
						await this.plugin.saveSettings();
					}),
				)
				.addButton((btn) =>
					btn.setButtonText("Auswählen…").onClick(async () => {
						const picked = await pickFilePath();
						if (picked) {
							sf.keyPath = picked;
							await this.plugin.saveSettings();
							this.display();
						}
					}),
				);
			new Setting(containerEl)
				.setName("Erlaubte Zielwurzeln auf dem Server")
				.setDesc("Eine pro Zeile, z. B. /www/htdocs/w0123456/. Das Plugin schreibt nur in Ordner unterhalb dieser Wurzeln, und nur wenn dort eine Markerdatei liegt. Marker anlegen: Befehl „Server-Zielwurzel einrichten (Marker anlegen)“. Der remote_path jeder Site und der Share-Pfad müssen darunter liegen.")
				.addTextArea((t) =>
					t.setPlaceholder("/www/htdocs/w0123456/").setValue(sf.allowedRoots.join("\n")).onChange(async (v) => {
						sf.allowedRoots = v.split("\n").map((l) => l.trim()).filter(Boolean);
						await this.plugin.saveSettings();
					}),
				);
			new Setting(containerEl)
				.setName("Sicherungen je Ziel behalten")
				.setDesc("Vor dem Überschreiben werden die ersetzten Serverdateien lokal gesichert (~/.webspace-publisher/backups/). So viele Stände je Ziel bleiben erhalten (Standard 10). Zurückspielen: Befehl „Letzten Stand … wiederherstellen“.")
				.addText((t) =>
					t.setValue(String(sf.backupKeep)).onChange(async (v) => {
						const n = Number(v.trim());
						sf.backupKeep = Number.isInteger(n) && n >= 1 && n <= 100 ? n : 10;
						await this.plugin.saveSettings();
					}),
				);
			const pinnedIds = Object.keys(sf.pinnedHosts);
			const pinnedSetting = new Setting(containerEl)
				.setName("Bestätigte Server-Schlüssel")
				.setDesc(
					pinnedIds.length === 0
						? "Noch keiner. Beim ersten Upload zeigt das Plugin den Fingerprint des Servers und fragt nach deiner Bestätigung."
						: pinnedIds.map((id) => `${id}: ${sf.pinnedHosts[id].entries.map((e) => e.fingerprint).join(", ")}`).join("\n") +
							"\nÄndert sich der Server-Schlüssel, bricht der Upload ab. Nur wenn du den Wechsel sicher kennst (z. B. neuer Server), darfst du den Eintrag hier entfernen; beim nächsten Upload wirst du erneut gefragt.",
				);
			for (const id of pinnedIds) {
				pinnedSetting.addButton((btn) =>
					btn.setButtonText(`${id} entfernen`).setWarning().onClick(async () => {
						delete sf.pinnedHosts[id];
						await this.plugin.saveSettings();
						this.display();
					}),
				);
			}
		}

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
