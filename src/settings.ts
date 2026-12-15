import { DEFAULT_LEGAL_URLS } from "./config/siteConfig";

export interface WebspacePublisherSettings {
	buildPathMode: "vault-default" | "custom";
	vaultBuildPath: string;
	customBuildPath: string;
	defaultTemplateDir: string;
	defaultLegalUrls: { impressum: string; datenschutz: string };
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
};
