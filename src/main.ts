import {
	Plugin,
	TFile,
	Notice,
	parseYaml,
	DataAdapter,
} from "obsidian";
import fsSync from "fs";

const fs = fsSync.promises;
import path from "path";
import { WebspacePublisherSettings, DEFAULT_SETTINGS } from "./settings";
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

	/**
	 * Resolves the export target. `label` is the human-readable root shown in
	 * the report; `target` writes relative to that root. Sources are always
	 * read from the vault (see runExport), never from the export target.
	 */
	private resolveBuildRoot(): { label: string; target: TargetIO } {
		const { buildPathMode, vaultBuildPath, customBuildPath } = this.settings;
		if (buildPathMode === "custom") {
			const custom = customBuildPath.trim();
			if (!custom) {
				throw new ValidationError(
					"Benutzerdefinierter Exportordner ist ausgewählt, aber kein Pfad gesetzt. Bitte in den Plugin-Einstellungen einen lokalen Ordner eintragen.",
				);
			}
			const absolute = path.resolve(custom);
			const target = new FsTargetIO(absolute);
			target.assertWritable();
			return { label: absolute, target };
		}
		const vaultRoot = normalizeVaultPath(vaultBuildPath || "_WebPublish/_build/").replace(
			/\/+$/,
			"",
		);
		return {
			label: vaultRoot,
			target: new VaultIO(this.app.vault.adapter, vaultRoot),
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

	private currentSeriesScope(checking: boolean): ExportScope | null {
		const active = this.app.workspace.getActiveFile();
		if (!active) {
			return null;
		}
		const activePath = normalizeVaultPath(active.path);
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

	private currentSiteScope(checking: boolean): ExportScope | null {
		const active = this.app.workspace.getActiveFile();
		if (!active) {
			return null;
		}
		const activePath = normalizeVaultPath(active.path);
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
						},
					),
				);
			}
			const combined: BuildReport = {
				siteId: reports.map((r) => r.siteId).join(", ") || label,
				written: reports.flatMap((r) => r.written),
				warnings: reports.flatMap((r) => r.warnings),
				excludedDrafts: reports.flatMap((r) => r.excludedDrafts),
				assets: reports.flatMap((r) => r.assets),
				series: reports.flatMap((r) => r.series),
				templateHtmlOrigin: reports[0]?.templateHtmlOrigin ?? "-",
				templateStyleOrigin: reports[0]?.templateStyleOrigin ?? "-",
			};
			new PreviewModal(this.app, combined, rootLabel).open();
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
		let scope: ExportScope | null;
		try {
			scope = this.currentSeriesScope(false);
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

	private async exportCurrentSite(): Promise<void> {
		let scope: ExportScope | null;
		try {
			scope = this.currentSiteScope(false);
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
		await fs.mkdir(path.dirname(full), { recursive: true });
		await fs.writeFile(full, content, "utf8");
	}

	async writeBinary(p: string, content: Uint8Array): Promise<void> {
		const full = this.full(p);
		await fs.mkdir(path.dirname(full), { recursive: true });
		await fs.writeFile(full, content);
	}

	async ensureDir(p: string): Promise<void> {
		await fs.mkdir(this.full(p), { recursive: true });
	}

	assertWritable(): void {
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
