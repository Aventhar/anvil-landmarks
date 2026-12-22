// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Exports and imports: one shape of file for every set of settings an Anvil plugin
 * lets you take to another vault. A file says what it holds (`kind`) and in which
 * version of its format (`formatVersion`); the rest is the plugin's own.
 *
 * Plain code, without Obsidian, so it's tested on its own. The buttons, the file
 * picker and writing the file are in ui/exchange.ts.
 */

import { safeFileName } from "./paths";

/** One kind of export: its tag in the file, its format, and how to name it to a person. */
export interface ExchangeKind {
	/** Written into the file, as "anvil-tools/inline-glyphs". */
	kind: string;
	/** The format version this code writes and reads; a file from a later one is refused. */
	format: number;
	/** What the file holds, to put in a sentence: "inline glyphs". */
	what: string;
	/** The plugin that reads it, to say which one to update: "Anvil-Tools". */
	plugin: string;
}

/** A file's text for these contents, tagged with its kind. */
export function packExchange(kind: ExchangeKind, body: Record<string, unknown>): string {
	return `${JSON.stringify({ kind: kind.kind, formatVersion: kind.format, ...body }, null, "\t")}\n`;
}

/** A file's contents, or why it can't be read as this kind. */
export function readExchange(text: string, kind: ExchangeKind): { body: Record<string, unknown> } | { problem: string } {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { problem: `This file isn't an export of ${kind.what}: it can't be read.` };
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { problem: `This file isn't an export of ${kind.what}.` };
	const body = parsed as Record<string, unknown>;
	if (body.kind !== kind.kind) return { problem: `This file isn't an export of ${kind.what}.` };
	if (typeof body.formatVersion === "number" && body.formatVersion > kind.format) {
		return { problem: `This file was made by a newer ${kind.plugin}: update it to import these ${kind.what}.` };
	}
	return { body };
}

/**
 * The name an imported thing comes in under: its own, unless that's taken here, then
 * "Name (imported)", "Name (imported 2)" and so on. Nothing of yours is replaced.
 */
export function importedName(name: string, taken: (name: string) => boolean): string {
	if (!taken(name)) return name;
	let next = `${name} (imported)`;
	for (let n = 2; taken(next); n++) next = `${name} (imported ${n})`;
	return next;
}

/** A name made safe for a file. The same as paths.ts' safeFileName, kept by its first name. */
export const exportFileName = safeFileName;

/** Strings from a list, trimmed, the empty ones and repeats (ignoring case) left out. */
export function cleanNames(list: unknown): string[] {
	if (!Array.isArray(list)) return [];
	const seen = new Set<string>();
	const names: string[] = [];
	for (const item of list) {
		if (typeof item !== "string") continue;
		const name = item.trim();
		if (!name || seen.has(name.toLowerCase())) continue;
		seen.add(name.toLowerCase());
		names.push(name);
	}
	return names;
}
