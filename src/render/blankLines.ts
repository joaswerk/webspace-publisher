/**
 * Extra blank lines in a note become extra vertical space on the page.
 *
 * Markdown (and Obsidian's reading view) merge any number of blank lines into one
 * paragraph break. Rule agreed with the site owner: the first blank line is the
 * normal paragraph gap, every further blank line adds one line of height
 * (a `div.aip-gap` spacer). Nothing changes inside fenced code blocks, inside
 * lists, block quotes/callouts or tables that simply continue across the blank
 * lines, and a run of blank lines at the very start or end is ignored.
 */
export const GAP_HTML = `<div class="aip-gap" aria-hidden="true"></div>`;
export const GAP_CSS = `.aip-gap{height:1.5em}`;

type Kind = "list" | "quote" | "table" | "other";

function kindOf(line: string): Kind {
	if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) {
		return "list";
	}
	if (/^\s*>/.test(line)) {
		return "quote";
	}
	if (/^\s*\|.*\|\s*$/.test(line)) {
		return "table";
	}
	return "other";
}

function isBlank(line: string): boolean {
	return line.trim() === "";
}

export function preserveBlankLines(source: string): string {
	const lines = source.split("\n");
	const out: string[] = [];
	let fence: string | null = null;
	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		const fenceMatch = line.match(/^\s*(```|~~~)/);
		if (fenceMatch) {
			if (fence === null) {
				fence = fenceMatch[1];
			} else if (fence === fenceMatch[1]) {
				fence = null;
			}
			out.push(line);
			i++;
			continue;
		}
		if (fence !== null || !isBlank(line)) {
			out.push(line);
			i++;
			continue;
		}
		let j = i;
		while (j < lines.length && isBlank(lines[j])) {
			j++;
		}
		const run = j - i;
		const before = out.length > 0 ? out[out.length - 1] : null;
		const after = j < lines.length ? lines[j] : null;
		const extra = run - 1;
		const continues =
			before !== null && after !== null && kindOf(before) !== "other" && kindOf(before) === kindOf(after);
		if (extra > 0 && before !== null && after !== null && !continues) {
			out.push("");
			for (let k = 0; k < extra; k++) {
				out.push(GAP_HTML, "");
			}
		} else {
			for (let k = 0; k < run; k++) {
				out.push("");
			}
		}
		i = j;
	}
	return out.join("\n");
}
