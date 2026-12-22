// Generated from anvil-kit 1.16.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Windows: a block whose `show:` line links to another note's block, such as
 * `show: "[[The Reach#The whole history]]"`, to draw it there without copying it.
 * Every Anvil plugin with windows reads the line the same way, and keeps it pointing
 * at its note when that note is renamed or moved, which Obsidian doesn't do for links
 * inside code blocks (`keepShowLinks`, in keep-show-links.ts). Plain code.
 */

/** What a `show:` line names: a note, and which of its blocks. */
export interface ShowLink {
	/** The note, as the link names it, without brackets; empty for the window's own note. */
	note: string;
	/** After the #: which block, in the plugin's own terms; empty for its first. */
	part: string;
}

const SHOW_LINE = /^(\s*)show\s*:(.*)$/i;

/** Whether a line is a `show:` line. */
export const isShowLine = (line: string): boolean => SHOW_LINE.test(line);

/**
 * A `show:` value read: "[[The Reach#The whole history]]", with or without its quotes
 * and brackets, an alias after a | left out.
 */
export function readShowValue(value: string): ShowLink {
	let text = value.trim().replace(/^["']|["']$/g, "").trim();
	text = text.replace(/^!?\[\[/, "").replace(/\]\]$/, "");
	const bar = text.indexOf("|");
	if (bar >= 0) text = text.slice(0, bar);
	const hash = text.indexOf("#");
	return {
		note: (hash >= 0 ? text.slice(0, hash) : text).trim(),
		part: hash >= 0 ? text.slice(hash + 1).trim() : "",
	};
}

/** A block's `show:` line, read; null when it has none, so it isn't a window. */
export function readShowLink(source: string): ShowLink | null {
	const line = source.split("\n").find(isShowLine);
	if (line === undefined) return null;
	return readShowValue(line.slice(line.indexOf(":") + 1));
}

/** The `show:` value with its note replaced, and its part, alias, brackets and quotes kept. */
function withNote(value: string, note: string): string {
	return value.replace(/^(\s*["']?\s*!?(?:\[\[)?)([^#|\]"']*)/, (_all, before: string) => before + note);
}

/**
 * A note's text with the `show:` links of its windows changed: `rename` gets each
 * link's note and returns what to write instead, or null to leave it. Only a block's
 * own `show:` line counts, not one indented further in, such as a line of text in a
 * layout block. Null when nothing changed.
 */
export function renameShowLinks(text: string, languages: readonly string[], rename: (note: string) => string | null): string | null {
	const lines = text.split("\n");
	const wanted = new Set(languages.map((l) => l.toLowerCase()));
	let changed = false;
	for (let i = 0; i < lines.length; i++) {
		const open = /^(\s*)(`{3,}|~{3,})\s*([\w-]+)?\s*$/.exec(lines[i]);
		if (!open) continue;
		const marker = open[2];
		const close = new RegExp(`^\\s*${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
		let end = i + 1;
		while (end < lines.length && !close.test(lines[end])) end++;
		if (wanted.has((open[3] ?? "").toLowerCase())) {
			// The block's own lines sit at its shallowest indent.
			const body = lines.slice(i + 1, end).filter((l) => l.trim());
			const top = Math.min(...body.map((l) => l.length - l.trimStart().length));
			for (let j = i + 1; j < end; j++) {
				const show = SHOW_LINE.exec(lines[j]);
				if (!show || show[1].length !== top) continue;
				const { note } = readShowValue(show[2]);
				if (!note) continue;
				const to = rename(note);
				if (to === null || to === note) continue;
				const colon = lines[j].indexOf(":");
				lines[j] = lines[j].slice(0, colon + 1) + withNote(lines[j].slice(colon + 1), to);
				changed = true;
			}
		}
		i = end;
	}
	return changed ? lines.join("\n") : null;
}

/** Whether a link's note named the file that was at a path: by its path or its name, with or without .md. */
export function linkNamedPath(note: string, path: string): boolean {
	const link = note.replace(/\.md$/i, "").toLowerCase();
	const was = path.replace(/\.md$/i, "").toLowerCase();
	return was === link || was.endsWith(`/${link}`);
}
