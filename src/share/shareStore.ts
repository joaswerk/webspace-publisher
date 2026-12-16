import { ShareDataError } from "../errors";

/** The subset of Obsidian's DataAdapter that the share store needs (also implemented in tests). */
export interface ShareFileAdapter {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	remove(path: string): Promise<void>;
	mkdir(path: string): Promise<void>;
	list(path: string): Promise<{ files: string[]; folders: string[] }>;
}

/** Storage of one JSON document per share (plan section 7: no shared index file). */
export interface ShareStore {
	/** Ids of all share documents. */
	list(): Promise<string[]>;
	read(id: string): Promise<string | null>;
	/** Atomic best effort: temp file, verification, replace. */
	write(id: string, content: string): Promise<void>;
	/** Keep a copy of an unreadable document; returns the backup path. The original stays untouched. */
	backupCorrupt(id: string, raw: string, stamp: string): Promise<string>;
}

const ID_RE = /^[a-f0-9]{16}$/;

export class AdapterShareStore implements ShareStore {
	constructor(
		private readonly adapter: ShareFileAdapter,
		/** Directory inside the plugin data area, e.g. ".obsidian/plugins/webspace-publisher/shares". */
		private readonly dir: string,
	) {}

	private file(id: string): string {
		if (!ID_RE.test(id)) {
			throw new ShareDataError(`Ungültige Share-ID "${id}".`);
		}
		return `${this.dir}/${id}.json`;
	}

	private async ensureDir(): Promise<void> {
		const parts = this.dir.split("/").filter(Boolean);
		let current = "";
		for (const part of parts) {
			current = current ? `${current}/${part}` : part;
			if (!(await this.adapter.exists(current))) {
				await this.adapter.mkdir(current);
			}
		}
	}

	async list(): Promise<string[]> {
		if (!(await this.adapter.exists(this.dir))) {
			return [];
		}
		const { files } = await this.adapter.list(this.dir);
		const ids: string[] = [];
		for (const f of files) {
			const name = f.split("/").pop() as string;
			const m = name.match(/^([a-f0-9]{16})\.json$/);
			if (m) {
				ids.push(m[1]);
			}
		}
		return ids.sort();
	}

	async read(id: string): Promise<string | null> {
		const path = this.file(id);
		if (!(await this.adapter.exists(path))) {
			return null;
		}
		return this.adapter.read(path);
	}

	async write(id: string, content: string): Promise<void> {
		const path = this.file(id);
		await this.ensureDir();
		const tmp = `${path}.tmp`;
		await this.adapter.write(tmp, content);
		const check = await this.adapter.read(tmp);
		if (check !== content) {
			await this.adapter.remove(tmp);
			throw new ShareDataError(
				`Share-Metadaten konnten nicht sicher geschrieben werden (Prüflesen von "${tmp}" weicht ab). Der bisherige Stand bleibt erhalten.`,
			);
		}
		try {
			await this.adapter.rename(tmp, path);
		} catch {
			// Some adapters refuse to rename over an existing file.
			if (await this.adapter.exists(path)) {
				await this.adapter.remove(path);
			}
			await this.adapter.rename(tmp, path);
		}
	}

	async backupCorrupt(id: string, raw: string, stamp: string): Promise<string> {
		const path = `${this.file(id)}.corrupt-${stamp.replace(/[^0-9A-Za-z]/g, "")}`;
		await this.ensureDir();
		await this.adapter.write(path, raw);
		return path;
	}
}
