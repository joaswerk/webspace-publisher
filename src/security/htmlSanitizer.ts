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
