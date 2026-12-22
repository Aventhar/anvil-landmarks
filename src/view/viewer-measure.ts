/**
 * Tracing in the scene viewer: measuring a line, path, area or radius with its panel of figures,
 * travel times and terrain; tracing an area or path to add in the editor; and the line a scene
 * is calibrated from.
 */

import { cellsText, gridCount, gridTerrain, ruleGrid } from "../measure/grid-rules";
import { Menu, setIcon } from "obsidian";
import { Calibration, LandmarkShape, Point } from "../scene/types";
import { measuring } from "../measure/current";
import { figures, figuresText, lengthText, MeasureKind, sceneRuler } from "../measure/measure";
import { blockedText, travelText, TravelTime, travelTimes } from "../measure/travel";
import { hasTerrain, terrainText } from "../measure/terrain";
import { readIcon } from "../scene/values";
import { arrivalCalendar, arrivals, arrivalsCopyText } from "../measure/arrival";
import { AnvilChroniclesApi, CHRONICLES_API_VERSION, CHRONICLES_PLUGIN_ID } from "../kit/contracts/chronicles";
import { getApi } from "../kit/registry";
import { addHelpIcon } from "../kit/ui/fields";
import { toPicture, toScreen } from "./camera";
import { onPicture } from "./landmarks";
import { drawCircle, drawFigure, drawIcon, drawShape, placeMark } from "./marks";
import { midway, MIN_POINTS, pathLength } from "./shapes";
import { CLOSE_NEAR, DRAG_START, setActive } from "./viewer-shared";
import type { SceneViewer } from "./viewer";

/**
 * Something being traced, point by point: an area or path to add in the editor, a
 * measurement, or the line a scene is calibrated from. Its points so far, and where
 * the pointer is.
 */
interface Tracing {
	kind: MeasureKind;
	purpose: "add" | "measure" | "calibrate";
	points: Point[];
	pointer: Point | null;
}

/** The fewest points each kind of tracing takes; a ruler and a radius take exactly two. */
const TRACE_POINTS: Record<MeasureKind, number> = { area: MIN_POINTS.area, path: MIN_POINTS.path, ruler: 2, radius: 2 };

const MEASURES: Array<{ kind: MeasureKind; icon: string; title: string }> = [
	{ kind: "ruler", icon: "ruler", title: "A straight line" },
	{ kind: "path", icon: "spline", title: "A path, point by point" },
	{ kind: "area", icon: "pentagon", title: "An area" },
	{ kind: "radius", icon: "circle-dot", title: "A radius, from a center" },
];

/** Tracing and measuring: lines, paths, areas and radii, and calibrating. */
export class ViewerMeasure {
	tracing: Tracing | null = null;
	/** What clicking measures, while measuring; null when it doesn't. */
	measureKind: MeasureKind | null = null;
	/** The last thing measured, shown until it's cleared or the next is begun. */
	private measured: { kind: MeasureKind; points: Point[] } | null = null;
	/** The unit measurements are shown in here, picked on the spot, or "" for the scene's. */
	private measureUnit = "";
	/**
	 * The day journeys leave, as typed, and the calendar it's in, with Anvil-Chronicles.
	 * Kept from one measurement to the next; today again when the calendar changes.
	 */
	private leaving: { calendar: string; text: string } | null = null;
	/** Where the cursor was in the day to leave on, when the panel is drawn again while it's typed in. */
	private typingAt: { start: number; end: number } | null = null;
	measureButton: HTMLElement | null = null;
	private measurePanelEl: HTMLElement | null = null;
	/** The line the scene was calibrated from, shown in the editor to check it. */
	private calibration: Calibration | null = null;
	/** Called with the line drawn to calibrate from, while calibrating. */
	private calibrated: ((from: Point, to: Point) => void) | null = null;
	/** Called when calibrating stops without a line. */
	private calibrationStopped: (() => void) | null = null;

