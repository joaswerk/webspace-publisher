import {
	Plugin,
	TFile,
	Notice,
	Component,
	parseYaml,
	DataAdapter,
	ListedFiles,
} from "obsidian";
import fsSync from "fs";

const fs = fsSync.promises;
import path from "path";
import { WebspacePublisherSettings, DEFAULT_SETTINGS } from "./settings";
import { WebspacePublisherSettingTab } from "./ui/settingsTab";
import { scanSites, SiteInfo } from "./discovery/siteScanner";
import { buildSite, BuildIO, BuildReport, PageRenderer } from "./export/siteBuilder";
import { ObsidianPageRenderer } from "./render/obsidianRenderer";
import { PreviewModal } from "./ui/previewModal";
import { PublishError, ValidationError } from "./errors";
import { DEFAULT_STYLE_CSS, DEFAULT_TEMPLATE_HTML } from "./defaultTemplate";
import {
	getOrCreateShare,
	listShares,
	ShareMetadata,
	ShareStorage,
	shareIdFor,
} from "./share/shareManager";
import { buildShare } from "./export/shareBuilder";
import { buildSnippet } from "./export/snippetBuilder";
import { CreateShareModal, ShareListModal } from "./ui/shareModals";

const WEB_PUBLISH_ROOT = "_WebPublish";

