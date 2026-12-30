/**
 * Private comments in a note: Obsidian's `%%…%%` and HTML's `<!-- … -->`.
 * They are removed before anything else looks at the text (description, assets,
 * rendering). Code blocks and inline code are left alone.
 */
export interface StrippedComments {
	/** Text without the comments that are certain. This is what gets rendered. */
	text: string;
	/**
	 * Like `text`, but additionally without passages that MAY be a comment (never closed,
	 * or closed only in a later paragraph). Used where a mistake would publish something
	 * private: the page description and the list of files to export.
	 */
	cautious: string;
	/** True if there is a passage of which it is unclear whether it is a comment. */
	unclear: boolean;
}

const HTML_COMMENT_RE = /<!--(?:-?>|[\s\S]*?(?:-->|--!>))/g;

/** Removes HTML comments from rendered HTML (code samples are escaped there, so they stay). */
export function stripHtmlComments(html: string): string {
	return html.replace(HTML_COMMENT_RE, "");
}

/** Index after the fenced code block that starts in the line at `lineStart`, or -1 if there is none. */
function fencedBlockEnd(source: string, lineStart: number): number {
	const open = /^[ \t>]*(`{3,}|~{3,})[^\n]*/.exec(source.slice(lineStart));
	if (!open || (open[1][0] === "`" && open[0].slice(open[0].indexOf(open[1]) + open[1].length).includes("`"))) {
		return -1;
	}
	let pos = source.indexOf("\n", lineStart);
	while (pos !== -1) {
		const next = source.indexOf("\n", pos + 1);
		const line = source.slice(pos + 1, next === -1 ? source.length : next);
		const m = /^[ \t>]*(`{3,}|~{3,})[ \t]*$/.exec(line);
		if (m && m[1][0] === open[1][0] && m[1].length >= open[1].length) {
			return next === -1 ? source.length : next;
		}
		pos = next;
	}
	return source.length;
}

/** Index after the inline code that starts at `at`, or after the backticks if it is not closed. */
function inlineCodeEnd(source: string, at: number): number {
	const ticks = (/^`+/.exec(source.slice(at)) as RegExpExecArray)[0].length;
	const paragraphEnd = blankLineAfter(source, at);
	for (const m of source.slice(at + ticks, paragraphEnd).matchAll(/`+/g)) {
		if (m[0].length === ticks) {
			return at + ticks + (m.index as number) + ticks;
		}
	}
	return at + ticks;
}

function blankLineAfter(source: string, at: number): number {
	const m = /\n[ \t]*\n/.exec(source.slice(at));
	return m ? at + m.index : source.length;
}

/**
 * Where the text goes on after a removed comment. A comment that filled whole lines takes its line
 * break and following blank lines with it, so it does not leave an extra gap on the page.
 */
function skipAfterRemoval(out: string, source: string, end: number): number {
	const ownLine = out === "" || out.endsWith("\n");
	const rest = /^[ \t]*(\n|$)/.exec(source.slice(end));
	if (!ownLine || !rest) {
		return end;
	}
	let pos = end + rest[0].length;
	if (out === "" || /\n[ \t]*\n$/.test(out)) {
		const blank = /^(?:[ \t]*\n)+/.exec(source.slice(pos));
		pos += blank ? blank[0].length : 0;
	}
	return pos;
}

export function stripComments(source: string): StrippedComments {
	let text = "";
	let cautious = "";
	let unclear = false;
	/** Up to here `cautious` leaves everything out. */
	let hiddenUntil = 0;
	let i = 0;
	const copy = (end: number): void => {
		text += source.slice(i, end);
		if (end > hiddenUntil) {
			cautious += source.slice(Math.max(i, hiddenUntil), end);
		}
		i = end;
	};
	const remove = (end: number): void => {
		i = skipAfterRemoval(text, source, end);
	};
	while (i < source.length) {
		const lineStart = i === 0 || source[i - 1] === "\n";
		if (lineStart) {
			const end = fencedBlockEnd(source, i);
			if (end !== -1) {
				copy(end);
				continue;
			}
		}
		const c = source[i];
		if (c === "\\") {
			copy(Math.min(i + 2, source.length));
		} else if (c === "`") {
			copy(inlineCodeEnd(source, i));
		} else if (source.startsWith("%%", i) || source.startsWith("<!--", i)) {
			const marker = c === "%" ? "%%" : "-->";
			const width = c === "%" ? 2 : 4;
			const found = source.indexOf(marker, i + 2);
			const close = found === -1 ? -1 : found + marker.length;
			const before = source.slice(source.lastIndexOf("\n", i - 1) + 1, i);
			const opensLine = i === 0 || /^[ \t>]*$/.test(before);
			if (close !== -1 && (opensLine || close <= blankLineAfter(source, i))) {
				remove(close);
			} else {
				if (close !== -1 || opensLine) {
					unclear = true;
					hiddenUntil = Math.max(hiddenUntil, close === -1 ? source.length : close);
				}
				// Not certain: the text stays as written, both markers included.
				copy(close === -1 ? i + width : close);
			}
		} else {
			copy(i + 1);
		}
	}
	return { text, cautious, unclear };
}