	constructor(private viewer: SceneViewer) {}

	/** The menu of things to measure, and a way to stop. */
	measureMenu(): void {
		const menu = new Menu();
		for (const { kind, icon, title } of MEASURES) {
			menu.addItem((item) =>
				item
					.setTitle(title)
					.setIcon(icon)
					.setChecked(this.measureKind === kind)
					.onClick(() => this.startMeasuring(kind))
			);
		}
		if (this.measureKind || this.measured) {
			menu.addSeparator();
			menu.addItem((item) => item.setTitle("Stop measuring").setIcon("x").onClick(() => this.stopMeasuring()));
		}
		const box = this.measureButton?.getBoundingClientRect();
		if (box) menu.showAtPosition({ x: box.left, y: box.bottom }, this.viewer.rootEl.doc);
		else menu.showAtMouseEvent(new MouseEvent("click"));
	}

	/** Clicks measure from now on: a line, a path, an area or a radius. */
	startMeasuring(kind: MeasureKind): void {
		this.measureKind = kind;
		if (this.tracing && this.tracing.purpose !== "add") this.stopTracing();
		this.measured = null;
		setActive(this.measureButton, true);
		this.viewer.viewportEl.addClass("is-measuring");
		this.drawTracing();
		this.viewer.viewportEl.focus({ preventScroll: true });
	}

	/** Back to clicking landmarks, with what was measured cleared. */
	stopMeasuring(): void {
		this.measureKind = null;
		this.measured = null;
		if (this.tracing?.purpose === "measure") this.tracing = null;
		setActive(this.measureButton, false);
		this.viewer.viewportEl.removeClass("is-measuring");
		this.drawTracing();
	}

	/**
	 * Calibrating, in the editor: the next two clicks draw a line along something of
	 * known length, handed back to be given its length.
	 */
	calibrate(done: (from: Point, to: Point) => void, stopped: () => void): void {
		this.stopMeasuring();
		this.calibrated = done;
		this.calibrationStopped = stopped;
		this.tracing = { kind: "ruler", purpose: "calibrate", points: [], pointer: null };
		this.viewer.viewportEl.addClass("is-measuring");
		this.drawTracing();
		this.viewer.viewportEl.focus({ preventScroll: true });
	}

	/** Shows the line the scene was calibrated from, or none. */
	showCalibration(calibration: Calibration | null): void {
		this.calibration = calibration;
		if (this.viewer.marksEl) this.drawTracing();
	}

	/** How the scene measures here: its scale, in the unit picked, if any. */
	ruler(): ReturnType<typeof sceneRuler> {
		return sceneRuler(this.viewer.options.scene, measuring().units, this.measureUnit);
	}

	/**
	 * A click while tracing: the first point, the next, or the first again to close an
	 * area. A ruler, a radius and a calibration line finish at their second point.
	 */
	traceAt(kind: MeasureKind, point: Point, purpose: Tracing["purpose"]): void {
		if (!this.viewer.picture) return;
		const at = toPicture(this.viewer.camera, point);
		if (at.x < 0 || at.y < 0 || at.x > this.viewer.picture.width || at.y > this.viewer.picture.height) return;
		const here = this.viewer.snapped(onPicture(at, this.viewer.picture));
		if (this.tracing && (this.tracing.kind !== kind || this.tracing.purpose !== purpose)) this.tracing = null;
		if (!this.tracing && purpose === "measure") this.measured = null;
		const tracing = (this.tracing ??= { kind, purpose, points: [], pointer: null });
		const near = (p: Point, distance: number): boolean => {
			const screen = toScreen(this.viewer.camera, p);
			return Math.hypot(screen.x - point.x, screen.y - point.y) <= distance;
		};
		const { points } = tracing;
		if (kind === "area" && points.length >= MIN_POINTS.area && near(points[0], CLOSE_NEAR)) return this.finishTracing();
		// The second click of a double-click lands on the point the first one put down.
		if (points.length && near(points[points.length - 1], DRAG_START)) return;
		points.push(here);
		if ((kind === "ruler" || kind === "radius") && points.length === 2) return this.finishTracing();
		this.drawTracing();
	}

