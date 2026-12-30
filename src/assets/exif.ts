/**
 * Removes privacy-relevant metadata from images before publication
 * (plan section 5.5).
 *
 * Supported formats (detected by file signature, not by extension):
 * - JPEG: APP1 (Exif/XMP) and APP13 (Photoshop/IPTC) segments are dropped.
 * - PNG: eXIf, tEXt, iTXt (incl. XMP), zTXt and tIME chunks are dropped.
 * - WebP: EXIF and XMP chunks are dropped, VP8X flags and RIFF size updated.
 * - GIF/BMP: no EXIF container; returned unchanged.
 *
 * Everything else (TIFF, AVIF, damaged files, extension/signature mismatch) is
 * reported as not strippable; the caller must not publish such files silently.
 */
export interface ExifResult {
	bytes: Uint8Array;
	stripped: boolean;
	strippable: boolean;
}

const NOT_STRIPPABLE = (bytes: Uint8Array): ExifResult => ({
	bytes,
	stripped: false,
	strippable: false,
});

export function stripExif(bytes: Uint8Array, fileName: string): ExifResult {
	if (isJpeg(bytes)) {
		return stripJpegPrivacySegments(bytes);
	}
	if (isPng(bytes)) {
		return stripPng(bytes);
	}
	if (isWebp(bytes)) {
		return stripWebp(bytes);
	}
	const ext = (fileName.split(".").pop() ?? "").toLowerCase();
	if (ext === "gif" && startsWithAscii(bytes, "GIF8")) {
		return { bytes, stripped: false, strippable: true };
	}
	if (ext === "bmp" && startsWithAscii(bytes, "BM")) {
		return { bytes, stripped: false, strippable: true };
	}
	// TIFF is itself an EXIF container; unknown/damaged data cannot be verified.
	return NOT_STRIPPABLE(bytes);
}

function startsWithAscii(b: Uint8Array, s: string): boolean {
	if (b.length < s.length) {
		return false;
	}
	for (let i = 0; i < s.length; i++) {
		if (b[i] !== s.charCodeAt(i)) {
			return false;
		}
	}
	return true;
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
		const isPrivacySegment = marker === 0xe1 || marker === 0xed;
		if (isPrivacySegment && len >= 2) {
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

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_DROP = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);

function isPng(b: Uint8Array): boolean {
	return b.length >= 8 && PNG_SIGNATURE.every((v, i) => b[i] === v);
}

function stripPng(b: Uint8Array): ExifResult {
	const parts: Uint8Array[] = [b.subarray(0, 8)];
	let i = 8;
	let stripped = false;
	let sawEnd = false;
	while (i + 12 <= b.length) {
		const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
		const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
		const total = 12 + len;
		if (i + total > b.length) {
			return NOT_STRIPPABLE(b);
		}
		if (PNG_DROP.has(type)) {
			stripped = true;
		} else {
			parts.push(b.subarray(i, i + total));
		}
		i += total;
		if (type === "IEND") {
			sawEnd = true;
			break;
		}
	}
	if (!sawEnd) {
		return NOT_STRIPPABLE(b);
	}
	// Anything after IEND is not part of the image; drop it (could hide data).
	if (i < b.length) {
		stripped = true;
	}
	return { bytes: stripped ? concat(parts) : b, stripped, strippable: true };
}

function isWebp(b: Uint8Array): boolean {
	return (
		b.length >= 12 &&
		startsWithAscii(b, "RIFF") &&
		b[8] === 0x57 &&
		b[9] === 0x45 &&
		b[10] === 0x42 &&
		b[11] === 0x50
	);
}

function stripWebp(b: Uint8Array): ExifResult {
	const riffSize = (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0;
	const end = Math.min(b.length, riffSize + 8);
	if (riffSize + 8 > b.length) {
		return NOT_STRIPPABLE(b);
	}
	const parts: Uint8Array[] = [];
	let i = 12;
	let stripped = false;
	while (i + 8 <= end) {
		const fourcc = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
		const size = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
		const padded = size + (size % 2);
		if (i + 8 + padded > end) {
			return NOT_STRIPPABLE(b);
		}
		if (fourcc === "EXIF" || fourcc === "XMP ") {
			stripped = true;
		} else if (fourcc === "VP8X" && size >= 1) {
			const chunk = b.slice(i, i + 8 + padded);
			chunk[8] &= ~0x0c; // clear EXIF (0x08) and XMP (0x04) flags
			parts.push(chunk);
		} else {
			parts.push(b.subarray(i, i + 8 + padded));
		}
		i += 8 + padded;
	}
	if (!stripped) {
		return { bytes: b, stripped: false, strippable: true };
	}
	const body = concat(parts);
	const out = new Uint8Array(12 + body.length);
	out.set(b.subarray(0, 12), 0);
	out.set(body, 12);
	const newSize = out.length - 8;
	out[4] = newSize & 0xff;
	out[5] = (newSize >> 8) & 0xff;
	out[6] = (newSize >> 16) & 0xff;
	out[7] = (newSize >>> 24) & 0xff;
	return { bytes: out, stripped: true, strippable: true };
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
