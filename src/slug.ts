import { CollisionError } from "./errors";

/**
 * Deterministic slug normalization:
 * NFC, lowercase, German umlauts, whitespace and non-alphanumerics to "-",
 * collapse runs, trim edges. Empty result must be treated as an error.
 */
export function slugify(input: string): string {
	let s = input.normalize("NFC").toLowerCase();
	s = s
		.replace(/ä/g, "ae")
		.replace(/ö/g, "oe")
		.replace(/ü/g, "ue")
		.replace(/ß/g, "ss");
	s = s.replace(/\s+/g, "-");
	s = s.replace(/[^a-z0-9-]/g, "-");
	s = s.replace(/-{2,}/g, "-");
	s = s.replace(/^-+|-+$/g, "");
	return s;
}

/**
 * Assign slugs to labeled entries; abort with all colliding labels listed
 * (no automatic suffixing), per plan section 5.2.
 */
export function assignSlugs<T>(
	entries: Array<{ key: T; label: string }>,
): Map<T, string> {
	const result = new Map<T, string>();
	const bySlug = new Map<string, T>();
	const problems: string[] = [];
	for (const entry of entries) {
		const slug = slugify(entry.label);
		if (!slug) {
			problems.push(
				`"${entry.label}" erzeugt einen leeren Slug (leeres Ergebnis ist ein Fehler)`,
			);
			continue;
		}
		const existing = bySlug.get(slug);
		if (existing !== undefined) {
			problems.push(
				`Slug-Kollision "${slug}": "${entry.label}" kollidiert mit bereits vergebenem Slug`,
			);
			continue;
		}
		bySlug.set(slug, entry.key);
		result.set(entry.key, slug);
	}
	if (problems.length > 0) {
		throw new CollisionError(
			`Slug-Kollisionen nach Normalisierung - Export abgebrochen (keine automatische Suffix-Vergabe):\n${problems.join(
				"\n",
			)}`,
		);
	}
	return result;
}