	/** Finishes what's being traced, if it has enough points: adds it, keeps the measurement, or calibrates from it. */
	finishTracing(): void {
		const tracing = this.tracing;
		if (!tracing || tracing.points.length < TRACE_POINTS[tracing.kind]) return;
		this.tracing = null;
		this.viewer.input.addedAt = Date.now();
		const { kind, points, purpose } = tracing;
		if (purpose === "measure") {
			this.measured = { kind, points };
		} else if (purpose === "calibrate") {
			const done = this.calibrated;
			this.calibrated = null;
			this.calibrationStopped = null;
			this.viewer.viewportEl.removeClass("is-measuring");
			done?.(points[0], points[1]);
		} else if (kind === "area" || kind === "path") {
			this.viewer.options.editing?.add({ kind, points });
		}
		this.drawTracing();
	}

	stopTracing(): void {
		if (this.tracing?.purpose === "calibrate") {
			this.calibrated = null;
			this.viewer.viewportEl.removeClass("is-measuring");
			this.calibrationStopped?.();
			this.calibrationStopped = null;
		}
		this.tracing = null;
		this.drawTracing();
	}

	/**
	 * What's being traced, with a line on to the pointer and its figures beside it; what
	 * was last measured, with its panel; and, in the editor, the calibration line.
	 */
	drawTracing(): void {
		if (!this.viewer.traceSvg) return;
		this.viewer.traceSvg.empty();
		this.viewer.traceEl.empty();
		const tracing = this.tracing;
		this.viewer.viewportEl.toggleClass("is-tracing", tracing !== null);
		this.viewer.sketch.drawSketch();
		const { decimals } = measuring();
		const ruler = this.ruler();
		if (this.calibration && this.viewer.options.editing) {
			const { from, to, amount, unit } = this.calibration;
			drawShape(this.viewer.traceSvg, { kind: "path", points: [from, to] }, "")?.classList.add("is-calibration");
			drawFigure(this.viewer.traceEl, midway([from, to]), `${amount} ${unit}`).addClass("is-calibration");
		}
		if (this.measured) this.drawMeasure(this.measured.kind, this.measured.points, ruler, decimals, true);
		this.drawMeasurePanel();
		if (!tracing || !tracing.points.length) return;
		const points = tracing.pointer ? [...tracing.points, tracing.pointer] : tracing.points;
		this.drawMeasure(tracing.kind, points, ruler, decimals, false);
		const closes = tracing.kind === "area" && tracing.points.length >= MIN_POINTS.area;
		tracing.points.forEach((at, index) => {
			const handle = this.viewer.traceEl.createDiv({ cls: "lm-handle is-traced", attr: { "aria-hidden": "true" } });
			handle.toggleClass("is-first", index === 0 && closes);
			placeMark(handle, at);
		});
	}

	/** A measurement's line, outline or circle, and its figures at its end. */
	private drawMeasure(kind: MeasureKind, points: Point[], ruler: ReturnType<typeof sceneRuler>, decimals: ReturnType<typeof measuring>["decimals"], done: boolean): void {
		if (points.length < 2) return;
		if (kind === "radius") drawCircle(this.viewer.traceSvg, points[0], points[1]).classList.add("is-traced");
		else {
			const shape: LandmarkShape = kind === "area" && points.length >= MIN_POINTS.area ? { kind: "area", points } : { kind: "path", points };
			drawShape(this.viewer.traceSvg, shape, "")?.classList.add("is-traced");
		}
		const shown = kind === "area" && points.length < MIN_POINTS.area ? "ruler" : kind;
		const text =
			kind === "path" && !done && points.length > 2
				? `${lengthText(pathLength(points.slice(-2)), ruler, decimals)} · ${figures("path", points, ruler, decimals)[0].value} in all`
				: figures(shown, points, ruler, decimals)[0].value;
		drawFigure(this.viewer.traceEl, points[points.length - 1], text).toggleClass("is-done", done);
	}

