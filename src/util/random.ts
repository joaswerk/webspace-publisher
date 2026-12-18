/**
 * Cryptographically secure random integer in [0, max) via the Web Crypto API
 * (available on desktop and mobile). Rejection sampling avoids modulo bias.
 */
export function secureRandomInt(max: number): number {
	if (!Number.isInteger(max) || max <= 0 || max > 0x100000000) {
		throw new RangeError(`max muss eine ganze Zahl zwischen 1 und 2^32 sein, war ${max}`);
	}
	const limit = Math.floor(0x100000000 / max) * max;
	const buf = new Uint32Array(1);
	for (;;) {
		globalThis.crypto.getRandomValues(buf);
		if (buf[0] < limit) {
			return buf[0] % max;
		}
	}
}

/** `bytes` random bytes as lowercase hex (Web Crypto). */
export function randomHex(bytes: number): string {
	const buf = new Uint8Array(bytes);
	crypto.getRandomValues(buf);
	return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}
