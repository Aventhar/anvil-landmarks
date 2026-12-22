/**
 * The "Zoom visibility" field for a layer or a landmark: the zooms it shows at, typed as
 * "from 150%", "up to 80%" or "150% to 400%", empty for every zoom.
 */

import { Notice, Setting } from "obsidian";
import { ZoomRange } from "./scene/types";
import { readZoomRange } from "./scene/values";
import { zoomRangeText } from "./scene/write";

export function zoomField(el: HTMLElement, what: "layer" | "landmark", current: ZoomRange | null, set: (range: ZoomRange | null) => void): void {
	new Setting(el)
		.setName("Zoom visibility")
		.setDesc(
			`Only at some zooms: from 150% for small names that would crowd the whole view, up to 80% for an overview. Empty for every zoom.${
				what === "layer" ? " Its landmarks go with it." : ""
			}`
		)
		.addText((t) => {
			t.setValue(current ? zoomRangeText(current) : "").setPlaceholder("from 150%");
			t.inputEl.addEventListener("change", () => {
				const value = t.getValue().trim();
				if (!value) return set(null);
				const read = readZoomRange(value);
				if ("problem" in read) {
					new Notice(`The zoom ${read.problem}`);
					t.setValue(current ? zoomRangeText(current) : "");
					return;
				}
				t.setValue(zoomRangeText(read.value));
				set(read.value);
			});
		});
}
