import { createHash, randomBytes } from "crypto";
import { ValidationError } from "../errors";

/**
 * Per-share metadata lives in its own JSON file in the plugin data area
 * (never a shared sync index; plan section 7). The token is generated
 * cryptographically secure (>= 16 random chars), stable per note across
 * re-exports and never derived from title or content.
 */
export interface ShareMetadata {
	notePath: string;
	token: string;
	url: string;
	createdAt: string;
	updatedAt: string;
	expiresAt?: string;
	targetProfile: string;
	publicBaseUrl: string;
	footerEnabled: boolean;
}

export interface ShareStorage {
	read(notePath: string): Promise<ShareMetadata | null>;
	write(meta: ShareMetadata): Promise<void>;
	list(): Promise<ShareMetadata[]>;
	remove(notePath: string): Promise<void>;
}

export function generateShareToken(): string {
	return randomBytes(16).toString("base64url");
}

export function shareIdFor(notePath: string): string {
	return createHash("sha256").update(notePath).digest("hex").slice(0, 16);
}

export interface ShareDeps {
	storage: ShareStorage;
	targetProfile: string;
	publicBaseUrl: string;
	footerEnabled: boolean;
	now?: () => Date;
}

/**
 * Returns the stable share metadata for a note, creating it on first use.
 * Re-exporting updates `updatedAt` but keeps token and URL.
 */
export async function getOrCreateShare(
	notePath: string,
	deps: ShareDeps,
): Promise<ShareMetadata> {
	if (!deps.publicBaseUrl) {
		throw new ValidationError(
			"Kein Share-Ziel konfiguriert. Bitte in den Plugin-Einstellungen unter 'Share-Ziel' eine öffentliche Basis-URL setzen (Option A: zentral in den Plugin-Einstellungen, nicht pro Notiz).",
		);
	}
	const now = (deps.now ?? (() => new Date()))().toISOString();
	const existing = await deps.storage.read(notePath);
	if (existing) {
		const updated: ShareMetadata = {
			...existing,
			updatedAt: now,
			targetProfile: deps.targetProfile,
			publicBaseUrl: deps.publicBaseUrl,
			footerEnabled: deps.footerEnabled,
			url: shareUrlFor(existing.token, deps.publicBaseUrl),
		};
		await deps.storage.write(updated);
		return updated;
	}
	const meta: ShareMetadata = {
		notePath,
		token: generateShareToken(),
		url: "",
		createdAt: now,
		updatedAt: now,
		targetProfile: deps.targetProfile,
		publicBaseUrl: deps.publicBaseUrl,
		footerEnabled: deps.footerEnabled,
	};
	meta.url = shareUrlFor(meta.token, deps.publicBaseUrl);
	await deps.storage.write(meta);
	return meta;
}

export function shareUrlFor(token: string, publicBaseUrl: string): string {
	const base = publicBaseUrl.endsWith("/")
		? publicBaseUrl
		: publicBaseUrl + "/";
	return `${base}s/${token}/`;
}

export interface ShareListItem {
	meta: ShareMetadata;
	expired: boolean;
}

/**
 * Lists shares with expiry status. `expires_at` is only a marker: nothing is
 * deleted automatically (plan section 7); deletion happens only after an
 * explicit confirmation in the UI.
 */
export async function listShares(
	storage: ShareStorage,
	now: () => Date = () => new Date(),
): Promise<ShareListItem[]> {
	const metas = await storage.list();
	return metas
		.map((meta) => ({
			meta,
			expired: !!meta.expiresAt && new Date(meta.expiresAt) < now(),
		}))
		.sort((a, b) => a.meta.notePath.localeCompare(b.meta.notePath));
}