	/** How long the measured line or path takes, for each of the scene's travel modes. */
	private drawTravel(panel: HTMLElement, travel: TravelTime[]): void {
		const rows = panel.createDiv({ cls: "lm-measure-figures lm-measure-travel" });
		for (const mode of travel) {
			const row = rows.createDiv({ cls: "lm-measure-row" });
			const label = row.createSpan({ cls: "lm-measure-label" });
			const read = mode.icon ? readIcon(mode.icon) : null;
			if (read && "value" in read) drawIcon(label.createSpan({ cls: "lm-measure-icon" }), read.value, this.viewer.options.app, this.viewer.options.sourcePath);
			label.appendText(mode.name);
			if ("time" in mode) {
				row.createSpan({ cls: "lm-measure-value", text: mode.time });
			} else if ("blocked" in mode) {
				row.addClass("is-blocked");
				row.createSpan({ cls: "lm-measure-value", text: blockedText(mode.blocked) });
			} else {
				row.addClass("is-problem");
				row.createSpan({ cls: "lm-measure-value", text: "—" });
			}
		}
		for (const mode of travel) {
			if ("problem" in mode) panel.createDiv({ cls: "lm-measure-note", text: `${mode.name} ${mode.problem}` });
		}
	}

	/**
	 * With Anvil-Chronicles, when the measured journey would arrive: a day to leave on,
	 * today to begin with, and each mode's arrival in the scene's calendar or the
	 * default. Returns the arrivals for copying, as they stand when copied; null when
	 * there's nothing to show.
	 */
	private drawArrival(panel: HTMLElement, travel: TravelTime[]): (() => string) | null {
		const timed = travel.filter((t): t is Extract<TravelTime, { days: number }> => "days" in t);
		const api = getApi<AnvilChroniclesApi>(this.viewer.options.app, CHRONICLES_PLUGIN_ID, CHRONICLES_API_VERSION);
		if (!timed.length || !api) return null;
		let choice: ReturnType<typeof arrivalCalendar>;
		try {
			choice = arrivalCalendar(this.viewer.options.scene.calendar, api.calendars(), api.defaultCalendar());
		} catch {
			return null;
		}
		const calendar = choice.calendar;
		if (!calendar) {
			if (choice.note) panel.createDiv({ cls: "lm-measure-note", text: choice.note });
			return null;
		}
		if (this.leaving?.calendar !== calendar) {
			let today = "";
			try {
				today = api.today(calendar)?.text ?? "";
			} catch {
				// No today, then: the field starts empty.
			}
			this.leaving = { calendar, text: today };
		}
		const leaving = this.leaving;
		const section = panel.createDiv({ cls: "lm-measure-figures lm-measure-arrival" });
		const row = section.createDiv({ cls: "lm-measure-row lm-measure-leaving" });
		const label = row.createSpan({ cls: "lm-measure-label", text: "Leaving" });
		addHelpIcon(this.viewer.options.app, label, {
			title: "Arrival dates",
			summary: `When you'd arrive, leaving on this day, in ${calendar}. Part of a day counts as a whole day.`,
			details: [
				"Anvil-Chronicles reads the day you leave, in any way its calendar writes dates. It starts at the calendar's today.",
				"A day of travel is a travel mode's hours of travel in a day: on foot at 3 mph and 8 hours a day, 24 mi is one day.",
				"The day you leave is the first day of travel, and part of a day counts as a whole one: a journey of 2 days 3 h arrives on the third day. A day or less arrives the same day.",
				"The dates are in the scene's calendar, set in Scene settings under Travel, or Anvil-Chronicles' default calendar.",
			],
		});
		const input = row.createEl("input", {
			cls: "lm-measure-date",
			type: "text",
			attr: { "aria-label": `The day you leave, in ${calendar}`, placeholder: `A day in ${calendar}`, spellcheck: "false" },
		});
		input.value = leaving.text;
		// Drawn again while typing, as when the editor's tracing moves: carry on typing.
		if (this.typingAt) {
			input.focus({ preventScroll: true });
			input.setSelectionRange(this.typingAt.start, this.typingAt.end);
			this.typingAt = null;
		}
		const results = section.createDiv();
		let copy = "";
		const show = (): void => {
			results.empty();
			copy = "";
			let found: ReturnType<typeof arrivals>;
			try {
				found = arrivals(leaving.text, calendar, timed, api);
			} catch {
				found = { problem: "Anvil-Chronicles couldn't read that date." };
			}
			input.toggleClass("lm-invalid", found !== null && "problem" in found);
			if (!found) return;
			if ("problem" in found) {
				results.createDiv({ cls: "lm-measure-note", text: found.problem });
				return;
			}
			copy = arrivalsCopyText(found.leaving, found.arrivals);
			const single = found.arrivals.length === 1;
			const head = results.createDiv({ cls: "lm-measure-row" });
			head.createSpan({ cls: "lm-measure-label", text: "Arriving" });
			if (single) head.createSpan({ cls: "lm-measure-value", text: found.arrivals[0].text });
			else {
				for (const arrival of found.arrivals) {
					const line = results.createDiv({ cls: "lm-measure-row lm-measure-arrives" });
					line.createSpan({ cls: "lm-measure-label", text: arrival.name });
					line.createSpan({ cls: "lm-measure-value", text: arrival.text });
				}
			}
		};
		input.addEventListener("input", () => {
			leaving.text = input.value;
			show();
		});
		if (choice.note) section.createDiv({ cls: "lm-measure-note", text: choice.note });
		show();
		return () => copy;
	}

