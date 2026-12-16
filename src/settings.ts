import { DEFAULT_LEGAL_URLS } from "./config/siteConfig";

export interface WebspacePublisherSettings {
	buildPathMode: "vault-default" | "custom";
	vaultBuildPath: string;
	customBuildPath: string;
	defaultTemplateDir: string;
	defaultLegalUrls: { impressum: string; datenschutz: string };
	/** Central share target (Option A): one link target for all single-note shares, set here - not per note. */
	shareTarget: {
		publicBaseUrl: string;
		remotePath: string;
	};
	/** Absolute public base URL used for snippet asset references (e.g. a published site URL). */
	snippetAssetBaseUrl: string;
	snippetIncludeStyles: boolean;
	shareFooterEnabled: boolean;
	shareExpiryCheckOnStart: boolean;
}

export const DEFAULT_SETTINGS: WebspacePublisherSettings = {
	buildPathMode: "vault-default",
	vaultBuildPath: "_WebPublish/_build/",
	customBuildPath: "",
	defaultTemplateDir: "_WebPublish/_templates/default",
	defaultLegalUrls: {
		impressum: DEFAULT_LEGAL_URLS.impressum,
		datenschutz: DEFAULT_LEGAL_URLS.datenschutz,
	},
	shareTarget: {
		publicBaseUrl: "",
		remotePath: "",
	},
	snippetAssetBaseUrl: "",
	snippetIncludeStyles: true,
	shareFooterEnabled: true,
	shareExpiryCheckOnStart: true,
};
