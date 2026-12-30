import {
	Plugin,
	Platform,
	Menu,
	TFile,
	TFolder,
	requestUrl,
	Notice,
	parseYaml,
	DataAdapter,
} from "obsidian";
import type * as FsModule from "fs";
import type * as OsModule from "os";
import type * as PathModule from "path";

/**
 * Node modules only exist in Obsidian on the desktop. They are loaded lazily and
 * only for the optional custom export folder, so the plugin still loads on mobile.
 */
function nodeFs(): typeof FsModule {
	// eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose, see above
	return require("fs") as typeof FsModule;
}
function nodeOs(): typeof OsModule {
	// eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose, see above
	return require("os") as typeof OsModule;
}
function nodeChildProcess(): typeof ChildProcessModule {
	// eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose, desktop only
	return require("child_process") as typeof ChildProcessModule;
}
function nodePath(): typeof PathModule {
	// eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose, see above
	return require("path") as typeof PathModule;
}
import { canUseNodeFs } from "./util/platform";
import { WebspacePublisherSettings, defaultSettings, mergeSettings } from "./settings";
import { WebspacePublisherSettingTab } from "./ui/settingsTab";
import { anleitungText, applyPropertyBlock } from "./docs/propertyDocs";
import { findMissingIndexPages, indexPageTemplate, scanSites, SiteInfo } from "./discovery/siteScanner";
import {
	buildSite,
	BuildReport,
	PageRenderer,
	SourceIO,
	TargetIO,
} from "./export/siteBuilder";
import { addSnippetFiles, ExportRecord, readRecord, withdrawnNotes } from "./export/exportRecord";
import { parseDraft } from "./config/frontmatter";
import { ObsidianPageRenderer } from "./render/obsidianRenderer";
import { PreviewModal } from "./ui/previewModal";
import { PublishError, ValidationError } from "./errors";
import { DEFAULT_STYLE_CSS, DEFAULT_TEMPLATE_HTML } from "./defaultTemplate";
import { parseArticleFrontmatter, parseSiteConfig } from "./config/siteConfig";
import { buildShare } from "./share/shareBuilder";
import { ShareManager } from "./share/shareManager";
import { AdapterShareStore } from "./share/shareStore";
import { buildSnippet } from "./export/snippetBuilder";
import { ShareResultModal, SharesOverviewModal } from "./ui/shareModal";
import { slugify } from "./slug";
import { ExternalFetcher } from "./assets/externalAssets";
import {
	formatShareReport,
	formatSiteReport,
	formatUploadReport,
	REPORT_DIR,
	reportFileName,
} from "./report/reportWriter";
import { UploadModal } from "./ui/uploadModal";
import { sha256Hex } from "./util/sha256";
import { randomHex } from "./util/random";
import {
	applyUploaded,
	collectExportFiles,
	collectLocalFiles,
	LocalDirIO,
	manifestFileName,
	parseManifest,
	planUpload,
	remoteManifestJson,
	revealsTarget,
} from "./upload/uploadPlan";
import { runSftp, SftpConfig, SpawnedProcess, validateSftpConfig } from "./upload/sftp";
import {
	backupRemote,
	createMarker,
	LocalFiles,
	preflight,
	SftpRunner,
	uploadAtomic,
	writeRemoteManifest,
} from "./upload/uploadService";
import { containingRoot, MARKER_NAME, normalizeRemoteDir, remoteDirProblem, REMOTE_MANIFEST_NAME } from "./upload/pathGuard";
import { hostKeyId, knownHostsContent, parseKeyscan, PinnedHost } from "./upload/hostKeys";
import {
	backupSetName,
	formatLogLine,
	newExportId,
	PublishLogEntry,
	setsToPrune,
	sortBackupSets,
	targetFolderName,
} from "./upload/backups";
import { chooseBackupSet, confirmDialog, confirmHostKey } from "./ui/confirmModals";
import type * as ChildProcessModule from "child_process";

const WEB_PUBLISH_ROOT = "_WebPublish";

interface UploadJob {
	title: string;
	localDirName: string;
	absoluteRoot: string | null;
	/** Export root, to read the record of what belongs to the export. */
	exportTarget: TargetIO;
	isShare: boolean;
	host: string;
	remoteBase: string;
}

interface PreparedTarget {
	cfg: SftpConfig;
	remoteBase: string;
	root: string;
	targetKey: string;
}

interface MenuEntry {
	title: string;
	icon: string;
	run: () => void;
}

