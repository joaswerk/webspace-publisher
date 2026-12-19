import { DEFAULT_LEGAL_URLS } from "./config/siteConfig";
import type { ShareNaming } from "./share/shareManager";
import type { MainSiteData } from "./site/mainSite";
import { isPinnedHost, PinnedHost } from "./upload/hostKeys";

export interface ShareTargetSettings {
	/** Connection profile label (used from phase 3 on; informational in phase 2). */
	profile: string;
	/** Remote document root of the share target (phase 3). */
	remotePath: string;
	/** Public base URL of the share target, e.g. "https://share.example.com/". */
	publicBaseUrl: string;
}

/** SFTP login (one account for all sites; key file only, never a password). */
export interface SftpSettings {
	host: string;
	port: number;
	user: string;
	/** Absolute path to the private SSH key on this computer. */
	keyPath: string;
	/** Host keys the user confirmed, by "host:port". Only these are trusted. */
	pinnedHosts: Record<string, PinnedHost>;
	/** Remote folders the plugin may write to; each needs a marker file (setup command). */
	allowedRoots: string[];
	/** Backup sets kept per target (default 10). */
	backupKeep: number;
}

export interface WebspacePublisherSettings {
	/** Settings schema version; 2 = Downloads folder is the desktop default. */
	settingsVersion: number;
	buildPathMode: "vault-default" | "downloads" | "custom";
	/** Write a markdown report for every export to _WebPublish/_reports/. */
	writeReports: boolean;
	/** Create missing index.md files in site folders automatically (when folders are added and before exports). */
	autoCreateIndexPages: boolean;
	vaultBuildPath: string;
	customBuildPath: string;
	defaultTemplateDir: string;
	defaultLegalUrls: { impressum: string; datenschutz: string };
	/** Export images although metadata (EXIF/GPS) cannot be removed. Default: off. */
	allowUnstrippableImages: boolean;
	/** Upload (phase 3, desktop only). */
	sftp: SftpSettings;
	/** Central share target (plan section 4, option A). */
	shareTarget: ShareTargetSettings;
	/** Folder naming of new shares: random token (private) or note file name (guessable). */
	shareNaming: ShareNaming;
	/** Check for expired shares when Obsidian starts. */
	shareExpiryCheckOnStart: boolean;
	/** Impressum/Datenschutz footer on shares; on by default, only switched off deliberately. */
	legalFooterEnabled: boolean;
	/** Fixed public base URL for snippet assets; empty = public_base_url of the note's site + "assets/". */
	snippetAssetBaseUrl: string;
	/** Include a compact scoped <style> block in snippets. */
	snippetIncludeStyle: boolean;
	/** Last successfully read main website data per `main_site` URL (fallback when it is unreachable). */
	mainSiteCache: Record<string, MainSiteData>;
}

export const DEFAULT_SETTINGS: WebspacePublisherSettings = {
	settingsVersion: 2,
	buildPathMode: "downloads",
	writeReports: true,
	autoCreateIndexPages: true,
	vaultBuildPath: "_WebPublish/_build/",
	customBuildPath: "",
	defaultTemplateDir: "_WebPublish/_templates/default",
	defaultLegalUrls: {
		impressum: DEFAULT_LEGAL_URLS.impressum,
		datenschutz: DEFAULT_LEGAL_URLS.datenschutz,
	},
	allowUnstrippableImages: false,
	sftp: { host: "", port: 22, user: "", keyPath: "", pinnedHosts: {}, allowedRoots: [], backupKeep: 10 },
	shareTarget: { profile: "", remotePath: "", publicBaseUrl: "" },
	shareNaming: "token",
	shareExpiryCheckOnStart: true,
	legalFooterEnabled: true,
	snippetAssetBaseUrl: "",
	snippetIncludeStyle: true,
	mainSiteCache: {},
};

/** Fresh deep copy of the defaults (never hand out the shared nested objects). */
export function defaultSettings(): WebspacePublisherSettings {
	return {
		...DEFAULT_SETTINGS,
		defaultLegalUrls: { ...DEFAULT_SETTINGS.defaultLegalUrls },
		sftp: { ...DEFAULT_SETTINGS.sftp, pinnedHosts: {}, allowedRoots: [] },
		shareTarget: { ...DEFAULT_SETTINGS.shareTarget },
		mainSiteCache: {},
	};
}

/** Merge stored plugin data over the defaults, including nested objects. */
export function mergeSettings(stored: unknown): WebspacePublisherSettings {
	const base = defaultSettings();
	if (!stored || typeof stored !== "object") {
		return base;
	}
	const s = stored as Partial<WebspacePublisherSettings>;
	// Before schema 2 the vault folder was the only default: move it to Downloads once.
	const migratedMode =
		(s.settingsVersion ?? 1) < 2 && s.buildPathMode === "vault-default" ? "downloads" : s.buildPathMode;
	return {
		...base,
		...s,
		settingsVersion: 2,
		buildPathMode: migratedMode === "custom" || migratedMode === "vault-default" ? migratedMode : "downloads",
		defaultLegalUrls: { ...base.defaultLegalUrls, ...(s.defaultLegalUrls ?? {}) },
		sftp: normalizeSftp({ ...base.sftp, ...(s.sftp ?? {}) }),
		shareTarget: { ...base.shareTarget, ...(s.shareTarget ?? {}) },
		shareNaming: s.shareNaming === "filename" ? "filename" : "token",
		mainSiteCache:
			s.mainSiteCache && typeof s.mainSiteCache === "object" && !Array.isArray(s.mainSiteCache)
				? { ...s.mainSiteCache }
				: {},
	};
}

function normalizeSftp(v: SftpSettings): SftpSettings {
	const port = Number(v.port);
	const keep = Number(v.backupKeep);
	const pinned: Record<string, PinnedHost> = {};
	if (v.pinnedHosts && typeof v.pinnedHosts === "object") {
		for (const [k, h] of Object.entries(v.pinnedHosts)) {
			if (isPinnedHost(h)) {
				pinned[k] = h;
			}
		}
	}
	return {
		host: String(v.host ?? "").trim(),
		port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 22,
		user: String(v.user ?? "").trim(),
		keyPath: String(v.keyPath ?? "").trim(),
		pinnedHosts: pinned,
		allowedRoots: Array.isArray(v.allowedRoots) ? v.allowedRoots.map((r) => String(r).trim()).filter(Boolean) : [],
		backupKeep: Number.isInteger(keep) && keep >= 1 && keep <= 100 ? keep : 10,
	};
}
