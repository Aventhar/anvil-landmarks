/**
 * Waiting for a block to be shown before building what's in it. Obsidian keeps a note's
 * editor behind its reading view, hidden, and renders code blocks there too: without
 * waiting, every scene in reading view was built twice, once in a box of no size.
 * A block with a size (on screen or scrolled off it) is shown at once.
 *
 * Exporting to PDF is the exception: Obsidian renders the note in a hidden window that
 * never draws a frame, so a resize is never reported. A block there is built at once.
 */

import { Component } from "obsidian";

/** Whether a block is being rendered for Obsidian's PDF export. */
export function printing(el: HTMLElement): boolean {
	return el.closest(".print") !== null;
}

export function whenShown(el: HTMLElement, owner: Component, show: () => void): void {
	if (printing(el)) {
		show();
		return;
	}
	let done = false;
	const observer = new ResizeObserver((entries) => {
		if (done || !entries.some((entry) => entry.contentRect.width > 0)) return;
		done = true;
		observer.disconnect();
		show();
	});
	observer.observe(el);
	owner.register(() => observer.disconnect());
}

/**
 * For a PDF export: waits for the block's pictures, then keeps each scene's box at the
 * size it was drawn, for the print styles to zoom it to fit the paper.
 */
export async function printReady(el: HTMLElement): Promise<void> {
	await picturesLoaded(el);
	el.querySelectorAll<HTMLElement>(".lm-viewer").forEach((viewer) => {
		viewer.setCssProps({ "--lm-print-width": `${viewer.offsetWidth}px`, "--lm-print-height": `${viewer.offsetHeight}px` });
	});
}

/** Settles once every picture in an element has loaded or failed, or after `limit` ms. */
function picturesLoaded(el: HTMLElement, limit = 5000): Promise<void> {
	const waiting = Array.from(el.querySelectorAll("img")).filter((img) => !img.complete);
	const each = waiting.map((img) => new Promise<void>((resolve) => {
		img.addEventListener("load", () => resolve(), { once: true });
		img.addEventListener("error", () => resolve(), { once: true });
	}));
	return Promise.race([Promise.all(each).then(() => undefined), new Promise<void>((resolve) => el.win.setTimeout(resolve, limit))]);
}
