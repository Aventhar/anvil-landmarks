// Generated from anvil-kit 1.16.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Changing a note's text safely. A note open in an editor may hold typing not yet
 * saved to disk; rewriting the file would lose it. So a note open in an editor is
 * changed through the editor, which holds the latest text, and only the run of text
 * that differs is replaced: the cursor, the scroll and undo stay as they were. A note open
 * nowhere, or only in reading view, is changed with `vault.process`, which re-reads the
 * file as it writes: reading view has nothing unsaved, and its hidden editor is never
 * saved, so a change made there would be lost.
 */

import { App, MarkdownView, TFile } from "obsidian";

/**
 * The one run of text that differs between two texts: characters `start` up to (not
 * including) `end` of `before` are replaced by `text`. Null when they're the same.
 * Applying it to `before` always gives `after`.
 */
export function textChange(before: string, after: string): { start: number; end: number; text: string } | null {
	if (before === after) return null;
	const most = Math.min(before.length, after.length);
	let start = 0;
	while (start < most && before.charCodeAt(start) === after.charCodeAt(start)) start++;
	let tail = 0;
	while (
		tail < most - start &&
		before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)
	) {
		tail++;
	}
	return { start, end: before.length - tail, text: after.slice(start, after.length - tail) };
}

/**
 * The editor this note is being edited in, if it is: open in editing view, not reading
 * view. Every editor on a note holds the same text.
 */
function openEditor(app: App, file: TFile): MarkdownView | null {
	let found: MarkdownView | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		const view = leaf.view;
		if (!found && view instanceof MarkdownView && view.file?.path === file.path && view.getMode() === "source") found = view;
	});
	return found;
}

/**
 * Changes a note's text with `change`, as `vault.process` does, but through the
 * editor when the note is open, so unsaved typing in it is kept.
 */
export async function processNote(app: App, file: TFile, change: (text: string) => string): Promise<void> {
	const view = openEditor(app, file);
	if (!view) {
		await app.vault.process(file, change);
		return;
	}
	const editor = view.editor;
	const before = editor.getValue();
	const edit = textChange(before, change(before));
	if (!edit) return;
	editor.replaceRange(edit.text, editor.offsetToPos(edit.start), editor.offsetToPos(edit.end));
}