interface ExportScope {
	label: string;
	site?: SiteInfo;
	seriesPath?: string;
}export default class WebspacePublisherPlugin extends Plugin {
	settings: WebspacePublisherSettings = DEFAULT_SETTINGS;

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
			checkCallback: (checking) => this.currentSeriesScope(checking) !== null,
			callback: () => void this.exportCurrentSeries(),
		});
		this.addCommand({
			id: "export-current-site",
			name: "Aktuelle Site lokal exportieren",
			checkCallback: (checking) => this.currentSiteScope(checking) !== null,
			callback: () => void this.exportCurrentSite(),
		});
		this.addCommand({
			id: "export-all-sites",
			name: "Alle Sites lokal exportieren",
			callback: () => void this.exportAllSites(),
		});
		this.addCommand({
			id: "publish-current-note-share",
			name: "Aktuelle Notiz als Share exportieren/aktualisieren",
			checkCallback: (checking) => {
				if (checking) {
					return this.app.workspace.getActiveFile() !== null;
				}
				return void this.publishCurrentShare();
			},
		});
		this.addCommand({
			id: "list-shares",
			name: "Shares anzeigen (inkl. Ablaufstatus)",
			callback: () => void this.showShares(),
		});
		this.addCommand({
			id: "copy-current-note-snippet",
			name: "HTML-Snippet der aktuellen Notiz kopieren",
			checkCallback: (checking) => {
				if (checking) {
					return this.app.workspace.getActiveFile() !== null;
				}
				return void this.copyCurrentSnippet();
			},
		});
	}

	private shareStorage(): ShareStorage {
		const base = `${this.manifest.dir}/shares`;
		const adapter = this.app.vault.adapter;
		return {
			read: async (notePath) => {
				try {
					const raw = await adapter.read(`${base}/${shareIdFor(notePath)}.json`);
					return JSON.parse(raw) as ShareMetadata;
				} catch {
					return null;
				}
			},
			write: async (meta) => {
				try {
					await adapter.mkdir(base);
				} catch {
					// exists
				}
				await adapter.write(
					`${base}/${shareIdFor(meta.notePath)}.json`,
					JSON.stringify(meta, null, 2),
				);
			},
			list: async () => {
				const out: ShareMetadata[] = [];
				let listed: ListedFiles | null = null;
				try {
					listed = await adapter.list(base);
				} catch {
					return out;
				}
				for (const n of listed?.files ?? []) {
					if (!n.endsWith(".json")) {
						continue;
					}
					try {
						out.push(JSON.parse(await adapter.read(n)) as ShareMetadata);
					} catch {
						new Notice(
							`Beschädigte Share-Metadaten: ${n}. Die Datei wird nicht still überschrieben oder gelöscht; bitte prüfen.`,
						);
					}
				}
				return out;
			},
			remove: async (notePath) => {
				try {
					await adapter.remove(`${base}/${shareIdFor(notePath)}.json`);
				} catch {
					// already gone
				}
			},
		};
	}

	private async publishCurrentShare(): Promise<void> {
		const active = this.app.workspace.getActiveFile();
		if (!active) {
			return;
		}
		try {
			const notePath = normalizeVaultPath(active.path);
			const raw = await this.app.vault.adapter.read(notePath);
			const meta = await getOrCreateShare(notePath, {
				storage: this.shareStorage(),
				targetProfile: "plugin-settings",
				publicBaseUrl: this.settings.shareTarget.publicBaseUrl,
				footerEnabled: this.settings.shareFooterEnabled,
			});
			const { root, io } = this.resolveBuildRoot();
			const allFiles = this.app.vault.getFiles().map((f: TFile) => normalizeVaultPath(f.path));
			const result = await buildShare({
				notePath,
				raw,
				io,
				renderer: new ObsidianPageRenderer(this.app, new Component()),
				buildRoot: root,
				allFiles,
				options: {
					token: meta.token,
					publicBaseUrl: meta.publicBaseUrl,
					footerEnabled: meta.footerEnabled,
					impressumUrl: this.settings.defaultLegalUrls.impressum,
					datenschutzUrl: this.settings.defaultLegalUrls.datenschutz,
					expiresAt: meta.expiresAt,
				},
				parseYaml: parseYaml as unknown as (raw: string) => Record<string, unknown>,
			});
			new CreateShareModal(this.app, meta, result).open();
		} catch (e) {
			this.reportError("Share-Export", e);
		}
	}

	private async showShares(): Promise<void> {
		try {
			const items = await listShares(this.shareStorage());
			new ShareListModal(this.app, items, {
				onDelete: async (meta: ShareMetadata) => {
					await this.shareStorage().remove(meta.notePath);
				},
			}).open();
		} catch (e) {
			this.reportError("Share-Übersicht", e);
		}
	}

	private async copyCurrentSnippet(): Promise<void> {
		const active = this.app.workspace.getActiveFile();
		if (!active) {
			return;
		}
		try {
			const notePath = normalizeVaultPath(active.path);
			const raw = await this.app.vault.adapter.read(notePath);
			const allFiles = this.app.vault.getFiles().map((f: TFile) => normalizeVaultPath(f.path));
			const result = await buildSnippet({
				raw,
				notePath,
				renderer: new ObsidianPageRenderer(this.app, new Component()),
				allFiles,
				parseYaml: parseYaml as unknown as (raw: string) => Record<string, unknown>,
				assetBaseUrl: this.settings.snippetAssetBaseUrl,
				includeStyles: this.settings.snippetIncludeStyles,
				readBinary: (p) => new VaultBuildIO(this.app.vault.adapter).readBinary(p),
			});
			if (result.assetBaseUrlMissing) {
				new Notice(
					"Das Snippet enthält Bilder/Dateien, aber es ist keine öffentliche Asset-Basis-URL gesetzt. Bitte unter Einstellungen → Webspace Publisher → 'Snippet-Asset-Basis-URL' eine URL eintragen (z. B. die öffentliche Site-URL); die Asset-Verweise im Snippet sind sonst relativ.",
					0,
				);
			}
			if (result.warnings.length > 0) {
				new Notice(
					`Snippet-Hinweise:\n${result.warnings.slice(0, 5).join("\n")}`,
					0,
				);
			}
			await navigator.clipboard.writeText(result.html);
			new Notice("HTML-Snippet in die Zwischenablage kopiert.");
		} catch (e) {
			this.reportError("Snippet-Kopieren", e);
		}
	}

	onunload(): void {}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) ?? {},
		);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private resolveBuildRoot(): { root: string; io: BuildIO } {
		const { buildPathMode, vaultBuildPath, customBuildPath } = this.settings;
		if (buildPathMode === "custom") {
			const custom = customBuildPath.trim();
			if (!custom) {
				throw new ValidationError(
					"Benutzerdefinierter Exportordner ist ausgewählt, aber kein Pfad gesetzt. Bitte in den Plugin-Einstellungen einen lokalen Ordner eintragen.",
				);
			}
			const absolute = path.resolve(custom);
			const io = new FsBuildIO();
			io.assertWritable(absolute);
			return { root: absolute, io };
		}
		const vaultRoot = normalizeVaultPath(vaultBuildPath || "_WebPublish/_build/");
		return { root: vaultRoot, io: new VaultBuildIO(this.app.vault.adapter) };
	}

	private scan(): { sites: SiteInfo[] } {
		const files = this.app.vault
			.getMarkdownFiles()
			.map((f) => normalizeVaultPath(f.path));
		return { sites: scanSites({ listMarkdownFiles: () => files }).sites };
	}

	private currentSeriesScope(checking: boolean): ExportScope | null {
		const active = this.app.workspace.getActiveFile();
		if (!active) {
			return null;
		}
		const activePath = normalizeVaultPath(active.path);
		const { sites } = this.scan();
		for (const site of sites) {
			for (const series of site.series) {
				if (activePath.startsWith(`${series.seriesPath}/`)) {
					return checking ? {} as ExportScope : { label: series.name, site, seriesPath: series.seriesPath };
				}
			}
		}
		return null;
	}

	private currentSiteScope(checking: boolean): ExportScope | null {
		const active = this.app.workspace.getActiveFile();
		if (!active) {
			return null;
		}
		const activePath = normalizeVaultPath(active.path);
		const { sites } = this.scan();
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
		filterSeries?: (seriesPath: string) => boolean,
	): Promise<void> {
		try {
			const { root, io } = this.resolveBuildRoot();
			const { markdownFiles, allFiles } = this.listFiles();
			const renderer: PageRenderer = new ObsidianPageRenderer(
				this.app,
				new Component(),
			);
			const reports: BuildReport[] = [];
			for (const site of targets) {
				const scoped: SiteInfo = filterSeries
					? { ...site, series: site.series.filter((s) => filterSeries(s.seriesPath)) }
					: site;
				if (scoped.series.length === 0) {
					continue;
				}
				reports.push(
					await buildSite(
						{ site: scoped, markdownFiles, allFiles, buildRoot: root },
						io,
						renderer,
						{
							parseYaml: parseYaml as unknown as (raw: string) => Record<string, unknown>,
							legalDefaults: this.settings.defaultLegalUrls,
						},
					),
				);
			}
			const combined: BuildReport = {
				siteId: reports.map((r) => r.siteId).join(", ") || label,
				written: reports.flatMap((r) => r.written.map((p) => `${r.siteId}/${p}`)),
				warnings: reports.flatMap((r) => r.warnings),
				excludedDrafts: reports.flatMap((r) => r.excludedDrafts),
				assets: reports.flatMap((r) => r.assets),
				series: reports.flatMap((r) => r.series),
				templateHtmlOrigin: reports[0]?.templateHtmlOrigin ?? "-",
				templateStyleOrigin: reports[0]?.templateStyleOrigin ?? "-",
			};
			new PreviewModal(this.app, combined, root).open();
		} catch (e) {
			this.reportError(label, e);
		}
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

	private async exportCurrentSeries(): Promise<void> {
		const scope = this.currentSeriesScope(false);
		if (!scope || !scope.site || !scope.seriesPath) {
			return;
		}
		await this.runExport(
			`Export der Serie "${scope.label}"`,
			[scope.site],
			(sp) => sp === scope.seriesPath,
		);
	}

	private async exportCurrentSite(): Promise<void> {
		const scope = this.currentSiteScope(false);
		if (!scope || !scope.site) {
			return;
		}
		await this.runExport(`Export der Site "${scope.label}"`, [scope.site]);
	}

	private async exportAllSites(): Promise<void> {
		const { sites } = this.scan();
		if (sites.length === 0) {
			new Notice("Keine exportierbaren Sites gefunden.");
			return;
		}
		await this.runExport("Export aller Sites", sites);
	}

	private async initExampleStructure(): Promise<void> {
		try {
			const io = new VaultBuildIO(this.app.vault.adapter);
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

class VaultBuildIO implements BuildIO {
	constructor(private readonly adapter: DataAdapter) {}

	async readText(p: string): Promise<string | null> {
		if (!(await this.exists(p))) {
			return null;
		}
		return this.adapter.read(p);
	}

	async readBinary(p: string): Promise<Uint8Array | null> {
		if (!(await this.exists(p))) {
			return null;
		}
		const buf = await this.adapter.readBinary(p);
		return new Uint8Array(buf);
	}

	async writeText(p: string, content: string): Promise<void> {
		await this.adapter.write(p, content);
	}

	async writeBinary(p: string, content: Uint8Array): Promise<void> {
		await this.adapter.writeBinary(p, content.buffer as ArrayBuffer);
	}

	async exists(p: string): Promise<boolean> {
		return this.adapter.exists(p);
	}

	async ensureDir(p: string): Promise<void> {
		const parts = p.split("/").filter(Boolean);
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

class FsBuildIO implements BuildIO {
	private full(p: string): string {
		return path.resolve(p);
	}

	async readText(p: string): Promise<string | null> {
		try {
			return await fs.readFile(this.full(p), "utf8");
		} catch {
			return null;
		}
	}

	async readBinary(p: string): Promise<Uint8Array | null> {
		try {
			const buf = await fs.readFile(this.full(p));
			return new Uint8Array(buf);
		} catch {
			return null;
		}
	}

	async writeText(p: string, content: string): Promise<void> {
		const full = this.full(p);
		await fs.mkdir(path.dirname(full), { recursive: true });
		await fs.writeFile(full, content, "utf8");
	}

	async writeBinary(p: string, content: Uint8Array): Promise<void> {
		const full = this.full(p);
		await fs.mkdir(path.dirname(full), { recursive: true });
		await fs.writeFile(full, content);
	}

	async exists(p: string): Promise<boolean> {
		try {
			await fs.access(this.full(p));
			return true;
		} catch {
			return false;
		}
	}

	assertWritable(p: string): void {
		let stat;
		try {
			stat = fsSync.statSync(this.full(p));
		} catch {
			throw new ValidationError(
				`Benutzerdefinierter Exportordner "${p}" ist nicht erreichbar. Export abgebrochen; es wurden keine Dateien im Vault angelegt.`,
			);
		}
		if (!stat.isDirectory()) {
			throw new ValidationError(
				`Benutzerdefinierter Exportpfad "${p}" ist kein Ordner. Export abgebrochen.`,
			);
		}
		fsSync.accessSync(this.full(p), fsSync.constants.W_OK);
	}	async ensureDir(p: string): Promise<void> {
		await fs.mkdir(this.full(p), { recursive: true });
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
