/**
 * Taking a tour: a panel over the picture with the stop's name and words, and Back and
 * Next. The viewer moves to each stop and rings it; this keeps the place in the tour.
 * With more than one tour, the panel first lists them.
 */

import { plural } from "../kit/text";
import { setIcon } from "obsidian";
import { Scene, Tour } from "../scene/types";
import { LandmarkRef, SceneNoteList } from "../view/landmarks";
import { TourPlace, missingText, takeTour, tourNamed } from "./tour";

export interface TourHost {
	/** Where the panel goes: over the picture. */
	parent: HTMLElement;
	scene(): Scene;
	notes(): SceneNoteList;
	/** Moves to a stop and rings it, at its zoom; null when the tour ends. */
	visit(ref: LandmarkRef | null, zoom: number | null): void;
	/** Opens a note landmark's note. */
	openNote(path: string, newTab: boolean): void;
}

export class TourPanel {
	private el: HTMLElement | null = null;
	private tour: Tour | null = null;
	private places: TourPlace[] = [];
	private missing: string[] = [];
	private index = 0;

	constructor(private host: TourHost) {}

	get open(): boolean {
		return this.el !== null;
	}

	/** Opens on a tour by name, or on the list of tours (straight into the only one). */
	show(name?: string): void {
		this.el ??= this.host.parent.createDiv({ cls: "lm-study lm-tour", attr: { role: "region", "aria-label": "Tour" } });
		const { tours } = this.host.scene();
		const tour = name ? tourNamed(this.host.scene(), name) : tours.length === 1 ? tours[0] : null;
		if (tour) this.start(tour);
		else this.list();
	}

	close(): void {
		this.el?.remove();
		this.el = null;
		this.tour = null;
		this.host.visit(null, null);
	}

	/** Next (1) or Back (-1), as the arrow keys do. False when there's no tour going or no stop that way. */
	step(by: 1 | -1): boolean {
		if (!this.tour) return false;
		const to = this.index + by;
		if (to < 0 || to >= this.places.length) return false;
		this.go(to);
		return true;
	}

	private start(tour: Tour): void {
		this.tour = tour;
		const taken = takeTour(tour, this.host.scene(), this.host.notes());
		this.places = taken.places;
		this.missing = taken.missing;
		this.go(0);
	}

	private go(index: number): void {
		this.index = index;
		this.draw();
		const place = this.places[index];
		this.host.visit(place?.ref ?? null, place?.zoom ?? null);
	}

	private list(): void {
		this.tour = null;
		this.host.visit(null, null);
		this.draw();
	}

	private head(el: HTMLElement, title: string): void {
		const head = el.createDiv({ cls: "lm-study-head" });
		head.createDiv({ cls: "lm-study-title", text: title });
		const close = head.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "End the tour" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.close());
	}

	private draw(): void {
		const el = this.el;
		if (!el) return;
		el.empty();
		const tour = this.tour;
		const { tours } = this.host.scene();
		if (!tour) {
			this.head(el, "Tours");
			if (!tours.length) {
				el.createDiv({ cls: "lm-study-text", text: "This scene has no tours yet. Add one in the scene editor." });
				return;
			}
			const list = el.createDiv({ cls: "lm-study-modes", attr: { role: "list", "aria-label": "Tours" } });
			for (const t of tours) {
				const b = list.createEl("button", { cls: "lm-study-mode", attr: { role: "listitem" } });
				setIcon(b.createSpan(), "route");
				b.createSpan({ text: t.name });
				b.createSpan({ cls: "lm-tour-count", text: plural(t.stops.length, "stop") });
				b.addEventListener("click", () => this.start(t));
			}
			return;
		}

		this.head(el, tour.name);
		const place = this.places[this.index];
		if (!place) {
			el.createDiv({ cls: "lm-study-text", text: tour.stops.length ? "None of this tour's stops are on the scene." : "This tour has no stops yet." });
		} else {
			el.createDiv({ cls: "lm-study-progress", text: `Stop ${this.index + 1} of ${this.places.length}` });
			el.createDiv({ cls: "lm-study-question lm-tour-stop", text: place.title });
			if (place.text) el.createDiv({ cls: "lm-tour-text", text: place.text });
			if (place.note) {
				const link = el.createEl("a", { cls: "lm-tour-note", text: "Open its note", attr: { href: "#" } });
				link.addEventListener("click", (evt) => {
					evt.preventDefault();
					this.host.openNote(place.note, evt.ctrlKey || evt.metaKey);
				});
			}
		}
		if (this.missing.length) el.createDiv({ cls: "lm-study-hint", text: missingText(this.missing) });

		const row = el.createDiv({ cls: "lm-tour-buttons" });
		const back = row.createEl("button", { text: "Back" });
		back.disabled = this.index === 0 || !place;
		back.addEventListener("click", () => this.step(-1));
		const last = this.index >= this.places.length - 1;
		const next = row.createEl("button", { text: last ? "Done" : "Next", cls: "mod-cta" });
		next.addEventListener("click", () => (last ? this.close() : this.step(1)));
		if (tours.length > 1) {
			const all = el.createEl("a", { cls: "lm-tour-all", text: "All tours", attr: { href: "#" } });
			all.addEventListener("click", (evt) => {
				evt.preventDefault();
				this.list();
			});
		}
	}
}
