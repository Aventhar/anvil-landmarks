/**
 * Finding `anvil-landmarks` code blocks in a note's text, so a scene can be opened in
 * its own tab and found again when the note changes. Plain code, no Obsidian.
 *
 * Every fence is followed, whatever its language, so a scene shown as an example
 * inside another code block (a ````markdown block, say) isn't counted: Obsidian
 * doesn't draw it either.
 */

import { SCENE_BLOCK_LANGUAGE } from "./read";

export interface SceneFence {
	/** Which scene block in the note this is, from 0. */
	index: number;
	/** The line of the opening marker. */
	open: number;
	/** The line of the closing marker, or the line count when it's left unclosed. */
	close: number;
	/** The text between the markers. */
	source: string;
}

const OPEN = /^(\s*)(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;

/**
 * Whether a line closes a fence opened with `marker` at column `indent`: the same
 * character, at least as many, nothing after them, at most three spaces further in.
 */
function closes(line: string, marker: string, indent: number): boolean {
	const trimmed = line.trim();
	if (trimmed.length < marker.length || line.length - line.trimStart().length > indent + 3) return false;
	for (const char of trimmed) if (char !== marker[0]) return false;
	return true;
}

export function findSceneFences(text: string): SceneFence[] {
	const lines = text.split(/\r?\n/);
	const fences: SceneFence[] = [];
	for (let i = 0; i < lines.length; i++) {
		const open = OPEN.exec(lines[i]);
		if (!open) continue;
		const indent = open[1].length;
		const marker = open[2];
		const language = open[3].toLowerCase();
		let close = i + 1;
		while (close < lines.length && !closes(lines[close], marker, indent)) close++;
		if (language === SCENE_BLOCK_LANGUAGE) {
			// Inside a list item, the block's lines carry the item's indent too.
			const source = lines
				.slice(i + 1, close)
				.map((line) => (line.slice(0, indent).trim() === "" ? line.slice(indent) : line))
				.join("\n");
			fences.push({ index: fences.length, open: i, close, source });
		}
		i = close;
	}
	return fences;
}
