import { DEFAULT_LEGAL_URLS } from "./config/siteConfig";
import type { ShareNaming } from "./share/shareManager";

export interface ShareTargetSettings {
	/** Connection profile label (used from phase 3 on; informational in phase 2). */
	profile: string;
	/** Remote document root of the share target (phase 3). */
	remotePath: string;
	/** Public base URL of the share target, e.g. "https://share.example.com/". */
	publicBaseUrl: string;
}

export interface WebspacePublisherSettings {
	/** Settings schema version; 2 = Downloads folder is the desktop default. */
	settingsVersion: number;
	buildPathMode: "vault-default" | "downloads" | "custom";
	/** Write a markdown report for every export to _WebPublish/_reports/. */
	writeReports: boolean;
	vaultBuildPath: string;
	customBuildPath: string;
	defaultTemplateDir: string;
	defaultLegalUrls: { impressum: string; datenschutz: string };
	/** Export images although metadata (EXIF/GPS) cannot be removed. Default: off. */
	allowUnstrippableImages: boolean;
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
}

export const DEFAULT_SETTINGS: WebspacePublisherSettings = {
	settingsVersion: 2,
	buildPathMode: "downloads",
	writeReports: true,
	vaultBuildPath: "_WebPublish/_build/",
	customBuildPath: "",
	defaultTemplateDir: "_WebPublish/_templates/default",
	defaultLegalUrls: {
		impressum: DEFAULT_LEGAL_URLS.impressum,
		datenschutz: DEFAULT_LEGAL_URLS.datenschutz,
	},
	allowUnstrippableImages: false,
	shareTarget: { profile: "", remotePath: "", publicBaseUrl: "" },
	shareNaming: "token",
	shareExpiryCheckOnStart: true,
	legalFooterEnabled: true,
	snippetAssetBaseUrl: "",
	snippetIncludeStyle: true,
};

/** Fresh deep copy of the defaults (never hand out the shared nested objects). */
export function defaultSettings(): WebspacePublisherSettings {
	return {
		...DEFAULT_SETTINGS,
		defaultLegalUrls: { ...DEFAULT_SETTINGS.defaultLegalUrls },
		shareTarget: { ...DEFAULT_SETTINGS.shareTarget },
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
		shareTarget: { ...base.shareTarget, ...(s.shareTarget ?? {}) },
		shareNaming: s.shareNaming === "filename" ? "filename" : "token",
	};
}
