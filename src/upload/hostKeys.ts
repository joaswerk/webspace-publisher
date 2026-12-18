import { sha256Bytes } from "../util/sha256";

/** One public host key as printed by `ssh-keyscan` (a line of a known_hosts file). */
export interface HostKeyEntry {
	/** The complete known_hosts line, e.g. "[host]:2222 ssh-ed25519 AAAA…". */
	line: string;
	type: string;
	/** "SHA256:…" as shown by OpenSSH and the KAS. */
	fingerprint: string;
}

export interface PinnedHost {
	entries: HostKeyEntry[];
	pinnedAt: string;
}

export function hostKeyId(host: string, port: number): string {
	return `${host.toLowerCase()}:${port}`;
}

function base64ToBytes(b64: string): Uint8Array {
	const bin = atob(b64);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
}

function bytesToBase64(bytes: Uint8Array): string {
	let bin = "";
	for (const b of bytes) {
		bin += String.fromCharCode(b);
	}
	return btoa(bin);
}

/** OpenSSH fingerprint: "SHA256:" + base64 (without padding) of the SHA-256 of the key blob. */
export function fingerprintOf(keyBase64: string): string {
	return `SHA256:${bytesToBase64(sha256Bytes(base64ToBytes(keyBase64))).replace(/=+$/, "")}`;
}

/** Parses ssh-keyscan output; comment lines and anything unparseable are ignored. */
export function parseKeyscan(output: string): HostKeyEntry[] {
	const entries: HostKeyEntry[] = [];
	for (const raw of output.split("\n")) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) {
			continue;
		}
		const parts = line.split(/\s+/);
		if (parts.length < 3 || !/^[A-Za-z0-9@._-]+$/.test(parts[1]) || !/^[A-Za-z0-9+/=]+$/.test(parts[2])) {
			continue;
		}
		try {
			entries.push({ line: `${parts[0]} ${parts[1]} ${parts[2]}`, type: parts[1], fingerprint: fingerprintOf(parts[2]) });
		} catch {
			/* not valid base64: skip */
		}
	}
	return entries;
}

/** Content of the temporary known_hosts file that holds only the pinned keys. */
export function knownHostsContent(pinned: PinnedHost): string {
	return `${pinned.entries.map((e) => e.line).join("\n")}\n`;
}

export function isPinnedHost(v: unknown): v is PinnedHost {
	if (!v || typeof v !== "object") {
		return false;
	}
	const p = v as PinnedHost;
	return (
		Array.isArray(p.entries) &&
		p.entries.length > 0 &&
		p.entries.every((e) => e && typeof e.line === "string" && typeof e.fingerprint === "string" && typeof e.type === "string")
	);
}
