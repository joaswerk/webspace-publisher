import { ShareDataError, ValidationError } from "../errors";
import { slugify } from "../slug";
import { secureRandomInt } from "../util/random";
import { sha256Hex } from "../util/sha256";
import { ShareStore } from "./shareStore";

/**
 * Token alphabet: 32 characters without look-alikes (no 0/o/1/l/i).
 * 20 characters = 100 bits of entropy; the plan demands at least 16 random characters.
 */
export const TOKEN_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const TOKEN_LENGTH = 20;
export const MIN_TOKEN_LENGTH = 16;

/**
 * How the share folder is named:
 * - "token": random, unguessable (default, the link is the secret)
 * - "filename": derived from the note name - readable, but GUESSABLE
 */
export type ShareNaming = "token" | "filename";

export interface ShareRecord {
	formatVersion: 1;
	/** Stable id derived from the note path (not secret, not the token). */
	id: string;
	notePath: string;
	/** Folder name below s/: the random token, or the note-name slug in filename mode. */
	token: string;
	/** Absent in older records = "token". */
	naming?: ShareNaming;
	url: string;
	createdAt: string;
	updatedAt: string;
	/** Optional marker/check date (YYYY-MM-DD or ISO timestamp); never triggers deletion. */
	expiresAt?: string;
	targetProfile: string;
}

export interface CorruptShare {
	id: string;
	reason: string;
	backupPath: string;
}

export type ExpiryStatus = "none" | "active" | "expired" | "invalid";

export interface ShareManagerOptions {
	/** Random integer in [0, max); defaults to the Web Crypto CSPRNG. */
	randomInt?: (max: number) => number;
	now?: () => Date;
}

export function shareIdFor(notePath: string): string {
	return sha256Hex(notePath).slice(0, 16);
}

/** Folder name for filename mode: slug of the note name (without extension). */
export function filenameShareName(notePath: string): string {
	const base = notePath.split("/").pop() ?? "";
	return slugify(base.replace(/\.md$/i, ""));
}

const FILENAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function shareUrlFor(publicBaseUrl: string, token: string): string {
	const base = publicBaseUrl.endsWith("/") ? publicBaseUrl : `${publicBaseUrl}/`;
	return `${base}s/${token}/index.html`;
}

export function expiryStatus(record: ShareRecord, now: Date): ExpiryStatus {
	const e = record.expiresAt?.trim();
	if (!e) {
		return "none";
	}
	if (/^\d{4}-\d{2}-\d{2}$/.test(e)) {
		if (Number.isNaN(Date.parse(`${e}T00:00:00Z`))) {
			return "invalid";
		}
		// The share is valid through the whole marked day (UTC).
		return now.toISOString().slice(0, 10) > e ? "expired" : "active";
	}
	const t = Date.parse(e);
	if (Number.isNaN(t)) {
		return "invalid";
	}
	return t < now.getTime() ? "expired" : "active";
}

export function parseShareRecord(raw: string, expectedId: string): ShareRecord {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch (e) {
		throw new ShareDataError(`JSON nicht lesbar: ${String(e)}`);
	}
	if (!data || typeof data !== "object") {
		throw new ShareDataError("Kein JSON-Objekt.");
	}
	const d = data as Record<string, unknown>;
	const str = (k: string): string => {
		const v = d[k];
		if (typeof v !== "string" || !v) {
			throw new ShareDataError(`Feld "${k}" fehlt oder ist leer.`);
		}
		return v;
	};
	if (d.formatVersion !== 1) {
		throw new ShareDataError(`Unbekannte formatVersion "${String(d.formatVersion)}".`);
	}
	const token = str("token");
	const namingRaw = d.naming;
	if (namingRaw !== undefined && namingRaw !== "token" && namingRaw !== "filename") {
		throw new ShareDataError(`Unbekanntes Namensschema "${String(namingRaw)}".`);
	}
	const naming: ShareNaming = namingRaw === "filename" ? "filename" : "token";
	if (naming === "token" && !/^[a-z0-9]{16,64}$/.test(token)) {
		throw new ShareDataError("Token hat ein ungültiges Format oder ist kürzer als 16 Zeichen.");
	}
	if (naming === "filename" && (token.length > 100 || !FILENAME_RE.test(token))) {
		throw new ShareDataError("Der Dateiname des Shares hat ein ungültiges Format.");
	}
	const id = str("id");
	if (id !== expectedId) {
		throw new ShareDataError(`Share-ID "${id}" passt nicht zum Dateinamen "${expectedId}".`);
	}
	const expires = d.expiresAt;
	if (expires !== undefined && typeof expires !== "string") {
		throw new ShareDataError('Feld "expiresAt" muss Text sein.');
	}
	return {
		formatVersion: 1,
		id,
		notePath: str("notePath"),
		token,
		naming,
		url: str("url"),
		createdAt: str("createdAt"),
		updatedAt: str("updatedAt"),
		expiresAt: expires === "" ? undefined : expires,
		targetProfile: typeof d.targetProfile === "string" ? d.targetProfile : "",
	};
}

export class ShareManager {
	private readonly rand: (max: number) => number;
	private readonly now: () => Date;

