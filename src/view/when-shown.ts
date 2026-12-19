/**
 * Waiting for a block to be shown before building what's in it. Obsidian keeps a note's
 * editor behind its reading view, hidden, and renders code blocks there too: without
 * waiting, every scene in reading view was built twice, once in a box of no size.
 * A block with a size (on screen or scrolled off it) is shown at once.
 */

import { Component } from "obsidian";

export function whenShown(el: HTMLElement, owner: Component, show: () => void): void {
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
