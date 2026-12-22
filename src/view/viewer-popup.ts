/**
 * A landmark's popup in the scene viewer: its name, other names, review status, figures, link,
 * and a note landmark's note.
 */

import { Component, Keymap, MarkdownRenderer, setIcon, TFile } from "obsidian";
import { measuring } from "../measure/current";
import { figures, figuresText } from "../measure/measure";
import { travelText, travelTimes } from "../measure/travel";
import { hasTerrain, terrainText } from "../measure/terrain";
import { landmarkName } from "../editor/draft";
import { toScreen } from "./camera";
import { LandmarkRef, linkTarget, refKey } from "./landmarks";
import { anchorOf, pathLength } from "./shapes";
import { badgeText, STATUS_NAMES, toggledStatus } from "../review";
import type { SceneViewer } from "./viewer";

/** A landmark's popup. */
export class ViewerPopup {
	private popupEl: HTMLElement | null = null;
	/** The landmark whose popup is open. */
	popupRef: LandmarkRef | null = null;
	/** What the popup's note preview is drawn under, so it's cleared with the popup. */
	private popupChild: Component | null = null;

	constructor(private viewer: SceneViewer) {}

	/** Marks the landmark whose popup is open, so its shape stays lit. */
	markOpen(): void {
		this.viewer.stageEl.querySelectorAll(".is-open").forEach((el) => el.classList.remove("is-open"));
		if (!this.popupRef) return;
		const key = refKey(this.popupRef);
		this.viewer.stageEl.querySelectorAll(`.lm-mark[data-key="${key}"], .lm-shape[data-key="${key}"]`).forEach((el) => el.classList.add("is-open"));
	}

	/** A landmark's popup: its label, other names, and its link. Viewing only. */
	openPopup(ref: LandmarkRef): void {
		const landmark = this.viewer.landmark(ref);
		if (!landmark) return;
		this.closePopup();
		this.popupRef = ref;
		this.markOpen();
		const popup = (this.popupEl = this.viewer.areaEl.createDiv({ cls: "lm-popup", attr: { role: "dialog", "aria-label": landmarkName(landmark) } }));
		const head = popup.createDiv({ cls: "lm-popup-head" });
		head.createDiv({ cls: "lm-popup-title", text: landmarkName(landmark) });
		const copyLink = this.viewer.options.copyLink;
		if (copyLink && !this.viewer.options.editing) {
			const copy = head.createEl("button", { cls: "lm-popup-copy clickable-icon", attr: { "aria-label": "Copy link" } });
			setIcon(copy, "link");
			copy.addEventListener("click", () => copyLink(ref, landmark));
		}
		const close = head.createEl("button", { cls: "lm-popup-close clickable-icon", attr: { "aria-label": "Close" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.closePopup(true));
		if (landmark.aliases.length) popup.createDiv({ cls: "lm-popup-aliases", text: `Also known as ${landmark.aliases.join(", ")}` });
		const status = landmark.status;
		if (status) {
			const row = popup.createDiv({ cls: `lm-popup-status is-${status}` });
			row.createSpan({ text: `${landmark.number ? `${badgeText(landmark.number)} · ` : ""}${STATUS_NAMES[status].name}` });
			const setStatus = this.viewer.options.setStatus;
			if (setStatus && !this.viewer.options.editing) {
				const next = toggledStatus(status);
				const b = row.createEl("button", { cls: "lm-popup-status-button" });
				setIcon(b.createSpan(), STATUS_NAMES[status].icon);
				b.createSpan({ text: STATUS_NAMES[status].action });
				b.addEventListener("click", () => {
					this.closePopup(true);
					setStatus(ref, landmark, next);
				});
			}
		}
		const { shape } = landmark;
		if (shape.kind !== "point") {
			const list = figures(shape.kind, shape.points, this.viewer.measure.ruler(), measuring().decimals);
			popup.createDiv({ cls: "lm-popup-figures", text: figuresText(shape.kind === "path" ? list.slice(0, 1) : list) });
			const terrain = shape.kind === "path" ? this.viewer.terrainOf(shape.points) : [];
			if (hasTerrain(terrain)) {
				popup.createDiv({ cls: "lm-popup-figures lm-popup-terrain", text: terrainText(terrain, measuring().terrains, this.viewer.measure.ruler(), measuring().decimals) });
			}
			const travel = shape.kind === "path" ? travelText(travelTimes(pathLength(shape.points), this.viewer.options.scene, measuring(), terrain)) : "";
			if (travel) popup.createDiv({ cls: "lm-popup-figures lm-popup-travel", text: travel });
		}
		const note = ref.kind === "note" ? this.viewer.options.app.vault.getFileByPath(landmark.link) : null;
		const target = note ? null : linkTarget(landmark.link);
		if (note) {
			const link = popup.createEl("a", { cls: "lm-popup-link internal-link", text: "Open the note", href: note.path });
			link.addEventListener("click", (evt) => {
				evt.preventDefault();
				void this.viewer.options.app.workspace.getLeaf(Keymap.isModEvent(evt)).openFile(note);
			});
			void this.previewNote(popup, note);
		} else if (target?.kind === "note") {
			const link = popup.createEl("a", { cls: "lm-popup-link internal-link", text: target.text, href: target.target });
			link.addEventListener("click", (evt) => {
				evt.preventDefault();
				void this.viewer.options.app.workspace.openLinkText(target.target, this.viewer.options.sourcePath, Keymap.isModEvent(evt));
			});
		} else if (target?.kind === "web") {
			popup.createEl("a", { cls: "lm-popup-link external-link", text: target.text, href: target.url, attr: { target: "_blank", rel: "noopener" } });
		}
		popup.addEventListener("keydown", (evt) => {
			if (evt.key === "Escape") {
				evt.preventDefault();
				this.closePopup(true);
			}
		});
		this.placePopup();
	}

	/**
	 * A note landmark's popup shows the note itself, below its link, scrolling if it's
	 * long. A note that holds this very scene isn't drawn inside its own popup.
	 */
	private async previewNote(popup: HTMLElement, note: TFile): Promise<void> {
		if (note.path === this.viewer.options.sourcePath) return;
		const { app } = this.viewer.options;
		const text = await app.vault.cachedRead(note);
		if (this.popupEl !== popup) return;
		const end = app.metadataCache.getFileCache(note)?.frontmatterPosition?.end.offset ?? 0;
		const body = text.slice(end).trim();
		if (!body) return;
		const child = (this.popupChild = this.viewer.addChild(new Component()));
		const el = popup.createDiv({ cls: "lm-popup-note markdown-rendered" });
		await MarkdownRenderer.render(app, body, el, note.path, child);
	}

	/** Closes the popup; `refocus` puts focus back on its landmark, as after Esc. */
	closePopup(refocus = false): void {
		const ref = this.popupRef;
		this.popupEl?.remove();
		this.popupEl = null;
		this.popupRef = null;
		this.markOpen();
		if (this.popupChild) this.viewer.removeChild(this.popupChild);
		this.popupChild = null;
		if (refocus && ref) this.viewer.markEl(ref)?.focus({ preventScroll: true });
	}

	/** Keeps the popup above its landmark as the view moves. */
	placePopup(): void {
		const ref = this.popupRef;
		const shape = ref ? this.viewer.landmark(ref)?.shape : null;
		if (!this.popupEl || !shape) return;
		const at = toScreen(this.viewer.camera, anchorOf(shape));
		this.popupEl.setCssProps({ "--lm-popup-x": `${at.x}px`, "--lm-popup-y": `${at.y}px` });
	}
}
