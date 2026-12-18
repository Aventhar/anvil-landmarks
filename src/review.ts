/**
 * Review status: landmarks as comments pinned to a picture, each open until it's dealt
 * with, and numbered if you like. Plain code, no Obsidian, so it's tested on its own.
 */

import { BlockLandmark, ReviewStatus } from "./scene/types";

export interface ReviewCount {
	open: number;
	resolved: number;
}

/** How many landmarks are open and resolved; those not in a review aren't counted. */
export function reviewCount(landmarks: Array<BlockLandmark | null>): ReviewCount {
	const count = { open: 0, resolved: 0 };
	for (const l of landmarks) if (l?.status) count[l.status]++;
	return count;
}

/** "3 open, 2 resolved", or "" when nothing is in a review. */
export function reviewText(count: ReviewCount): string {
	if (!count.open && !count.resolved) return "";
	return `${count.open} open, ${count.resolved} resolved`;
}

/** What the popup's button does: resolve what's open, reopen what's resolved. */
export function toggledStatus(status: ReviewStatus | null): ReviewStatus {
	return status === "open" ? "resolved" : status === "resolved" ? "open" : "open";
}

/** The popup's words for a status, and for the button that changes it. */
export const STATUS_NAMES: Record<ReviewStatus, { name: string; action: string; icon: string }> = {
	open: { name: "Open", action: "Resolve", icon: "circle-check" },
	resolved: { name: "Resolved", action: "Reopen", icon: "rotate-ccw" },
};

/** A pin's number as it's shown on its badge: up to four characters. */
export const badgeText = (number: string): string => [...number.trim()].slice(0, 4).join("");
