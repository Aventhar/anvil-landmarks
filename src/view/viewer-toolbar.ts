/**
 * The scene viewer's toolbar: zoom, measure, the viewing modes and the More menu.
 */

import { makeReorderable } from "../kit/ui/reorder";
import { toolButton } from "../kit/ui/toolbar";
import { Menu, setTooltip } from "obsidian";
import { fogLayers } from "../fog/fog";
import { compareChoices } from "../compare/compare";
import { STEP } from "./viewer-shared";
import type { SceneViewer } from "./viewer";

/** The viewer's toolbar: its buttons, in the order they were dragged into. */
export class ViewerToolbar {
	toolbarEl!: HTMLElement;

	constructor(private viewer: SceneViewer) {}

	/**
	 * The toolbar: zoom, measure and the viewing modes, with the kit's buttons. Each
	 * button's id is the one its order has been saved under since the toolbar could be
	 * rearranged (its icon's name), so a saved order keeps working. Exporting and the
	 * sidebar sit in the More menu, so the bar stays short.
	 */
	drawToolbar(parent: HTMLElement): void {
		const bar = (this.toolbarEl = parent.createDiv({ cls: "lm-toolbar" }));
		const button = (id: string, icon: string, label: string, run: (evt: MouseEvent) => void, toggle = false): HTMLElement =>
			toolButton(bar, { id, icon, label, run, active: toggle ? false : undefined });
		button("zoom-out", "zoom-out", "Zoom out", () => this.viewer.zoomBy(1 / STEP));
		this.viewer.zoomEl = bar.createEl("button", { cls: "clickable-icon anvil-tool has-text lm-zoom", text: "100%", attr: { "aria-label": "Show at 100%" } });
		setTooltip(this.viewer.zoomEl, "Show at 100%");
		this.viewer.zoomEl.dataset.anvilItem = "zoom-level";
		this.viewer.zoomEl.addEventListener("click", () => this.viewer.zoomTo(1));
		button("zoom-in", "zoom-in", "Zoom in", () => this.viewer.zoomBy(STEP));
		button("maximize", "maximize", "Fit", () => this.viewer.fitPicture());
		this.viewer.measure.measureButton = button("ruler", "ruler", "Measure", () => this.viewer.measure.measureMenu(), true);
		if (!this.viewer.options.editing) {
			this.viewer.studyButton = button(
				"graduation-cap",
				"graduation-cap",
				"Study",
				() => {
					if (this.viewer.studyPanel?.open) this.viewer.studyPanel.close();
					else this.viewer.startStudy();
				},
				true
			);
			if (compareChoices(this.viewer.options.scene).length > 1) {
				this.viewer.comparing.compareButton = button(
					"columns-2",
					"columns-2",
					"Compare",
					() => {
						if (this.viewer.comparing.compare) this.viewer.comparing.stopCompare();
						else this.viewer.comparing.startCompare();
					},
					true
				);
			}
			if (this.viewer.options.scene.tours.length) {
				this.viewer.tourButton = button(
					"route",
					"route",
					"Tour",
					() => {
						if (this.viewer.tourPanel?.open) this.viewer.tourPanel.close();
						else this.viewer.startTour();
					},
					true
				);
			}
			const { fog, clearFogInTab } = this.viewer.options;
			if (fogLayers(this.viewer.options.scene).length && (fog || clearFogInTab)) {
				this.viewer.fog.fogButton = button(
					"cloud-fog",
					"cloud-fog",
					fog ? "Clear fog" : "Clear fog in its own tab",
					() => {
						if (!fog) clearFogInTab?.();
						else if (this.viewer.fog.fogPanel?.open) this.viewer.fog.fogPanel.close();
						else this.viewer.fog.startFog();
					},
					!!fog
				);
			}
		}
		if (this.viewer.options.addNote) {
			this.viewer.addNoteButton = button("map-pin-plus", "map-pin-plus", "Add note", () => this.viewer.armAddNote(!this.viewer.addingNote), true);
		}
		const { edit, openInTab } = this.viewer.options;
		if (edit) button("pencil", "pencil", "Edit", () => edit());
		if (openInTab) button("external-link", "external-link", "Open in tab", () => openInTab());
		const more = this.viewer.options.more?.filter(Boolean) ?? [];
		if (more.length) {
			const moreButton = button("more", "more-horizontal", "More", () => {
				const menu = new Menu();
				for (const action of more) menu.addItem((item) => item.setTitle(action.title).setIcon(action.icon).onClick(() => action.run()));
				const box = moreButton.getBoundingClientRect();
				menu.showAtPosition({ x: box.left, y: box.bottom }, moreButton.doc);
			});
		}
		// In the order the person dragged them into, the same on every scene.
		makeReorderable(this.viewer.options.app, bar, "anvil-landmarks.scene-toolbar");
	}
}