	constructor(
		private readonly store: ShareStore,
		options: ShareManagerOptions = {},
	) {
		this.rand = options.randomInt ?? secureRandomInt;
		this.now = options.now ?? (() => new Date());
	}

	generateToken(): string {
		let t = "";
		for (let i = 0; i < TOKEN_LENGTH; i++) {
			t += TOKEN_ALPHABET[this.rand(TOKEN_ALPHABET.length)];
		}
		return t;
	}

	/** Reads every share document; unreadable ones are backed up and reported, never dropped silently. */
	async listAll(): Promise<{ records: ShareRecord[]; corrupt: CorruptShare[] }> {
		const records: ShareRecord[] = [];
		const corrupt: CorruptShare[] = [];
		for (const id of await this.store.list()) {
			const raw = (await this.store.read(id)) ?? "";
			try {
				records.push(parseShareRecord(raw, id));
			} catch (e) {
				const backupPath = await this.store.backupCorrupt(id, raw, this.now().toISOString());
				corrupt.push({
					id,
					reason: e instanceof Error ? e.message : String(e),
					backupPath,
				});
			}
		}
		return { records, corrupt };
	}

	/**
	 * Returns the record for a note: the existing one (token stays stable, URL and
	 * expiry are refreshed) or a new one. Nothing is persisted; call `save` after
	 * the export succeeded.
	 */
	async prepare(
		notePath: string,
		options: {
			publicBaseUrl: string;
			profile: string;
			expiresAt?: string;
			naming?: ShareNaming;
		},
	): Promise<{ record: ShareRecord; isNew: boolean; previous?: ShareRecord }> {
		const naming: ShareNaming = options.naming ?? "token";
		if (!options.publicBaseUrl.trim()) {
			throw new ValidationError(
				"Kein Share-Ziel konfiguriert: Bitte in den Plugin-Einstellungen die öffentliche Basis-URL des Share-Ziels eintragen.",
			);
		}
		const id = shareIdFor(notePath);
		const nowIso = this.now().toISOString();
		const raw = await this.store.read(id);
		if (raw !== null) {
			let existing: ShareRecord;
			try {
				existing = parseShareRecord(raw, id);
			} catch (e) {
				const backup = await this.store.backupCorrupt(id, raw, nowIso);
				throw new ShareDataError(
					`Die Share-Metadaten zu "${notePath}" sind beschädigt (${e instanceof Error ? e.message : String(e)}). ` +
						`Die Datei wurde nicht verändert; eine Kopie liegt unter "${backup}". ` +
						"Bitte prüfen und die Datei bei Bedarf selbst entfernen oder reparieren - es wird kein neuer Token vergeben.",
				);
			}
			if ((existing.naming ?? "token") !== naming) {
				// The naming scheme was changed: the share gets a new folder and URL.
				// The old exported folder stays on disk (export never deletes).
				const fresh = await this.newRecord(id, notePath, nowIso, options, naming);
				return { isNew: true, record: { ...fresh, createdAt: existing.createdAt }, previous: existing };
			}
			return {
				isNew: false,
				record: {
					...existing,
					notePath,
					url: shareUrlFor(options.publicBaseUrl, existing.token),
					updatedAt: nowIso,
					expiresAt: options.expiresAt,
					targetProfile: options.profile,
				},
			};
		}
		return { isNew: true, record: await this.newRecord(id, notePath, nowIso, options, naming) };
	}

	private async newRecord(
		id: string,
		notePath: string,
		nowIso: string,
		options: { publicBaseUrl: string; profile: string; expiresAt?: string },
		naming: ShareNaming,
	): Promise<ShareRecord> {
		const { records } = await this.listAll();
		const others = records.filter((r) => r.id !== id);
		const used = new Set(others.map((r) => r.token));
		let token: string;
		if (naming === "filename") {
			token = filenameShareName(notePath);
			if (!token) {
				throw new ValidationError(
					`Aus dem Notiznamen "${notePath}" lässt sich kein Dateiname für den Share ableiten. Bitte die Notiz umbenennen oder das Namensschema "Token" verwenden.`,
				);
			}
			const clash = others.find((r) => r.token === token);
			if (clash) {
				throw new ValidationError(
					`Der Share-Name "${token}" ist bereits von "${clash.notePath}" belegt. Bitte eine der Notizen umbenennen oder das Namensschema "Token" verwenden. Es wird kein Suffix automatisch angehängt.`,
				);
			}
		} else {
			token = this.generateToken();
			while (used.has(token)) {
				token = this.generateToken();
			}
		}
		return {
			formatVersion: 1,
			id,
			notePath,
			token,
			naming,
			url: shareUrlFor(options.publicBaseUrl, token),
			createdAt: nowIso,
			updatedAt: nowIso,
			expiresAt: options.expiresAt,
			targetProfile: options.profile,
		};
	}

	async save(record: ShareRecord): Promise<void> {
		await this.store.write(record.id, `${JSON.stringify(record, null, 2)}\n`);
	}

	async expired(): Promise<ShareRecord[]> {
		const { records } = await this.listAll();
		const now = this.now();
		return records.filter((r) => expiryStatus(r, now) === "expired");
	}
}