interface ExportScope {
	label: string;
	site?: SiteInfo;
	seriesPath?: string;
}export default class WebspacePublisherPlugin extends Plugin {
	settings: WebspacePublisherSettings = defaultSettings();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new WebspacePublisherSettingTab(this.app, this));

		this.addCommand({
			id: "init-example-structure",
			name: "Struktur/Beispielprojekt initialisieren",
			callback: () => void this.initExampleStructure(),
		});
		this.addCommand({
			id: "update-docs",
			name: "Anleitung und Property-Beschreibungen aktualisieren",
			callback: () => void this.updateDocs(),
		});
		this.addCommand({
			id: "create-missing-index-pages",
			name: "Fehlende Indexseiten anlegen",
			callback: () => void this.createMissingIndexPages(true),
		});
		this.addCommand({
			id: "export-current-series",
			name: "Aktuelle Serie lokal exportieren",
			checkCallback: (checking) => {
				const available = this.currentSeriesScope(true) !== null;
				if (available && !checking) {
					void this.exportCurrentSeries();
				}
				return available;
			},
		});
		this.addCommand({
			id: "export-current-site",
			name: "Aktuelle Site lokal exportieren",
			checkCallback: (checking) => {
				const available = this.currentSiteScope(true) !== null;
				if (available && !checking) {
					void this.exportCurrentSite();
				}
				return available;
			},
		});
		this.addCommand({
			id: "upload-current-site",
			name: "Aktuelle Site hochladen (SFTP)",
			checkCallback: (checking) => {
				const available = canUseNodeFs() && this.currentSiteScope(true) !== null;
				if (available && !checking) {
					void this.uploadSite();
				}
				return available;
			},
		});
		this.addCommand({
			id: "setup-remote-roots",
			name: "Server-Zielwurzel einrichten (Marker anlegen)",
			checkCallback: (checking) => {
				if (canUseNodeFs() && !checking) {
					void this.setupRoots();
				}
				return canUseNodeFs();
			},
		});
		this.addCommand({
			id: "restore-site-upload",
			name: "Letzten Stand der aktuellen Site wiederherstellen (SFTP)",
			checkCallback: (checking) => {
				const ok = canUseNodeFs() && this.currentSiteScope(true) !== null;
				if (ok && !checking) {
					void this.uploadSite(undefined, true);
				}
				return ok;
			},
		});
		this.addCommand({
			id: "restore-share-upload",
			name: "Letzten Stand des Shares der aktuellen Notiz wiederherstellen (SFTP)",
			checkCallback: (checking) => {
				const active = this.app.workspace.getActiveFile();
				const ok = canUseNodeFs() && !!active && active.extension === "md";
				if (ok && !checking) {
					void this.uploadShare(undefined, true);
				}
				return ok;
			},
		});
		this.addCommand({
			id: "upload-share",
			name: "Share der aktuellen Notiz hochladen (SFTP)",
			checkCallback: (checking) => {
				const active = this.app.workspace.getActiveFile();
				const ok = canUseNodeFs() && !!active && active.extension === "md";
				if (ok && !checking) {
					void this.uploadShare();
				}
				return ok;
			},
		});
		this.addCommand({
			id: "export-all-sites",
			name: "Alle Sites lokal exportieren",
			callback: () => void this.exportAllSites(),
		});
		this.addCommand({
			id: "share-current-note",
			name: "Aktuelle Notiz als Share exportieren (lokal)",
			checkCallback: (checking) => this.hasActiveMarkdown(checking),
		});
		this.addCommand({
			id: "show-shares",
			name: "Freigaben anzeigen",
			callback: () => void this.showShares(),
		});
		this.addCommand({
			id: "copy-snippet",
			name: "HTML-Snippet der aktuellen Notiz kopieren",
			checkCallback: (checking) => this.hasActiveMarkdown(checking, true),
		});

		// Easier access than the command palette: ribbon icon, right-click menus, status bar.
		this.addRibbonIcon("upload-cloud", "Webspace Publisher", (evt) => this.showPublisherMenu(evt));
		if (Platform.isDesktopApp && !Platform.isMobile) {
			const status = this.addStatusBarItem();
			status.setText("Publisher");
			status.addClass("mod-clickable");
			status.setAttr("aria-label", "Webspace Publisher: Export, Share, Snippet");
			status.addEventListener("click", (evt) => this.showPublisherMenu(evt));
		}
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (file instanceof TFile && file.extension === "md") {
					this.addFileMenuItems(menu, file.path);
				} else if (file instanceof TFolder) {
					this.addFolderMenuItems(menu, file.path);
				}
			}),
		);
		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, _editor, view) => {
				if (view.file) {
					this.addFileMenuItems(menu, view.file.path);
				}
			}),
		);

		this.app.workspace.onLayoutReady(() => {
			this.registerEvent(
				this.app.vault.on("create", (file) => {
					if (this.settings.autoCreateIndexPages && !this.creatingIndexPages && file.path.startsWith(`${WEB_PUBLISH_ROOT}/sites/`)) {
						this.scheduleIndexPages();
					}
				}),
			);
		});

		if (this.settings.shareExpiryCheckOnStart) {
			this.app.workspace.onLayoutReady(() => void this.checkExpiredShares());
		}
	}

	onunload(): void {
		if (this.indexTimer !== null) {
			window.clearTimeout(this.indexTimer);
		}
	}

	private creatingIndexPages = false;
	private indexTimer: number | null = null;

	/** Folders dragged in arrive file by file; wait until things settle, then create missing index pages. */
	private scheduleIndexPages(): void {
		if (this.indexTimer !== null) {
			window.clearTimeout(this.indexTimer);
		}
		this.indexTimer = window.setTimeout(() => {
			this.indexTimer = null;
			void this.createMissingIndexPages(false);
		}, 2500);
	}

	/**
	 * Creates `index.md` (title from the folder name, overview: true, SERIES_LIST) in every
	 * site folder with notes that has none. Only ever creates NEW files. With `confirm` the user
	 * sees the list first (command); without it the result is shown as a notice.
	 */
	async createMissingIndexPages(confirm: boolean, onlyFolder?: string): Promise<string[]> {
		const files = this.app.vault.getMarkdownFiles().map((f) => normalizeVaultPath(f.path));
		let missing = findMissingIndexPages({ listMarkdownFiles: () => files });
		if (onlyFolder) {
			missing = missing.filter((m) => m.folderPath === onlyFolder);
		}
		if (missing.length === 0) {
			if (confirm) {
				new Notice("Alle Ordner mit Notizen haben schon eine index.md.");
			}
			return [];
		}
		if (confirm) {
			const ok = await confirmDialog(
				this.app,
				"Fehlende Indexseiten anlegen",
				["Für diese Ordner wird eine neue index.md angelegt (Übersichtsseite). Bestehende Dateien werden nicht verändert."],
				"Anlegen",
				missing.map((m) => m.indexPath),
			);
			if (!ok) {
				return [];
			}
		}
		const created: string[] = [];
		this.creatingIndexPages = true;
		try {
			for (const m of missing) {
				if (await this.app.vault.adapter.exists(m.indexPath)) {
					continue;
				}
				await this.app.vault.create(m.indexPath, indexPageTemplate(m.name));
				created.push(m.indexPath);
			}
		} catch (e) {
			this.reportError("Indexseiten anlegen", e);
		} finally {
			window.setTimeout(() => {
				this.creatingIndexPages = false;
			}, 500);
		}
		if (created.length > 0) {
			new Notice(`Indexseiten angelegt: ${created.length}\n${created.join("\n")}`, 8000);
		}
		return created;
	}

	private warnedMobileExportRoot = false;

	/** One entry of a Publisher menu. */
	private entriesForNote(path: string): MenuEntry[] {
		const entries: MenuEntry[] = [];
		const { draft } = parseDraft(this.app.metadataCache.getCache(path)?.frontmatter?.draft);
		if (this.currentSeriesScope(true, path) !== null) {
			entries.push({ title: "Serie exportieren", icon: "upload-cloud", run: () => void this.exportCurrentSeries(path) });
			entries.push({ title: "Site exportieren", icon: "upload-cloud", run: () => void this.exportCurrentSite(path) });
			if (canUseNodeFs()) {
				entries.push({ title: "Site hochladen (SFTP)", icon: "upload", run: () => void this.uploadSite(path) });
			}
		} else if (this.currentSiteScope(true, path) !== null) {
			entries.push({ title: "Site exportieren", icon: "upload-cloud", run: () => void this.exportCurrentSite(path) });
			if (canUseNodeFs()) {
				entries.push({ title: "Site hochladen (SFTP)", icon: "upload", run: () => void this.uploadSite(path) });
			}
		}
		if (!draft) {
			entries.push({ title: "Als Share exportieren", icon: "share-2", run: () => void this.shareCurrentNote(path) });
			if (canUseNodeFs()) {
				entries.push({ title: "Share hochladen (SFTP)", icon: "upload", run: () => void this.uploadShare(path) });
			}
			entries.push({ title: "HTML-Snippet kopieren", icon: "code", run: () => void this.copySnippet(path) });
		}
		return entries;
	}

	private entriesForFolder(path: string): MenuEntry[] {
		const entries: MenuEntry[] = [];
		const folderKey = `${path}/.`;
		const sites = this.scanQuiet();
		if (path === `${WEB_PUBLISH_ROOT}/sites`) {
			entries.push({ title: "Alle Sites exportieren", icon: "layers", run: () => void this.exportAllSites() });
			return entries;
		}
		for (const site of sites) {
			if (site.sitePath === path) {
				entries.push({ title: "Site exportieren", icon: "upload-cloud", run: () => void this.exportCurrentSite(folderKey) });
				if (canUseNodeFs()) {
					entries.push({ title: "Site hochladen (SFTP)", icon: "upload", run: () => void this.uploadSite(folderKey) });
				}
				return entries;
			}
			for (const series of site.series) {
				if (series.seriesPath === path) {
					if (!series.hasIndexFile) {
						entries.push({ title: "Indexseite anlegen", icon: "file-plus", run: () => void this.createMissingIndexPages(false, path) });
					}
					entries.push({ title: "Serie exportieren", icon: "upload-cloud", run: () => void this.exportCurrentSeries(folderKey) });
					entries.push({ title: "Site exportieren", icon: "upload-cloud", run: () => void this.exportCurrentSite(folderKey) });
					if (canUseNodeFs()) {
						entries.push({ title: "Site hochladen (SFTP)", icon: "upload", run: () => void this.uploadSite(folderKey) });
					}
					return entries;
				}
			}
		}
		return entries;
	}

	/**
	 * Adds entries to a context menu: one expandable "Webspace Publisher" entry where
	 * the platform supports submenus (desktop), otherwise flat entries with a prefix.
	 */
	private addEntries(menu: Menu, entries: MenuEntry[]): void {
		if (entries.length === 0) {
			return;
		}
		menu.addSeparator();
		const canNest = !Platform.isMobile;
		if (canNest) {
			let nested = false;
			menu.addItem((item) => {
				item.setTitle("Webspace Publisher").setIcon("upload-cloud");
				const withSub = item as unknown as { setSubmenu?: () => Menu };
				if (typeof withSub.setSubmenu === "function") {
					const sub = withSub.setSubmenu();
					for (const e of entries) {
						sub.addItem((i) => i.setTitle(e.title).setIcon(e.icon).onClick(e.run));
					}
					nested = true;
				}
			});
			if (nested) {
				return;
			}
			// Submenus unavailable in this Obsidian version: the placeholder item above stays
			// harmless, flat entries follow.
		}
		for (const e of entries) {
			menu.addItem((i) => i.setTitle(`Publisher: ${e.title}`).setIcon(e.icon).onClick(e.run));
		}
	}

	private addFileMenuItems(menu: Menu, path: string): void {
		this.addEntries(menu, this.entriesForNote(path));
	}

	private addFolderMenuItems(menu: Menu, path: string): void {
		this.addEntries(menu, this.entriesForFolder(path));
	}

	/** Menu of the ribbon icon and the status bar button. */
	private showPublisherMenu(evt: MouseEvent): void {
		const menu = new Menu();
		const active = this.app.workspace.getActiveFile();
		const activePath = active && active.extension === "md" ? active.path : null;
		if (activePath) {
			for (const e of this.entriesForNote(activePath)) {
				menu.addItem((i) => i.setTitle(e.title).setIcon(e.icon).onClick(e.run));
			}
			menu.addSeparator();
		}
		menu.addItem((i) => i.setTitle("Alle Sites exportieren").setIcon("layers").onClick(() => void this.exportAllSites()));
		menu.addItem((i) => i.setTitle("Freigaben anzeigen").setIcon("list").onClick(() => void this.showShares()));
		menu.addSeparator();
		menu.addItem((i) =>
			i.setTitle("Struktur/Beispielprojekt initialisieren").setIcon("folder-plus").onClick(() => void this.initExampleStructure()),
		);
		menu.showAtMouseEvent(evt);
	}

	private hasActiveMarkdown(checking: boolean, snippet = false): boolean {
		const active = this.app.workspace.getActiveFile();
		const ok = !!active && active.extension === "md";
		if (ok && !checking) {
			void (snippet ? this.copySnippet() : this.shareCurrentNote());
		}
		return ok;
	}

	private shareManager(): ShareManager {
		const dir = `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/shares`;
		return new ShareManager(new AdapterShareStore(this.app.vault.adapter, dir));
	}

	private async checkExpiredShares(): Promise<void> {
		try {
			const expired = await this.shareManager().expired();
			if (expired.length > 0) {
				new Notice(
					`${expired.length} Freigabe(n) sind abgelaufen (expires_at). Details: Befehl "Freigaben anzeigen". Es wird nichts automatisch gelöscht.`,
					10000,
				);
			}
		} catch (e) {
			console.error("[webspace-publisher] Ablaufprüfung:", e);
		}
	}

	private async showShares(): Promise<void> {
		try {
			const { records, corrupt } = await this.shareManager().listAll();
			new SharesOverviewModal(this.app, records, corrupt, new Date()).open();
		} catch (e) {
			this.reportError("Freigaben anzeigen", e);
		}
	}

	private yamlParser(): (raw: string) => Record<string, unknown> {
		return parseYaml as unknown as (raw: string) => Record<string, unknown>;
	}

	/** Site that contains the note (if any) - its _site.md has priority over plugin defaults. */
	private async siteConfigFor(notePath: string) {
		const site = this.scanQuiet().find((s) => notePath.startsWith(`${s.sitePath}/`));
		if (!site) {
			return null;
		}
		const raw = await new VaultIO(this.app.vault.adapter).readText(site.siteConfigPath);
		return {
			site,
			config: parseSiteConfig(
				raw ?? "",
				site.sitePath,
				this.yamlParser(),
				this.settings.defaultLegalUrls,
			),
		};
	}

	private async shareCurrentNote(path?: string): Promise<void> {
		const label = "Share-Export";
		try {
			const notePath = this.activeOr(path);
			if (notePath === null) {
				return;
			}
			const source = new VaultIO(this.app.vault.adapter);
			const noteRaw = (await source.readText(notePath)) ?? "";
			const fm = parseArticleFrontmatter(noteRaw, this.yamlParser());
			const { label: rootLabel, target } = this.resolveBuildRoot();
			const manager = this.shareManager();
			const { record, isNew, previous } = await manager.prepare(notePath, {
				publicBaseUrl: this.settings.shareTarget.publicBaseUrl,
				profile: this.settings.shareTarget.profile,
				expiresAt: fm.expiresAt,
				naming: this.settings.shareNaming,
			});
			const ctx = await this.siteConfigFor(notePath);
			const legal = ctx
				? { impressum: ctx.config.impressumUrl, datenschutz: ctx.config.datenschutzUrl }
				: this.settings.defaultLegalUrls;
			const { allFiles } = this.listFiles();
			const report = await buildShare(
				{
					notePath,
					noteRaw,
					record,
					allFiles,
					language: ctx?.config.language ?? "de",
					legalFooterEnabled: this.settings.legalFooterEnabled,
					impressumUrl: legal.impressum,
					datenschutzUrl: legal.datenschutz,
				},
				source,
				target,
				new ObsidianPageRenderer(this.app),
				{
					parseYaml: this.yamlParser(),
					allowUnstrippableImages: this.settings.allowUnstrippableImages,
				},
			);
			// Persist the token only after the export succeeded.
			await manager.save(record);
			const shareReportPath = await this.saveReport(
				(d) =>
					formatShareReport(report, rootLabel, `Share ${notePath}`, d, {
						naming: record.naming ?? "token",
						expiresAt: record.expiresAt,
					}),
				`share ${notePath.split("/").pop() ?? ""}`,
			);
			new ShareResultModal(
				this.app,
				report,
				isNew,
				rootLabel,
				record.expiresAt,
				record.naming ?? "token",
				previous?.url,
				shareReportPath,
				this.openReport,
				canUseNodeFs() ? () => void this.uploadShare(notePath) : undefined,
			).open();
		} catch (e) {
			this.reportError(label, e);
		}
	}

	private async copySnippet(path?: string): Promise<void> {
		const label = "Snippet";
		try {
			const notePath = this.activeOr(path);
			if (notePath === null) {
				return;
			}
			const source = new VaultIO(this.app.vault.adapter);
			const noteRaw = (await source.readText(notePath)) ?? "";
			const ctx = await this.siteConfigFor(notePath);
			const fixedBase = this.settings.snippetAssetBaseUrl.trim();
			const assetBaseUrl = fixedBase || (ctx ? `${ctx.config.publicBaseUrl}assets/` : "");
			const wrapper = await source.readText(
				`${WEB_PUBLISH_ROOT}/_templates/snippet/snippet-wrapper.html`,
			);
			const { allFiles } = this.listFiles();
			const result = await buildSnippet(
				{
					notePath,
					noteRaw,
					allFiles,
					assetBaseUrl,
					includeStyle: this.settings.snippetIncludeStyle,
					wrapperTemplate: wrapper,
				},
				source,
				new ObsidianPageRenderer(this.app),
				{
					parseYaml: this.yamlParser(),
					allowUnstrippableImages: this.settings.allowUnstrippableImages,
				},
			);

			// Assets are written next to the local export so they can be uploaded with it.
			const { label: rootLabel, target } = this.resolveBuildRoot();
			const assetDir = fixedBase || !ctx ? "snippets/assets" : `${ctx.site.id}/assets`;
			const written: string[] = [];
			if (result.assets.length > 0) {
				await target.ensureDir(assetDir);
			}
			for (const a of result.assets) {
				await target.writeBinary(`${assetDir}/${a.name}`, a.content);
				written.push(`${assetDir}/${a.name}`);
			}
			if (result.assets.length > 0 && assetDir !== "snippets/assets" && ctx) {
				await addSnippetFiles(
					target,
					ctx.site.id,
					result.assets.map((a) => ({ rel: `assets/${a.name}`, source: a.sourcePath })),
				);
			}
			const slug = slugify(notePath.split("/").pop()?.replace(/\.md$/i, "") ?? "snippet");
			await target.ensureDir("snippets");
			await target.writeText(`snippets/${slug || "snippet"}.html`, result.html);
			written.push(`snippets/${slug || "snippet"}.html`);

			let copied = true;
			try {
				await navigator.clipboard.writeText(result.html);
			} catch (e) {
				copied = false;
				new Notice(
					`Snippet konnte nicht in die Zwischenablage kopiert werden: ${String(e)}\nEs liegt als Datei unter "${rootLabel}/snippets/${slug || "snippet"}.html".`,
					0,
				);
			}
			const warn = result.warnings.length > 0 ? `\n${result.warnings.length} Warnung(en), siehe Konsole.` : "";
			for (const w of result.warnings) {
				console.warn(`[webspace-publisher] ${w.sourcePath}: ${w.message}`);
			}
			if (copied) {
				new Notice(
					`Snippet kopiert (${result.html.length} Zeichen). ${written.length} Datei(en) nach "${rootLabel}" geschrieben.` +
						(result.assets.length > 0 ? ` Die Bilder müssen unter ${assetBaseUrl} erreichbar sein (Upload ab Phase 3).` : "") +
						warn,
					10000,
				);
			}
		} catch (e) {
			this.reportError(label, e);
		}
	}

	async loadSettings(): Promise<void> {
		this.settings = mergeSettings(await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/**
	 * Resolves the export target. `label` is the human-readable root shown in
	 * the report; `target` writes relative to that root. Sources are always
	 * read from the vault (see runExport), never from the export target.
	 */
	private resolveBuildRoot(): { label: string; target: TargetIO; absolute: string | null } {
		const { buildPathMode, vaultBuildPath, customBuildPath } = this.settings;
		if (buildPathMode === "downloads" && canUseNodeFs()) {
			const absolute = nodePath().join(nodeOs().homedir(), "Downloads", "WebPublish");
			const target = new FsTargetIO(absolute);
			target.ensureRoot();
			target.assertWritable();
			return { label: absolute, target, absolute };
		}
		if (buildPathMode === "custom" && !canUseNodeFs()) {
			if (!this.warnedMobileExportRoot) {
				this.warnedMobileExportRoot = true;
				new Notice(
					"Mobil ist kein freier Exportordner möglich - es wird in den Vault-Ordner exportiert.",
					8000,
				);
			}
		} else if (buildPathMode === "custom") {
			const path = nodePath();
			const custom = customBuildPath.trim();
			if (!custom) {
				throw new ValidationError(
					"Benutzerdefinierter Exportordner ist ausgewählt, aber kein Pfad gesetzt. Bitte in den Plugin-Einstellungen einen lokalen Ordner eintragen.",
				);
			}
			const absolute = path.resolve(custom);
			const target = new FsTargetIO(absolute);
			target.assertWritable();
			return { label: absolute, target, absolute };
		}
		const vaultRoot = normalizeVaultPath(vaultBuildPath || "_WebPublish/_build/").replace(
			/\/+$/,
			"",
		);
		const basePath = (this.app.vault.adapter as { getBasePath?: () => string }).getBasePath?.();
		return {
			label: vaultRoot,
			target: new VaultIO(this.app.vault.adapter, vaultRoot),
			absolute: basePath && canUseNodeFs() ? `${basePath.replace(/\\/g, "/")}/${vaultRoot}` : null,
		};
	}

	/** Like scan(), but never throws - for command availability checks. */
	private scanQuiet(): SiteInfo[] {
		try {
			return this.scan().sites;
		} catch {
			return [];
		}
	}

	private scan(): { sites: SiteInfo[] } {
		const files = this.app.vault
			.getMarkdownFiles()
			.map((f) => normalizeVaultPath(f.path));
		return { sites: scanSites({ listMarkdownFiles: () => files }).sites };
	}

	private activeOr(path?: string): string | null {
		if (path) {
			return normalizeVaultPath(path);
		}
		const active = this.app.workspace.getActiveFile();
		return active ? normalizeVaultPath(active.path) : null;
	}

	private currentSeriesScope(checking: boolean, path?: string): ExportScope | null {
		const activePath = this.activeOr(path);
		if (activePath === null) {
			return null;
		}
		const sites = checking ? this.scanQuiet() : this.scan().sites;
		for (const site of sites) {
			// deepest folder that contains the note
			const folder = [...site.series]
				.filter((s) => activePath.startsWith(`${s.seriesPath}/`))
				.sort((a, b) => b.seriesPath.length - a.seriesPath.length)[0];
			if (folder) {
				return checking ? {} as ExportScope : { label: folder.name, site, seriesPath: folder.seriesPath };
			}
		}
		return null;
	}

	private currentSiteScope(checking: boolean, path?: string): ExportScope | null {
		const activePath = this.activeOr(path);
		if (activePath === null) {
			return null;
		}
		const sites = checking ? this.scanQuiet() : this.scan().sites;
		for (const site of sites) {
			if (activePath.startsWith(`${site.sitePath}/`)) {
				return checking ? ({} as ExportScope) : { label: site.id, site };
			}
		}
		return null;
	}

	private async runExport(
		label: string,
		targets: SiteInfo[],
		onlySeriesPath?: string,
	): Promise<void> {
		try {
			const { label: rootLabel, target } = this.resolveBuildRoot();
			const source: SourceIO = new VaultIO(this.app.vault.adapter);
			const { markdownFiles, allFiles } = this.listFiles();
			const renderer: PageRenderer = new ObsidianPageRenderer(this.app);
			const reports: BuildReport[] = [];
			let cacheChanged = false;
			const createdIndexPages = this.settings.autoCreateIndexPages
				? await this.createMissingIndexPages(false)
				: [];
			for (const site of targets) {
				if (onlySeriesPath && !site.series.some((s) => s.seriesPath === onlySeriesPath)) {
					continue;
				}
				reports.push(
					await buildSite(
						{
							site,
							markdownFiles,
							allFiles,
							onlySeriesPaths: onlySeriesPath ? [onlySeriesPath] : undefined,
						},
						source,
						target,
						renderer,
						{
							parseYaml: parseYaml as unknown as (raw: string) => Record<string, unknown>,
							legalDefaults: this.settings.defaultLegalUrls,
							allowUnstrippableImages: this.settings.allowUnstrippableImages,
							externalFetcher: this.externalFetcher(),
							mainSiteCache: {
								get: (url) => this.settings.mainSiteCache[url],
								set: (url, data) => {
									this.settings.mainSiteCache[url] = data;
									cacheChanged = true;
								},
							},
						},
					),
				);
			}
			if (cacheChanged) {
				await this.saveSettings();
			}
			const combined: BuildReport = {
				siteId: reports.map((r) => r.siteId).join(", ") || label,
				written: reports.flatMap((r) => r.written),
				removed: reports.flatMap((r) => r.removed),
				warnings: reports.flatMap((r) => r.warnings),
				excludedDrafts: reports.flatMap((r) => r.excludedDrafts),
				excludedSnippetOnly: reports.flatMap((r) => r.excludedSnippetOnly),
				externalAssets: reports.flatMap((r) => r.externalAssets),
				assets: reports.flatMap((r) => r.assets),
				series: reports.flatMap((r) => r.series),
				templateHtmlOrigin: reports[0]?.templateHtmlOrigin ?? "-",
				templateStyleOrigin: reports[0]?.templateStyleOrigin ?? "-",
				createdIndexPages,
			};
			const reportPath = await this.saveReport(
				(d) => formatSiteReport(combined, rootLabel, label, d),
				label,
			);
			new PreviewModal(this.app, combined, rootLabel, reportPath, this.openReport).open();
		} catch (e) {
			this.reportError(label, e);
		}
	}

	/** Writes a markdown report into the vault (never into the export target). Null if disabled or failed. */
	private async saveReport(markdown: (date: Date) => string, label: string): Promise<string | null> {
		if (!this.settings.writeReports) {
			return null;
		}
		try {
			const date = new Date();
			const io = new VaultIO(this.app.vault.adapter);
			await io.ensureDir(REPORT_DIR);
			const path = `${REPORT_DIR}/${reportFileName(date, label)}`;
			await io.writeText(path, markdown(date));
			return path;
		} catch (e) {
			console.error("[webspace-publisher] Bericht konnte nicht gespeichert werden:", e);
			return null;
		}
	}

	private openReport = (path: string): void => {
		void this.app.workspace.openLinkText(path, "", true);
	};

	private externalFetcher(): ExternalFetcher {
		return {
			fetch: async (url) => {
				const res = await Promise.race([
					requestUrl({ url, method: "GET", throw: false }),
					new Promise<never>((_, reject) =>
						setTimeout(() => reject(new Error("Zeitüberschreitung nach 30 s")), 30000),
					),
				]);
				if (res.status < 200 || res.status >= 300) {
					throw new Error(`HTTP ${res.status}`);
				}
				const headers = res.headers ?? {};
				const get = (k: string): string => {
					const key = Object.keys(headers).find((h) => h.toLowerCase() === k);
					return key ? headers[key] : "";
				};
				return { bytes: new Uint8Array(res.arrayBuffer), contentType: get("content-type") };
			},
		};
	}

	private listFiles(): { markdownFiles: string[]; allFiles: string[] } {
		const markdownFiles = this.app.vault
			.getMarkdownFiles()
			.map((f) => normalizeVaultPath(f.path));
		const allFiles = this.app.vault
			.getFiles()
			.map((f: TFile) => normalizeVaultPath(f.path));
		return { markdownFiles, allFiles };
	}

	private reportError(action: string, e: unknown): void {
		const message =
			e instanceof PublishError || e instanceof ValidationError
				? e.message
				: String(e);
		new Notice(`${action} fehlgeschlagen:\n${message}`, 0);
		console.error(`[webspace-publisher] ${action}:`, e);
	}

	private async exportCurrentSeries(path?: string): Promise<void> {
		let scope: ExportScope | null;
		try {
			scope = this.currentSeriesScope(false, path);
		} catch (e) {
			this.reportError("Export der Serie", e);
			return;
		}
		if (!scope || !scope.site || !scope.seriesPath) {
			new Notice("Die aktive Notiz gehört zu keiner Serie unter _WebPublish/sites/.");
			return;
		}
		await this.runExport(
			`Export der Serie "${scope.label}"`,
			[scope.site],
			scope.seriesPath,
		);
	}

	private async exportCurrentSite(path?: string): Promise<void> {
		let scope: ExportScope | null;
		try {
			scope = this.currentSiteScope(false, path);
		} catch (e) {
			this.reportError("Export der Site", e);
			return;
		}
		if (!scope || !scope.site) {
			new Notice("Die aktive Notiz gehört zu keiner Site unter _WebPublish/sites/.");
			return;
		}
		await this.runExport(`Export der Site "${scope.label}"`, [scope.site]);
	}

	private async exportAllSites(): Promise<void> {
		let sites: SiteInfo[];
		try {
			sites = this.scan().sites;
		} catch (e) {
			this.reportError("Export aller Sites", e);
			return;
		}
		if (sites.length === 0) {
			new Notice("Keine exportierbaren Sites gefunden.");
			return;
		}
		await this.runExport("Export aller Sites", sites);
	}

	private sftpConfigFor(hostOverride: string): SftpConfig {
		const c = this.settings.sftp;
		return { host: hostOverride || c.host, port: c.port, user: c.user, keyPath: c.keyPath };
	}

	private async uploadSite(path?: string, restore = false): Promise<void> {
		const label = "Upload der Site";
		try {
			const scope = this.currentSiteScope(false, path);
			if (!scope || !scope.site) {
				new Notice("Die Notiz gehört zu keiner Site unter _WebPublish/sites/.");
				return;
			}
			const ctx = await this.siteConfigFor(`${scope.site.sitePath}/_site.md`);
			if (!ctx) {
				throw new ValidationError("Die _site.md der Site konnte nicht gelesen werden.");
			}
			const { absolute, target } = this.resolveBuildRoot();
			await (restore ? this.restoreUpload.bind(this) : this.startUpload.bind(this))({
				title: `Site "${scope.site.id}" hochladen`,
				localDirName: scope.site.id,
				absoluteRoot: absolute,
				exportTarget: target,
				isShare: false,
				host: ctx.config.remoteHost,
				remoteBase: ctx.config.remotePath,
			});
		} catch (e) {
			this.reportError(label, e);
		}
	}

	/** Uploads exactly the share folder of one note (never other shares). */
	private async uploadShare(path?: string, restore = false): Promise<void> {
		try {
			const notePath = this.activeOr(path);
			if (notePath === null) {
				return;
			}
			const { records } = await this.shareManager().listAll();
			const record = records.find((r) => r.notePath === notePath);
			if (!record) {
				new Notice(
					'Für diese Notiz gibt es noch keinen Share. Bitte zuerst "Als Share exportieren" ausführen.',
					8000,
				);
				return;
			}
			const remote = this.settings.shareTarget.remotePath.trim();
			if (!remote) {
				throw new ValidationError(
					'Kein Remote-Pfad für Freigaben gesetzt. Bitte in den Einstellungen unter "Freigaben (Share)" den Pfad auf dem Server eintragen.',
				);
			}
			const { absolute, target } = this.resolveBuildRoot();
			await (restore ? this.restoreUpload.bind(this) : this.startUpload.bind(this))({
				title: `Share "${notePath.split("/").pop()?.replace(/\.md$/i, "") ?? ""}" hochladen`,
				localDirName: `shares/s/${record.token}`,
				absoluteRoot: absolute,
				exportTarget: target,
				isShare: true,
				host: "",
				remoteBase: `${normalizeRemoteDir(remote)}s/${record.token}/`,
			});
		} catch (e) {
			this.reportError("Upload des Shares", e);
		}
	}

	// ---- Upload (phase 3) -------------------------------------------------

	/** Local data outside the vault: backups and the publish log. */
	private dataRoot(): string {
		return nodePath().join(nodeOs().homedir(), ".webspace-publisher").replace(/\\/g, "/");
	}

	private localFiles(): LocalFiles {
		const fs = nodeFs();
		return {
			exists: (p) => fs.existsSync(p),
			read: (p) => (fs.existsSync(p) ? new Uint8Array(fs.readFileSync(p)) : null),
			write: (p, d) => fs.writeFileSync(p, d),
			mkdirp: (d) => void fs.mkdirSync(d, { recursive: true }),
		};
	}

	/** Pinned host key of the server; at first contact the user must confirm the fingerprint. */
	private async ensureHostKey(cfg: SftpConfig): Promise<PinnedHost> {
		const id = hostKeyId(cfg.host, cfg.port);
		const known = this.settings.sftp.pinnedHosts[id];
		if (known) {
			return known;
		}
		new Notice(`Hole den Server-Schlüssel von ${cfg.host} …`, 4000);
		const out = await new Promise<string>((resolve, reject) => {
			nodeChildProcess().execFile(
				"ssh-keyscan",
				["-T", "10", "-p", String(cfg.port), "-t", "ed25519,ecdsa,rsa", cfg.host],
				{ timeout: 20000 },
				(err, stdout) => (err && !stdout ? reject(err) : resolve(String(stdout))),
			);
		});
		const entries = parseKeyscan(out);
		if (entries.length === 0) {
			throw new ValidationError(
				`Vom Server ${cfg.host}:${cfg.port} konnte kein Schlüssel abgerufen werden. Host, Port und Internetverbindung prüfen.`,
			);
		}
		if (!(await confirmHostKey(this.app, cfg.host, cfg.port, entries))) {
			throw new ValidationError("Server-Schlüssel nicht bestätigt: Es wird keine Verbindung aufgebaut.");
		}
		const pinned: PinnedHost = { entries, pinnedAt: new Date().toISOString() };
		this.settings.sftp.pinnedHosts[id] = pinned;
		await this.saveSettings();
		return pinned;
	}

	/** Runner for one operation: a temporary known_hosts file holds only the pinned keys. */
	private makeRunner(cfg: SftpConfig, pinned: PinnedHost): { runner: SftpRunner; scratch: string; done: () => void } {
		const fs = nodeFs();
		const scratch = fs.mkdtempSync(nodePath().join(nodeOs().tmpdir(), "wsp-")).replace(/\\/g, "/");
		const known = `${scratch}/known_hosts`;
		fs.writeFileSync(known, knownHostsContent(pinned));
		const cp = nodeChildProcess();
		const bin = fs.existsSync("/usr/bin/sftp") ? "/usr/bin/sftp" : "sftp";
		return {
			scratch,
			runner: {
				run: (batch) =>
					runSftp(
						cfg,
						batch,
						(_cmd, args) => cp.spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"] }) as unknown as SpawnedProcess,
						known,
					),
			},
			done: () => fs.rmSync(scratch, { recursive: true, force: true }),
		};
	}

	/** Validates settings and target; everything that must hold before any connection. */
	private async prepareTarget(job: UploadJob): Promise<PreparedTarget> {
		if (!canUseNodeFs()) {
			throw new ValidationError("Der Upload funktioniert nur am Desktop.");
		}
		const cfg = this.sftpConfigFor(job.host);
		const problems = validateSftpConfig(cfg);
		const remoteProblem = remoteDirProblem(job.remoteBase);
		if (remoteProblem) {
			problems.push(remoteProblem);
		}
		if (problems.length > 0) {
			throw new ValidationError(
				`Upload nicht möglich:\n- ${problems.join("\n- ")}\nEinstellungen: Plugin-Einstellungen → Upload (SFTP); Zielordner: remote_path in der _site.md.`,
			);
		}
		const remoteBase = normalizeRemoteDir(job.remoteBase);
		const roots = this.settings.sftp.allowedRoots;
		if (roots.length === 0) {
			throw new ValidationError(
				'Es sind keine erlaubten Zielwurzeln festgelegt. Trage in den Einstellungen unter "Upload (SFTP)" den Serverordner ein, in dem das Plugin schreiben darf (z. B. /www/htdocs/w0123456/), und führe danach den Befehl "Server-Zielwurzel einrichten" aus.',
			);
		}
		const root = containingRoot(remoteBase, roots);
		if (!root) {
			throw new ValidationError(
				`Der Zielordner ${remoteBase} liegt in keiner erlaubten Zielwurzel (${roots.join(", ")}). Es wird nichts hochgeladen. Passe remote_path oder die Zielwurzeln an.`,
			);
		}
		const fs = nodeFs();
		if (!fs.existsSync(cfg.keyPath)) {
			throw new ValidationError(`Die SSH-Schlüsseldatei wurde nicht gefunden: ${cfg.keyPath}`);
		}
		return { cfg, remoteBase, root, targetKey: `${cfg.user}@${cfg.host}:${remoteBase}` };
	}

	private appendPublishLog(entry: PublishLogEntry): void {
		try {
			const fs = nodeFs();
			const dir = this.dataRoot();
			fs.mkdirSync(dir, { recursive: true });
			fs.appendFileSync(`${dir}/publish.log`, formatLogLine(entry));
		} catch (e) {
			console.error("[webspace-publisher] Publish-Log konnte nicht geschrieben werden:", e);
		}
	}

	private backupTargetDir(targetKey: string): string {
		return `${this.dataRoot()}/backups/${targetFolderName(targetKey, sha256Hex(targetKey).slice(0, 8))}`;
	}

	private pruneBackups(targetKey: string): string[] {
		const fs = nodeFs();
		const dir = this.backupTargetDir(targetKey);
		if (!fs.existsSync(dir)) {
			return [];
		}
		const old = setsToPrune(fs.readdirSync(dir), this.settings.sftp.backupKeep);
		for (const name of old) {
			// Only folders with a backup-set name below this target's backup folder.
			fs.rmSync(`${dir}/${name}`, { recursive: true, force: true });
		}
		return old;
	}

	/** The record of the export to upload. Throws if there is none, or if it is outdated. */
	private async currentExport(job: UploadJob): Promise<ExportRecord> {
		const again = job.isShare
			? 'Bitte die Notiz zuerst noch einmal mit "Als Share exportieren" exportieren.'
			: 'Bitte zuerst noch einmal "Site exportieren" ausführen.';
		const record = await readRecord(job.exportTarget, job.localDirName);
		if (!record?.complete) {
			throw new ValidationError(
				`Es wird nichts hochgeladen: Für diesen Exportordner gibt es noch keine vollständige Liste, welche Dateien zum aktuellen Export gehören. ${again}`,
			);
		}
		const vault = new VaultIO(this.app.vault.adapter);
		const withdrawn = await withdrawnNotes(record, (p) => vault.readText(p), this.yamlParser(), job.isShare);
		if (withdrawn.length > 0) {
			throw new ValidationError(
				`Es wird nichts hochgeladen: Diese Notizen sind seit dem Export Entwurf geworden, gelöscht, verschoben oder nicht mehr zur Veröffentlichung vorgesehen:\n- ${withdrawn.join("\n- ")}\n${again}`,
			);
		}
		return record;
	}

	/** Checks everything, shows the preview and uploads only after confirmation. */
	private async startUpload(job: UploadJob): Promise<void> {
		if (!job.absoluteRoot) {
			throw new ValidationError("Der Upload funktioniert nur am Desktop.");
		}
		const target = await this.prepareTarget(job);
		const { cfg, remoteBase, root, targetKey } = target;
		const fs = nodeFs();
		const localRoot = `${job.absoluteRoot}/${job.localDirName}`.replace(/\\/g, "/");
		if (!fs.existsSync(localRoot)) {
			throw new ValidationError(
				`Es gibt noch nichts zum Hochladen: ${localRoot} existiert nicht. Bitte zuerst exportieren.`,
			);
		}
		const record = await this.currentExport(job);
		const pinned = await this.ensureHostKey(cfg);
		const { runner, scratch, done } = this.makeRunner(cfg, pinned);
		try {
			new Notice("Verbinde mit dem Server und prüfe den Zielordner …", 4000);
			const pre = await preflight(runner, this.localFiles(), scratch, root, remoteBase);
			const io: LocalDirIO = {
				list: (dir) =>
					fs.readdirSync(dir, { withFileTypes: true }).map((d) => ({
						name: d.name,
						isDir: d.isDirectory(),
						isSymlink: d.isSymbolicLink(),
					})),
				read: (p) => new Uint8Array(fs.readFileSync(p)),
			};
			const { files, missing, foreign } = collectExportFiles(localRoot, Object.keys(record.files), io);
			if (missing.length > 0) {
				throw new ValidationError(
					`Im Exportordner fehlen ${missing.length} Datei(en) des letzten Exports, zum Beispiel "${missing[0]}". Bitte zuerst neu exportieren.`,
				);
			}
			const vault = new VaultIO(this.app.vault.adapter);
			const manifestPath = `${WEB_PUBLISH_ROOT}/_upload/${manifestFileName(targetKey)}`;
			// The manifest on the server is the truth about what is there (a wiped or new server, or
			// uploads from another computer). Without it everything counts as new.
			// The local copy in the vault is only a record.
			const baseline = parseManifest(pre.remoteManifestText, targetKey);
			const plan = planUpload(files, baseline);
			const toSend = [...plan.added, ...plan.changed];
			const rels = toSend.map((f) => f.rel);
			const exportId = newExportId(new Date(), randomHex(4));
			const logBase = { exportId, pluginVersion: this.manifest.version, target: targetKey, deleted: [] as string[] };
			const reportBase = {
				target: targetKey,
				localRoot,
				added: plan.added.map((f) => f.rel),
				changed: plan.changed.map((f) => f.rel),
				unchanged: plan.unchanged.length,
				foreign,
			};
			done();

			new UploadModal(this.app, {
				title: job.title,
				targetLabel: targetKey,
				localRoot,
				plan,
				foreign,
				renewList: revealsTarget(pre.remoteManifestText),
				openReport: this.openReport,
				run: async () => {
					// The window may have been open for a while: a note can have become a draft meanwhile.
					await this.currentExport(job);
					const run = this.makeRunner(cfg, pinned);
					const lf = this.localFiles();
					try {
						const setName = backupSetName(new Date());
						const backupDir = `${this.backupTargetDir(targetKey)}/${setName}`;
						const backup = await backupRemote(run.runner, lf, backupDir, remoteBase, rels);
						if (backup.backedUp.length === 0) {
							// Nothing existed on the server yet: no empty backup set.
							fs.rmSync(backupDir, { recursive: true, force: true });
						}
						await uploadAtomic(run.runner, localRoot, remoteBase, rels, exportId.slice(-8).toLowerCase());
						const next = applyUploaded(baseline, toSend, new Date());
						next.exportId = exportId;
						next.pluginVersion = this.manifest.version;
						const json = JSON.stringify(next, null, 2);
						await writeRemoteManifest(run.runner, lf, run.scratch, remoteBase, remoteManifestJson(next), exportId.slice(-8).toLowerCase());
						await vault.ensureDir(`${WEB_PUBLISH_ROOT}/_upload`);
						await vault.writeText(manifestPath, json);
						const pruned = this.pruneBackups(targetKey);
						this.appendPublishLog({
							...logBase,
							time: new Date().toISOString(),
							result: "ok",
							added: reportBase.added,
							changed: reportBase.changed,
							note: pruned.length > 0 ? `Alte Sicherungen entfernt: ${pruned.join(", ")}` : undefined,
						});
						const reportPath = await this.saveReport(
							(d) => formatUploadReport({ ...reportBase, uploaded: true, backupDir: backup.backedUp.length > 0 ? backupDir : undefined, exportId }, job.title, d),
							job.title,
						);
						return {
							summary:
								`Fertig: ${toSend.length} Datei(en) hochgeladen, ${plan.unchanged.length} übersprungen.` +
								(backup.backedUp.length > 0 ? ` Sicherung der ersetzten Serverdateien: ${backupDir}` : ""),
							reportPath,
						};
					} catch (e) {
						const message = e instanceof Error ? e.message : String(e);
						this.appendPublishLog({
							...logBase,
							time: new Date().toISOString(),
							result: "error",
							added: reportBase.added,
							changed: reportBase.changed,
							note: message.split("\n")[0],
						});
						await this.saveReport(
							(d) => formatUploadReport({ ...reportBase, uploaded: false, failure: message, exportId }, job.title, d),
							`${job.title} fehlgeschlagen`,
						);
						throw e;
					} finally {
						run.done();
					}
				},
			}).open();
		} catch (e) {
			done();
			throw e;
		}
	}

	/** Puts a chosen local backup set back on the server (after preview and confirmation). */
	private async restoreUpload(job: UploadJob): Promise<void> {
		const target = await this.prepareTarget(job);
		const { cfg, remoteBase, root, targetKey } = target;
		const fs = nodeFs();
		const dir = this.backupTargetDir(targetKey);
		const names = fs.existsSync(dir) ? sortBackupSets(fs.readdirSync(dir)) : [];
		if (names.length === 0) {
			new Notice(`Für ${targetKey} gibt es noch keine Sicherungen.`, 8000);
			return;
		}
		const sets = names.map((n) => ({
			name: n,
			label: `${n.replace("T", " ").replace(/-(\d\d)-(\d\d)Z$/, ":$1:$2 UTC")}`,
		}));
		const chosen = await chooseBackupSet(this.app, `Sicherung für ${targetKey} wählen`, sets);
		if (!chosen) {
			return;
		}
		const setDir = `${dir}/${chosen}`;
		const io: LocalDirIO = {
			list: (d) => fs.readdirSync(d, { withFileTypes: true }).map((x) => ({ name: x.name, isDir: x.isDirectory(), isSymlink: x.isSymbolicLink() })),
			read: (p) => new Uint8Array(fs.readFileSync(p)),
		};
		const files = collectLocalFiles(setDir, io);
		if (files.length === 0) {
			new Notice("Diese Sicherung enthält keine Dateien.", 8000);
			return;
		}
		const ok = await confirmDialog(
			this.app,
			"Stand wiederherstellen?",
			[
				`Diese ${files.length} Datei(en) aus der Sicherung ${chosen} werden auf ${targetKey} zurückgespielt und ersetzen den aktuellen Stand. Vorher wird der aktuelle Stand der betroffenen Dateien ebenfalls gesichert. Es wird nichts gelöscht.`,
			],
			"Wiederherstellen",
			files.map((f) => f.rel),
		);
		if (!ok) {
			return;
		}
		const pinned = await this.ensureHostKey(cfg);
		const { runner, scratch, done } = this.makeRunner(cfg, pinned);
		try {
			const lf = this.localFiles();
			await preflight(runner, lf, scratch, root, remoteBase);
			const rels = files.map((f) => f.rel);
			const suffix = backupSetName(new Date()).slice(-9, -1).replace(/-/g, "") + "r";
			const preRestoreDir = `${dir}/${backupSetName(new Date())}`;
			const pre = await backupRemote(runner, lf, preRestoreDir, remoteBase, rels);
			if (pre.backedUp.length === 0) {
				fs.rmSync(preRestoreDir, { recursive: true, force: true });
			}
			// The list goes back last and rewritten: older backups still name server, account and path.
			await uploadAtomic(runner, setDir, remoteBase, rels.filter((r) => r !== REMOTE_MANIFEST_NAME), suffix);
			const restored = lf.read(`${setDir}/${REMOTE_MANIFEST_NAME}`);
			if (restored) {
				const list = parseManifest(new TextDecoder().decode(restored), targetKey);
				await writeRemoteManifest(runner, lf, scratch, remoteBase, remoteManifestJson(list), suffix);
				const vault = new VaultIO(this.app.vault.adapter);
				await vault.ensureDir(`${WEB_PUBLISH_ROOT}/_upload`);
				await vault.writeText(`${WEB_PUBLISH_ROOT}/_upload/${manifestFileName(targetKey)}`, new TextDecoder().decode(restored));
			}
			this.appendPublishLog({
				time: new Date().toISOString(),
				exportId: newExportId(new Date(), randomHex(4)),
				pluginVersion: this.manifest.version,
				target: targetKey,
				result: "ok",
				added: [],
				changed: rels,
				deleted: [],
				note: `Wiederherstellung aus ${chosen}`,
			});
			new Notice(`Stand ${chosen} wiederhergestellt (${rels.length} Datei(en)).`, 10000);
		} finally {
			done();
		}
	}

	/** Creates the marker file in every allowed root after confirmation. */
	private async setupRoots(): Promise<void> {
		try {
			if (!canUseNodeFs()) {
				new Notice("Das Einrichten funktioniert nur am Desktop.");
				return;
			}
			const cfg = this.sftpConfigFor("");
			const problems = validateSftpConfig(cfg);
			const roots = this.settings.sftp.allowedRoots.filter((r) => remoteDirProblem(r) === null);
			if (roots.length === 0) {
				problems.push("Keine gültige erlaubte Zielwurzel eingetragen (Einstellungen → Upload (SFTP))");
			}
			if (problems.length > 0) {
				throw new ValidationError(`Einrichten nicht möglich:\n- ${problems.join("\n- ")}`);
			}
			if (!nodeFs().existsSync(cfg.keyPath)) {
				throw new ValidationError(`Die SSH-Schlüsseldatei wurde nicht gefunden: ${cfg.keyPath}`);
			}
			const ok = await confirmDialog(
				this.app,
				"Zielwurzeln auf dem Server einrichten",
				[
					`Auf ${cfg.host} wird in jedem dieser Ordner eine Markerdatei ${MARKER_NAME} angelegt (falls noch nicht vorhanden). Ohne Marker lädt das Plugin dort nichts hoch. Die Ordner müssen auf dem Server schon existieren.`,
				],
				"Marker anlegen",
				roots,
			);
			if (!ok) {
				return;
			}
			const pinned = await this.ensureHostKey(cfg);
			const { runner, scratch, done } = this.makeRunner(cfg, pinned);
			try {
				const lf = this.localFiles();
				const lines: string[] = [];
				for (const r of roots) {
					const created = await createMarker(
						runner,
						lf,
						scratch,
						r,
						JSON.stringify({ tool: "webspace-publisher", createdAt: new Date().toISOString() }),
						randomHex(4),
					);
					lines.push(`${r}: ${created ? "Marker angelegt" : "Marker war schon vorhanden"}`);
				}
				new Notice(lines.join("\n"), 10000);
			} finally {
				done();
			}
		} catch (e) {
			this.reportError("Server-Zielwurzel einrichten", e);
		}
	}

	/** Refreshes Anleitung.md and the property block in every _site.md after the user confirmed the list. */
	private async updateDocs(): Promise<void> {
		try {
			const io = new VaultIO(this.app.vault.adapter);
			const changes: Array<{ path: string; content: string; label: string }> = [];
			const guidePath = `${WEB_PUBLISH_ROOT}/Anleitung.md`;
			const guide = anleitungText(this.manifest.version);
			const oldGuide = (await io.exists(guidePath)) ? await io.readText(guidePath) : null;
			if (oldGuide !== guide) {
				changes.push({ path: guidePath, content: guide, label: `${guidePath} (${oldGuide === null ? "neu" : "wird ersetzt"})` });
			}
			const siteFiles = this.app.vault
				.getMarkdownFiles()
				.map((f) => normalizeVaultPath(f.path))
				.filter((p) => /^_WebPublish\/sites\/[^/]+\/_site\.md$/.test(p));
			for (const p of siteFiles) {
				const raw = await io.readText(p);
				if (raw === null) {
					continue;
				}
				const next = applyPropertyBlock(raw);
				if (next !== raw) {
					changes.push({ path: p, content: next, label: `${p} (nur der Block zwischen den Markierungen)` });
				}
			}
			if (changes.length === 0) {
				new Notice("Anleitung und Property-Beschreibungen sind schon aktuell.");
				return;
			}
			const ok = await confirmDialog(
				this.app,
				"Anleitung aktualisieren",
				["Diese Dateien werden geschrieben. In _site.md ändert sich nur der Block zwischen den wsp:properties-Markierungen, alles andere bleibt."],
				"Aktualisieren",
				changes.map((c) => c.label),
			);
			if (!ok) {
				return;
			}
			for (const c of changes) {
				await io.writeText(c.path, c.content);
			}
			new Notice(`${changes.length} Datei(en) aktualisiert.`);
		} catch (e) {
			this.reportError("Anleitung aktualisieren", e);
		}
	}

	private async initExampleStructure(): Promise<void> {
		try {
			const io = new VaultIO(this.app.vault.adapter);
			const paths = {
				templateHtml: `${WEB_PUBLISH_ROOT}/_templates/default/template.html`,
				templateCss: `${WEB_PUBLISH_ROOT}/_templates/default/style.css`,
				siteConfig: `${WEB_PUBLISH_ROOT}/sites/beispiel/_site.md`,
				seriesIndex: `${WEB_PUBLISH_ROOT}/sites/beispiel/reihe-a/index.md`,
				article: `${WEB_PUBLISH_ROOT}/sites/beispiel/reihe-a/01-einstieg.md`,
			};
			await io.ensureDir(`${WEB_PUBLISH_ROOT}/_templates/default`);
			if (!(await io.exists(paths.templateHtml))) {
				await io.writeText(paths.templateHtml, DEFAULT_TEMPLATE_HTML);
			}
			if (!(await io.exists(paths.templateCss))) {
				await io.writeText(paths.templateCss, DEFAULT_STYLE_CSS);
			}
			await io.ensureDir(`${WEB_PUBLISH_ROOT}/sites/beispiel/reihe-a`);
			if (!(await io.exists(paths.siteConfig))) {
				await io.writeText(paths.siteConfig, applyPropertyBlock(EXAMPLE_SITE_MD));
			}
			const guide = `${WEB_PUBLISH_ROOT}/Anleitung.md`;
			if (!(await io.exists(guide))) {
				await io.writeText(guide, anleitungText(this.manifest.version));
			}
			if (!(await io.exists(paths.seriesIndex))) {
				await io.writeText(paths.seriesIndex, EXAMPLE_SERIES_INDEX);
			}
			if (!(await io.exists(paths.article))) {
				await io.writeText(paths.article, EXAMPLE_ARTICLE);
			}
			new Notice(
				"Struktur unter _WebPublish/ angelegt (bestehende Dateien wurden nicht überschrieben).",
			);
		} catch (e) {
			this.reportError("Struktur-Initialisierung", e);
		}
	}
}


export function normalizeVaultPath(p: string): string {
	return p.replace(/\\/g, "/").replace(/^\/+/, "");
}

/**
 * Vault-based IO. Without `root` it addresses the vault directly (reading
 * sources, creating the example structure); with `root` every path is
 * resolved below that vault folder (export target inside the vault).
 */
class VaultIO implements SourceIO, TargetIO {
	private readonly root: string;

	constructor(
		private readonly adapter: DataAdapter,
		root = "",
	) {
		this.root = root.replace(/\/+$/, "");
	}

	private abs(p: string): string {
		return this.root ? `${this.root}/${p}` : p;
	}

	async readText(p: string): Promise<string | null> {
		if (!(await this.exists(p))) {
			return null;
		}
		return this.adapter.read(this.abs(p));
	}

	async readBinary(p: string): Promise<Uint8Array | null> {
		if (!(await this.exists(p))) {
			return null;
		}
		const buf = await this.adapter.readBinary(this.abs(p));
		return new Uint8Array(buf);
	}

	async writeText(p: string, content: string): Promise<void> {
		await this.adapter.write(this.abs(p), content);
	}

	async writeBinary(p: string, content: Uint8Array): Promise<void> {
		const copy = content.buffer.slice(
			content.byteOffset,
			content.byteOffset + content.byteLength,
		) as ArrayBuffer;
		await this.adapter.writeBinary(this.abs(p), copy);
	}

	async remove(p: string): Promise<void> {
		if (await this.exists(p)) {
			await this.adapter.remove(this.abs(p));
		}
	}

	async exists(p: string): Promise<boolean> {
		return this.adapter.exists(this.abs(p));
	}

	async ensureDir(p: string): Promise<void> {
		const parts = this.abs(p).split("/").filter(Boolean);
		let current = "";
		for (const part of parts) {
			current = current ? `${current}/${part}` : part;
			if (!(await this.adapter.exists(current))) {
				try {
					await this.adapter.mkdir(current);
				} catch {
					// exists as file or race - checked by subsequent writes
				}
			}
		}
	}
}

/**
 * Export target in a local folder outside the vault. Every path is
 * resolved below `root` and must not escape it.
 */
class FsTargetIO implements TargetIO {
	constructor(private readonly root: string) {}

	private full(p: string): string {
		const path = nodePath();
		const full = path.resolve(this.root, p);
		const rel = path.relative(this.root, full);
		if (rel.startsWith("..") || path.isAbsolute(rel)) {
			throw new ValidationError(
				`Schreibzugriff außerhalb des Exportordners abgelehnt: "${p}".`,
			);
		}
		return full;
	}

	async writeText(p: string, content: string): Promise<void> {
		const full = this.full(p);
		const fs = nodeFs().promises;
		await fs.mkdir(nodePath().dirname(full), { recursive: true });
		await fs.writeFile(full, content, "utf8");
	}

	async writeBinary(p: string, content: Uint8Array): Promise<void> {
		const full = this.full(p);
		const fs = nodeFs().promises;
		await fs.mkdir(nodePath().dirname(full), { recursive: true });
		await fs.writeFile(full, content);
	}

	async ensureDir(p: string): Promise<void> {
		await nodeFs().promises.mkdir(this.full(p), { recursive: true });
	}

	async readText(p: string): Promise<string | null> {
		const full = this.full(p);
		return nodeFs().existsSync(full) ? nodeFs().promises.readFile(full, "utf8") : null;
	}

	async remove(p: string): Promise<void> {
		await nodeFs().promises.rm(this.full(p), { force: true });
	}

	/** Creates the export root (Downloads mode only; custom folders must already exist). */
	ensureRoot(): void {
		nodeFs().mkdirSync(this.root, { recursive: true });
	}

	assertWritable(): void {
		const fsSync = nodeFs();
		let stat;
		try {
			stat = fsSync.statSync(this.root);
		} catch {
			throw new ValidationError(
				`Benutzerdefinierter Exportordner "${this.root}" ist nicht erreichbar. Export abgebrochen; es wurden keine Dateien im Vault angelegt.`,
			);
		}
		if (!stat.isDirectory()) {
			throw new ValidationError(
				`Benutzerdefinierter Exportpfad "${this.root}" ist kein Ordner. Export abgebrochen.`,
			);
		}
		try {
			fsSync.accessSync(this.root, fsSync.constants.W_OK);
		} catch {
			throw new ValidationError(
				`Benutzerdefinierter Exportordner "${this.root}" ist nicht beschreibbar. Export abgebrochen; es wurden keine Dateien im Vault angelegt.`,
			);
		}
	}
}

const EXAMPLE_SITE_MD = `---
site_name: "Beispielprojekt"
site_id: "beispiel"
language: "de"
remote_host: ""
remote_path: "/www/htdocs/account/beispiel/"
public_base_url: "https://beispiel.example.com/"
domain_home_url: ""
resource_url: ""
show_series_index: true
impressum_url: "https://joaswerk.de"
datenschutz_url: "https://joaswerk.de"
robots: "index, follow"
indexed: true
# true = externe Bilder/Dateien (https://…) werden heruntergeladen und mit exportiert.
# Nur für Material, an dem du die Rechte hast.
export_external_assets: false
---
`;

const EXAMPLE_SERIES_INDEX = `---
title: "Reihe A"
description: "Beispielserie zum Testen des Exports"
---

# Reihe A

SERIES_LIST
`;

const EXAMPLE_ARTICLE = `---
title: "Teil 1: Der Einstieg"
description: "Erster Beispielartikel"
order: 1
draft: false
---

# Teil 1: Der Einstieg

Willkommen beim ersten Artikel.

| Spalte A | Spalte B |
|----------|----------|
| Eins     | Zwei     |

> [!note] Hinweis
> Callouts werden als statischer Momentzustand exportiert.
`;
