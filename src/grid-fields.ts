/**
 * A grid's settings as fields: its cells, size, which way hexes point, where it's lined
 * up and turned, and how it's drawn. Shared by the scene editor, the scene sidebar and the grid
 * preset dialog, so a grid is set up the same way wherever it is.
 */

import { App, Notice, Setting } from "obsidian";
import { addColorSwatch } from "./color-field";
import { Grid, GridRule, GridStyle } from "./scene/types";
import { normalAngle, readGrid, readPoint } from "./scene/values";
import { num } from "./scene/write";

/** What the fields change, in place. */
export interface GridTarget {
	grid: Grid;
	style: GridStyle;
	opacity: number;
}

export interface GridFieldOptions {
	app: App;
	/** Show where it's lined up: layers have an offset, presets don't. */
	offset: boolean;
	/** Called after each change; `redraw` when the fields themselves need drawing again. */
	changed: (redraw: boolean) => void;
}

/** "5 ft", "70": a grid's size as the size field shows it. */
export function sizeText(grid: Grid): string {
	return `${num(grid.size)}${grid.unit ? ` ${grid.unit}` : ""}`;
}

export function gridFields(el: HTMLElement, target: GridTarget, options: GridFieldOptions): void {
	const { grid, style } = target;
	const { changed } = options;

	new Setting(el)
		.setName("Cells")
		.addDropdown((d) =>
			d
				.addOptions({ square: "Squares", hex: "Hexes", triangle: "Triangles", dots: "Dots" })
				.setValue(grid.kind)
				.onChange((value) => {
					grid.kind = value as Grid["kind"];
					changed(true);
				})
		);

	new Setting(el)
		.setName("Size")
		.setDesc(
			grid.kind === "square"
				? "Across a square: 70 for picture pixels, or a length such as 5 ft, measured by the scene's scale."
				: grid.kind === "triangle"
					? "Along a triangle's side: 70 for picture pixels, or a length such as 1 in, measured by the scene's scale."
					: grid.kind === "dots"
					? "From one dot to the next: 70 for picture pixels, or a length such as 5 mm, measured by the scene's scale."
					: "Across a hex, from one flat side to the other: 70 for picture pixels, or a length such as 6 mi, measured by the scene's scale."
		)
		.addText((t) => {
			t.setValue(sizeText(grid)).setPlaceholder("5 ft");
			t.inputEl.addEventListener("change", () => {
				const read = readGrid(`${grid.kind} ${t.getValue().trim()}`);
				if ("problem" in read || !/^\s*\d/.test(t.getValue())) {
					new Notice("A size is a number of pixels, such as 70, or a length, such as 5 ft.");
					t.setValue(sizeText(grid));
					return;
				}
				grid.size = read.value.size;
				grid.unit = read.value.unit;
				changed(false);
			});
		});

	if (grid.kind === "hex") {
		new Setting(el)
			.setName("Hexes point")
			.setDesc("Flat: a flat side at the top, in columns. Pointy: a point at the top, in rows.")
			.addDropdown((d) =>
				d
					.addOptions({ flat: "Flat side up", pointy: "Point up" })
					.setValue(grid.orientation)
					.onChange((value) => {
						grid.orientation = value as Grid["orientation"];
						changed(false);
					})
			);
	}

	if (options.offset) {
		new Setting(el)
			.setName("Lined up at")
			.setDesc(
				`Where a ${grid.kind === "square" ? "square's corner" : grid.kind === "dots" ? "dot" : grid.kind === "triangle" ? "triangle's corner" : "hex's center"} sits on the picture, in pixels: to line ` +
					"the grid up with one printed on it. Or drag the handles on the picture."
			)
			.addText((t) => {
				t.setValue(`${num(grid.offset.x)}, ${num(grid.offset.y)}`).setPlaceholder("0, 0");
				t.inputEl.addEventListener("change", () => {
					const read = readPoint(t.getValue().trim() || "0, 0");
					if ("problem" in read) {
						new Notice(`Where it's lined up ${read.problem}`);
						t.setValue(`${num(grid.offset.x)}, ${num(grid.offset.y)}`);
						return;
					}
					grid.offset = read.value;
					changed(false);
				});
			});
	}

	// Like the offset, an angle lines a layer up with its picture: presets have none.
	if (options.offset) {
		new Setting(el)
			.setName("Turned")
			.setDesc("Degrees clockwise, to match a grid printed at an angle: 12, or -30. Empty or 0 for straight.")
			.addText((t) => {
				const text = (): string => (grid.angle ? num(grid.angle) : "");
				t.setValue(text()).setPlaceholder("0");
				t.inputEl.addEventListener("change", () => {
					const value = t.getValue().trim().replace(/°$/, "");
					const n = Number(value || "0");
					if (!Number.isFinite(n)) {
						new Notice("Turned is a number of degrees, such as 12 or -30.");
						t.setValue(text());
						return;
					}
					grid.angle = normalAngle(n);
					t.setValue(text());
					changed(false);
				});
			});
	}

	new Setting(el)
		.setName("Color")
		.setDesc(style.color ? "Its lines and coordinates." : "Mid gray, which shows on light and dark pictures alike, until you pick one.")
		.then((setting) =>
			addColorSwatch(setting, {
				app: options.app,
				title: "Grid color",
				value: style.color,
				unset: "#6e6e6e",
				pick: (value) => {
					style.color = value;
					changed(false);
				},
			})
		)
		.addExtraButton((b) =>
			b
				.setIcon("rotate-ccw")
				.setTooltip("Back to mid gray")
				.setDisabled(!style.color)
				.onClick(() => {
					style.color = "";
					changed(true);
				})
		);

	new Setting(el)
		.setName("Line width")
		.setDesc("On screen, the same at any zoom.")
		.addSlider((s) =>
			s
				.setLimits(0.5, 5, 0.5)
				.setValue(style.weight)
				.onChange((value) => {
					style.weight = value;
					changed(false);
				})
		);

	new Setting(el)
		.setName("Opacity")
		.addSlider((s) =>
			s
				.setLimits(0, 1, 0.05)
				.setValue(target.opacity)
				.onChange((value) => {
					target.opacity = value;
					changed(false);
				})
		);

	if (grid.kind !== "hex") {
		const dots = grid.kind === "dots";
		new Setting(el)
			.setName(dots ? "Bigger dots every" : "Heavier lines every")
			.setDesc(
				dots
					? "How many dots between bigger ones, across and down. Empty for none."
					: `How many ${grid.kind === "triangle" ? "triangles" : "squares"} between heavier lines, as on graph paper. Empty for none.`
			)
			.addText((t) => {
				t.setValue(style.major ? String(style.major) : "").setPlaceholder("5");
				t.inputEl.addEventListener("change", () => {
					const value = t.getValue().trim();
					const n = Number(value);
					if (value && (!Number.isInteger(n) || n < 2)) {
						new Notice(dots ? "Bigger dots come every 2 or more dots." : "Heavier lines come every 2 or more cells.");
						t.setValue(style.major ? String(style.major) : "");
						return;
					}
					style.major = value ? n : null;
					changed(false);
				});
			});
	}

	if (grid.kind !== "triangle") {
		const hex = grid.kind === "hex";
		new Setting(el)
			.setName("Measuring on it")
			.setDesc(
				"How measured lines and paths count distance on this grid, and so travel times. Straight is as the crow flies; the others count cells, shown beside the length."
			)
			.addDropdown((d) => {
				d.addOption("straight", "Straight");
				d.addOption("steps", hex ? "Hex by hex" : "In steps, a diagonal counting one");
				if (!hex) d.addOption("alternate", "Diagonals alternate one and two");
				d.setValue(hex && style.rule === "alternate" ? "steps" : style.rule).onChange((value) => {
					style.rule = value as GridRule;
					changed(false);
				});
			});
	}

	// Triangles aren't counted one agreed way, so they have no coordinates.
	if (grid.kind === "triangle") return;
	new Setting(el)
		.setName("Coordinates")
		.setDesc(grid.kind === "hex" ? "0101, 0201… in each hex, column then row." : "A1, B1… in each square.")
		.addToggle((t) =>
			t.setValue(style.labels).onChange((value) => {
				style.labels = value;
				changed(false);
			})
		);
}
