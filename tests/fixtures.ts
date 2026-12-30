import assert from "node:assert/strict";
import type { SourceIO, TargetIO } from "../src/export/siteBuilder";

/** Binary fixtures for image tests (CRCs are not verified by the code under test). */

function u32be(n: number): number[] {
	return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

export function pngChunk(type: string, data: number[] = []): number[] {
	return [
		...u32be(data.length),
		...[...type].map((c) => c.charCodeAt(0)),
		...data,
		0,
		0,
		0,
		0,
	];
}

/** Minimal structurally valid PNG; `extra` chunks are inserted before IDAT. */
export function minimalPng(extra: number[][] = []): Uint8Array {
	return new Uint8Array([
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
		...pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
		...extra.flat(),
		...pngChunk("IDAT", [1, 2, 3]),
		...pngChunk("IEND"),
	]);
}

function u32le(n: number): number[] {
	return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
}

export function riffChunk(fourcc: string, data: number[]): number[] {
	const pad = data.length % 2 === 1 ? [0] : [];
	return [...[...fourcc].map((c) => c.charCodeAt(0)), ...u32le(data.length), ...data, ...pad];
}

/** Minimal WebP (VP8X + VP8 + optional EXIF/XMP chunks). */
export function minimalWebp(withMetadata: boolean): Uint8Array {
	const vp8xFlags = withMetadata ? 0x0c : 0x00;
	const chunks = [
		...riffChunk("VP8X", [vp8xFlags, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
		...riffChunk("VP8 ", [9, 8, 7]),
		...(withMetadata ? riffChunk("EXIF", [71, 80, 83, 45, 68, 65, 84, 65]) : []),
		...(withMetadata ? riffChunk("XMP ", [60, 120, 62]) : []),
	];
	return new Uint8Array([
		0x52, 0x49, 0x46, 0x46,
		...u32le(chunks.length + 4),
		0x57, 0x45, 0x42, 0x50,
		...chunks,
	]);
}

export class MemIO implements SourceIO {
	files = new Map<string, string | Uint8Array>();

	async readText(p: string): Promise<string | null> {
		const v = this.files.get(p);
		return typeof v === "string" ? v : null;
	}

	async readBinary(p: string): Promise<Uint8Array | null> {
		const v = this.files.get(p);
		if (v instanceof Uint8Array) {
			return v;
		}
		if (typeof v === "string") {
			return new TextEncoder().encode(v);
		}
		return null;
	}
}

/** Export target in memory; kept separate from the source "vault". */
export class MemTarget implements TargetIO {
	files = new Map<string, string | Uint8Array>();

	async writeText(p: string, c: string): Promise<void> {
		this.files.set(p, c);
	}

	async writeBinary(p: string, c: Uint8Array): Promise<void> {
		this.files.set(p, c);
	}

	async ensureDir(): Promise<void> {}

	async readText(p: string): Promise<string | null> {
		const v = this.files.get(p);
		return typeof v === "string" ? v : null;
	}

	async remove(p: string): Promise<void> {
		this.files.delete(p);
	}

	text(p: string): string {
		const v = this.files.get(p);
		assert.equal(typeof v, "string", `Datei fehlt im Export: ${p}`);
		return v as string;
	}
}

export const yaml = (raw: string): Record<string, unknown> => {
	const out: Record<string, unknown> = {};
	for (const line of raw.split("\n")) {
		const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
		if (!m) {
			continue;
		}
		let v: unknown = m[2].trim().replace(/^["']|["']$/g, "");
		if (v === "true") {
			v = true;
		} else if (v === "false") {
			v = false;
		} else if (v !== "" && !Number.isNaN(Number(v))) {
			v = Number(v);
		}
		out[m[1]] = v;
	}
	return out;
};

