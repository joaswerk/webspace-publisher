export function escapeHtml(s: string): string {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export function escapeAttr(s: string): string {
	return escapeHtml(s);
}

export function percentEncodePathSegment(s: string): string {
	return encodeURIComponent(s);
}

export function stripTags(html: string): string {
	return html.replace(/<[^>]*>/g, "");
}

export function wordCount(text: string): number {
	const m = text.trim().match(/\S+/g);
	return m ? m.length : 0;
}

export function readingMinutes(text: string): number {
	return Math.max(1, Math.round(wordCount(text) / 200));
}
