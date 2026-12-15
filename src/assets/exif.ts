/**
 * Removes GPS/EXIF metadata from images before publication (plan section 5.5).
 * Supported: JPEG (APP1 "Exif" segments and APP1 "XMP" are dropped).
 * PNG has no EXIF in standard form; other formats are returned unchanged and
 * the caller warns.
 */
export interface ExifResult {
	bytes: Uint8Array;
	stripped: boolean;
	strippable: boolean;
}

export function stripExif(bytes: Uint8Array, fileName: string): ExifResult {
	if (isJpeg(bytes)) {
		return stripJpegPrivacySegments(bytes);
	}
	if (/\.jpe?g$/i.test(fileName)) {
		return { bytes, stripped: false, strippable: false };
	}
	return { bytes, stripped: false, strippable: true };
}

function isJpeg(b: Uint8Array): boolean {
	return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

function stripJpegPrivacySegments(b: Uint8Array): ExifResult {
	const parts: Uint8Array[] = [];
	let i = 2;
	let stripped = false;
	parts.push(b.subarray(0, 2));
	while (i + 3 < b.length) {
		if (b[i] !== 0xff) {
			parts.push(b.subarray(i));
			return { bytes: concat(parts), stripped, strippable: true };
		}
		const marker = b[i + 1];
		if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
			parts.push(b.subarray(i, i + 2));
			i += 2;
			continue;
		}
		if (marker === 0xda) {
			parts.push(b.subarray(i));
			return { bytes: concat(parts), stripped, strippable: true };
		}
		const len = (b[i + 2] << 8) | b[i + 3];
		const isApp1 = marker === 0xe1;
		if (isApp1 && len >= 2) {
			stripped = true;
			i += 2 + len;
			continue;
		}
		if (len < 2) {
			parts.push(b.subarray(i));
			return { bytes: concat(parts), stripped, strippable: true };
		}
		parts.push(b.subarray(i, i + 2 + len));
		i += 2 + len;
	}
	parts.push(b.subarray(Math.min(i, b.length)));
	return { bytes: concat(parts), stripped, strippable: true };
}

function concat(parts: Uint8Array[]): Uint8Array {
	const total = parts.reduce((n, p) => n + p.length, 0);
	const out = new Uint8Array(total);
	let off = 0;
	for (const p of parts) {
		out.set(p, off);
		off += p.length;
	}
	return out;
}
