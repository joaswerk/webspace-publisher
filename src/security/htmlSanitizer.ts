/**
 * Conservative allowlist-oriented sanitization of rendered content
 * (plan section 5.8): removes script elements, event handler attributes,
 * javascript: URLs and unsafe embeds. Raw HTML in Markdown is treated as
 * untrusted even after Obsidian rendering.
 */
export function sanitizeHtml(html: string): string {
	let out = html;
	out = out.replace(/<script\b[\s\S]*?<\/script\s*>/gi, "");
	out = out.replace(/<script\b[^>]*\/?>/gi, "");
	out = out.replace(/<(iframe|object|embed|base|form)\b[\s\S]*?<\/\1\s*>/gi, "");
	out = out.replace(/<(iframe|object|embed|base|form)\b[^>]*\/?>/gi, "");
	out = out.replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, "");
	out = out.replace(/\son[a-z]+\s*=\s*'[^']*'/gi, "");
	out = out.replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, "");
	out = out.replace(
		/(href|src|action|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]*)/gi,
		'$1="#"',
	);
	out = out.replace(
		/(href|src|action|xlink:href)\s*=\s*("\s*data:text\/html[^"]*"|'\s*data:text\/html[^']*')/gi,
		'$1="#"',
	);
	return out;
}

/**
 * Sanitize an SVG document that is published as a file (plan section 5.8:
 * dangerous SVG content is removed). Scripts, foreignObject, event handlers,
 * javascript:/data:text/html URLs and CSS @import are dropped.
 */
export function sanitizeSvg(svg: string): string {
	let out = sanitizeHtml(svg);
	out = out.replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, "");
	out = out.replace(/<foreignObject\b[^>]*\/>/gi, "");
	out = out.replace(/@import\s+[^;]+;?/gi, "");
	return out;
}
