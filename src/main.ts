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
import { scanSites, SiteInfo } from "./discovery/siteScanner";
import {
	buildSite,
	BuildReport,
	PageRenderer,
	SourceIO,
	TargetIO,
} from "./export/siteBuilder";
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
import {
	applyUploaded,
	collectLocalFiles,
	LocalDirIO,
	manifestFileName,
	parseManifest,
	planUpload,
} from "./upload/uploadPlan";
import {
	buildSftpBatch,
	explainSftpFailure,
	normalizeRemoteBase,
	runSftp,
	SftpConfig,
	SpawnedProcess,
	validateRemotePath,
	validateSftpConfig,
} from "./upload/sftp";
import type * as ChildProcessModule from "child_process";

const WEB_PUBLISH_ROOT = "_WebPublish";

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

		if (this.settings.shareExpiryCheckOnStart) {
			this.app.workspace.onLayoutReady(() => void this.checkExpiredShares());
		}
	}

	onunload(): void {}

	private warnedMobileExportRoot = false;

	/** One entry of a Publisher menu. */
	private entriesForNote(path: string): MenuEntry[] {
		const entries: MenuEntry[] = [];
		const draft = this.app.metadataCache.getCache(path)?.frontmatter?.draft === true;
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
			for (const series of site.series) {
				if (activePath.startsWith(`${series.seriesPath}/`)) {
					return checking ? {} as ExportScope : { label: series.name, site, seriesPath: series.seriesPath };
				}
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
						},
					),
				);
			}
			const combined: BuildReport = {
				siteId: reports.map((r) => r.siteId).join(", ") || label,
				written: reports.flatMap((r) => r.written),
				warnings: reports.flatMap((r) => r.warnings),
				excludedDrafts: reports.flatMap((r) => r.excludedDrafts),
				excludedSnippetOnly: reports.flatMap((r) => r.excludedSnippetOnly),
				externalAssets: reports.flatMap((r) => r.externalAssets),
				assets: reports.flatMap((r) => r.assets),
				series: reports.flatMap((r) => r.series),
				templateHtmlOrigin: reports[0]?.templateHtmlOrigin ?? "-",
				templateStyleOrigin: reports[0]?.templateStyleOrigin ?? "-",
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

	private async uploadSite(path?: string): Promise<void> {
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
			const { absolute } = this.resolveBuildRoot();
			await this.startUpload({
				title: `Site "${scope.site.id}" hochladen`,
				localDirName: scope.site.id,
				absoluteRoot: absolute,
				host: ctx.config.remoteHost,
				remoteBase: ctx.config.remotePath,
			});
		} catch (e) {
			this.reportError(label, e);
		}
	}

	/** Uploads exactly the share folder of one note (never other shares). */
	private async uploadShare(path?: string): Promise<void> {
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
			const { absolute } = this.resolveBuildRoot();
			await this.startUpload({
				title: `Share "${notePath.split("/").pop()?.replace(/\.md$/i, "") ?? ""}" hochladen`,
				localDirName: `shares/s/${record.token}`,
				absoluteRoot: absolute,
				host: "",
				remoteBase: `${normalizeRemoteBase(remote)}s/${record.token}/`,
			});
		} catch (e) {
			this.reportError("Upload des Shares", e);
		}
	}

	/** Checks everything, shows the preview and uploads only after confirmation. */
	private async startUpload(job: {
		title: string;
		localDirName: string;
		absoluteRoot: string | null;
		host: string;
		remoteBase: string;
	}): Promise<void> {
		if (!canUseNodeFs() || !job.absoluteRoot) {
			throw new ValidationError("Der Upload funktioniert nur am Desktop.");
		}
		const cfg = this.sftpConfigFor(job.host);
		const problems = validateSftpConfig(cfg);
		const remoteProblem = validateRemotePath(job.remoteBase);
		if (remoteProblem) {
			problems.push(remoteProblem);
		}
		if (problems.length > 0) {
			throw new ValidationError(
				`Upload nicht möglich:\n- ${problems.join("\n- ")}\nEinstellungen: Plugin-Einstellungen → Upload (SFTP); Zielordner: remote_path in der _site.md.`,
			);
		}
		const fs = nodeFs();
		if (!fs.existsSync(cfg.keyPath)) {
			throw new ValidationError(`Die SSH-Schlüsseldatei wurde nicht gefunden: ${cfg.keyPath}`);
		}
		const localRoot = `${job.absoluteRoot}/${job.localDirName}`.replace(/\\/g, "/");
		if (!fs.existsSync(localRoot)) {
			throw new ValidationError(
				`Es gibt noch nichts zum Hochladen: ${localRoot} existiert nicht. Bitte zuerst exportieren.`,
			);
		}
		const io: LocalDirIO = {
			list: (dir) =>
				fs.readdirSync(dir, { withFileTypes: true }).map((d) => ({
					name: d.name,
					isDir: d.isDirectory(),
					isSymlink: d.isSymbolicLink(),
				})),
			read: (p) => new Uint8Array(fs.readFileSync(p)),
		};
		const files = collectLocalFiles(localRoot, io);
		const remoteBase = normalizeRemoteBase(job.remoteBase);
		const targetKey = `${cfg.user}@${cfg.host}:${remoteBase}`;
		const vault = new VaultIO(this.app.vault.adapter);
		const manifestPath = `${WEB_PUBLISH_ROOT}/_upload/${manifestFileName(targetKey)}`;
		const manifest = parseManifest(await vault.readText(manifestPath), targetKey);
		const plan = planUpload(files, manifest);
		const toSend = [...plan.added, ...plan.changed];

		new UploadModal(this.app, {
			title: job.title,
			targetLabel: targetKey,
			localRoot,
			plan,
			openReport: this.openReport,
			run: async () => {
				const reportBase = {
					target: targetKey,
					localRoot,
					added: plan.added.map((f) => f.rel),
					changed: plan.changed.map((f) => f.rel),
					unchanged: plan.unchanged.length,
				};
				try {
					const batch = buildSftpBatch(remoteBase, localRoot, toSend);
					const cp = nodeChildProcess();
					const bin = fs.existsSync("/usr/bin/sftp") ? "/usr/bin/sftp" : "sftp";
					const result = await runSftp(
						cfg,
						batch,
						(_cmd, args) => cp.spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"] }) as unknown as SpawnedProcess,
					);
					if (result.code !== 0) {
						const tail = result.stderr.trim().split("\n").slice(-4).join("\n");
						throw new Error(`${explainSftpFailure(result)}${tail ? `\n\nAusgabe von sftp:\n${tail}` : ""}`);
					}
					await vault.ensureDir(`${WEB_PUBLISH_ROOT}/_upload`);
					await vault.writeText(
						manifestPath,
						JSON.stringify(applyUploaded(manifest, toSend, new Date()), null, 2),
					);
					const reportPath = await this.saveReport(
						(d) => formatUploadReport({ ...reportBase, uploaded: true }, job.title, d),
						job.title,
					);
					return {
						summary: `Fertig: ${toSend.length} Datei(en) hochgeladen, ${plan.unchanged.length} übersprungen.`,
						reportPath,
					};
				} catch (e) {
					const message = e instanceof Error ? e.message : String(e);
					await this.saveReport(
						(d) => formatUploadReport({ ...reportBase, uploaded: false, failure: message }, job.title, d),
						`${job.title} fehlgeschlagen`,
					);
					throw e;
				}
			},
		}).open();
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
				await io.writeText(paths.siteConfig, EXAMPLE_SITE_MD);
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
 * Export target in a local folder outside the vault. Write-only; every path is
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