	/** The panel for what was last measured: its figures, a unit to show them in, Copy and Clear. */
	private drawMeasurePanel(): void {
		const measured = this.measured;
		if (!measured) {
			this.measurePanelEl?.remove();
			this.measurePanelEl = null;
			return;
		}
		const ruler = this.ruler();
		const list = figures(measured.kind, measured.points, ruler, measuring().decimals);
		const panel = (this.measurePanelEl ??= this.viewer.areaEl.createDiv({ cls: "lm-measure", attr: { role: "status" } }));
		const date = panel.querySelector<HTMLInputElement>("input.lm-measure-date");
		this.typingAt = date && date === panel.doc.activeElement ? { start: date.selectionStart ?? 0, end: date.selectionEnd ?? 0 } : null;
		panel.empty();
		const rows = panel.createDiv({ cls: "lm-measure-figures" });
		for (const { label, value } of list) {
			const row = rows.createDiv({ cls: "lm-measure-row" });
			row.createSpan({ cls: "lm-measure-label", text: label });
			row.createSpan({ cls: "lm-measure-value", text: value });
		}
		// On a grid with a rule, lines and paths count cells, and travel goes by them.
		const onGrid = measured.kind === "ruler" || measured.kind === "path" ? ruleGrid(this.viewer.options.scene, measuring().units) : null;
		const cells = onGrid ? gridCount(onGrid.grid, onGrid.pixels, measured.points, onGrid.rule) : null;
		if (onGrid && cells !== null) {
			const row = rows.createDiv({ cls: "lm-measure-row" });
			row.createSpan({ cls: "lm-measure-label", text: "On the grid" });
			row.createSpan({ cls: "lm-measure-value", text: `${cellsText(cells, onGrid.cell)} · ${lengthText(cells * onGrid.pixels, ruler, measuring().decimals)}` });
		}
		const length = cells !== null && onGrid ? cells * onGrid.pixels : pathLength(measured.points);
		const line = measured.kind === "ruler" || measured.kind === "path";
		// On a grid with a rule, each step costs the terrain it goes into.
		const terrain = !line
			? []
			: onGrid && cells !== null
				? gridTerrain(onGrid.grid, onGrid.pixels, measured.points, onGrid.rule, this.viewer.terrainRegions())
				: this.viewer.terrainOf(measured.points);
		const through = hasTerrain(terrain) ? terrainText(terrain, measuring().terrains, ruler, measuring().decimals) : "";
		if (through) {
			const row = rows.createDiv({ cls: "lm-measure-row lm-measure-terrain" });
			row.createSpan({ cls: "lm-measure-label", text: "Through" });
			row.createSpan({ cls: "lm-measure-value", text: through });
		}
		const travel = line ? travelTimes(length, this.viewer.options.scene, measuring(), terrain) : [];
		if (travel.length) this.drawTravel(panel, travel);
		const arrival = this.drawArrival(panel, travel);
		if (ruler.note) panel.createDiv({ cls: "lm-measure-note", text: ruler.note });
		const actions = panel.createDiv({ cls: "lm-measure-actions" });
		const family = ruler.unit ? measuring().units.family(ruler.unit) : [];
		if (family.length > 1) {
			const select = actions.createEl("select", { cls: "dropdown lm-measure-unit", attr: { "aria-label": "Show in" } });
			for (const unit of family) {
				const text = unit.def.symbol || unit.def.name;
				select.createEl("option", { text: unit.def.symbol ? `${unit.def.symbol} (${unit.def.name})` : unit.def.name, value: text });
			}
			select.value = ruler.unit?.def.symbol || ruler.unit?.def.name || "";
			select.addEventListener("change", () => {
				this.measureUnit = select.value;
				this.drawTracing();
			});
		}
		const button = (icon: string, label: string, action: () => void): void => {
			const el = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } });
			setIcon(el, icon);
			el.addEventListener("click", action);
		};
		button("copy", "Copy the figures", () => {
			const parts = [figuresText(list), through ? `Through ${through}` : "", travelText(travel), arrival?.() ?? ""].filter(Boolean);
			void navigator.clipboard.writeText(parts.join(" · "));
		});
		button("x", "Clear", () => {
			this.measured = null;
			this.drawTracing();
		});
	}

	/** Keys while tracing: Enter finishes, Esc stops, Backspace takes back the last point. True when used. */
	tracingKey(event: KeyboardEvent): boolean {
		const tracing = this.tracing;
		if (event.ctrlKey || event.metaKey || event.altKey) return false;
		if (this.viewer.sketch.sketchPath) {
			if (event.key === "Enter") this.viewer.sketch.finishSketchPath(false);
			else if (event.key === "Escape") this.viewer.stopSketch();
			else if (event.key === "Backspace" || event.key === "Delete") {
				this.viewer.sketch.sketchPath.points.pop();
				if (!this.viewer.sketch.sketchPath.points.length) this.viewer.sketch.sketchPath = null;
				this.drawTracing();
			} else return false;
			event.preventDefault();
			event.stopPropagation();
			return true;
		}
		if (!tracing) {
			// Esc clears what was measured, then stops measuring.
			if (event.key !== "Escape" || (!this.measured && !this.measureKind)) return false;
			if (this.measured) {
				this.measured = null;
				this.drawTracing();
			} else this.stopMeasuring();
			event.preventDefault();
			event.stopPropagation();
			return true;
		}
		if (event.key === "Enter") this.finishTracing();
		else if (event.key === "Escape") this.stopTracing();
		else if (event.key === "Backspace" || event.key === "Delete") {
			tracing.points.pop();
			if (!tracing.points.length) this.stopTracing();
			else this.drawTracing();
		} else return false;
		event.preventDefault();
		// Esc here is for the tracing, not the editor's dialog around it.
		event.stopPropagation();
		return true;
	}
}
