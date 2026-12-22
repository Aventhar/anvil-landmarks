/**
 * Checking a scene block. Takes what YAML gave and returns the scene, or the window
 * onto another scene, with every problem found. Nothing here throws: a block that
 * can't be shown says why, and one with a bad landmark or layer shows the rest.
 * Plain code, no Obsidian.
 */

import {
	BlockLandmark,
	DEFAULT_GRID_STYLE,
	GridRule,
	GridStyle,
	Layer,
	Overlay,
	OverlayContent,
	LayerContent,
	Problem,
	ReadResult,
	Scene,
	SceneWindow,
	StudyMode,
	Tour,
	TourStop,
	ViewSize,
} from "./types";
import { LayerSettings, OverlaySettings, ViewSettings, trimViewSettings } from "./view-settings";
import {
	Read,
	positive,
	readCalibration,
	readGrid,
	readZoomRange,
	readZoomLevel,
	readPinSize,
	readLandmarkPinShape,
	readStatus,
	readIcon,
	readPoint,
	readPoints,
	readScale,
	readSize,
	readViewSize,
	readAlign,
	isColor,
	normalAngle,
} from "./values";
import { LABEL_LOOK_KEYS, PinShape, readLabelLook, readLook } from "../look";
import { readCompareText } from "../compare/compare";
import { DEFAULT_OFFSET, readOverlayPlace } from "../overlays";

/** The newest block format this version reads. An absent `format:` means 1. */
export const SCENE_FORMAT = 1;

const SCENE_KEYS = new Set([
	"format",
	"id",
	"picture",
	"size",
	"scale",
	"calibrated",
	"grid",
	"units",
	"travel",
	"calendar",
	"view-size",
	"align",
	"layers",
	"default",
	"landmarks",
	"views",
	"shown-view",
	"look",
	"overlays",
	"tours",
	"compare",
]);
const WINDOW_KEYS = new Set(["format", "show", "focus", "zoom", "view", "study", "tour", "compare", "view-size", "align"]);
const TOUR_KEYS = new Set(["name", "zoom", "stops"]);
const STOP_KEYS = new Set(["stop", "text", "zoom"]);
const LANDMARK_KEYS = new Set([
	"at",
	"area",
	"path",
	"label",
	"aliases",
	"link",
	"icon",
	"layer",
	"id",
	"zoom",
	"color",
	"size",
	"pin-shape",
	"pin-background",
	"icon-color",
	...Object.keys(LABEL_LOOK_KEYS),
	"status",
	"number",
	"terrain",
	"width",
]);
const LAYER_KEYS = new Set([
	"name",
	"image",
	"frame",
	"on-top",
	"drawing",
	"grid",
	"fog",
	"soft",
	"cleared",
	"color",
	"weight",
	"major",
	"labels",
	"rule",
	"at",
	"size",
	"scale",
	"opacity",
	"hidden",
	"locked",
	"zoom",
]);
const STUDY_MODES: StudyMode[] = ["reveal", "where", "what"];

type Record_ = Record<string, unknown>;

/** A value YAML gave as text, a number or true/false, as text; "" for anything else. */
const scalar = (value: unknown): string => (typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : "");

const isRecord = (value: unknown): value is Record_ =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Text as written, or "" for nothing. Numbers count: a label can be 7. */
function text(value: unknown): string {
	if (typeof value === "string") return value.trim();
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	return "";
}

/** A list of names: a YAML list, or one name. */
function names(value: unknown): string[] {
	const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
	return list.map(text).filter(Boolean);
}

function yesNo(value: unknown): boolean | null {
	if (typeof value === "boolean") return value;
	if (value === "yes" || value === "true") return true;
	if (value === "no" || value === "false") return false;
	return null;
}

class Checker {
	problems: Problem[] = [];

	error(where: string, message: string): void {
		this.problems.push({ severity: "error", where, message });
	}

	warn(where: string, message: string): void {
		this.problems.push({ severity: "warning", where, message });
	}

	unknownKeys(record: Record_, known: Set<string>, where: string): void {
		for (const key of Object.keys(record)) {
			if (!known.has(key)) this.warn(where ? `${where}, ${key}` : key, "isn't a setting Landmarks knows, so it's ignored.");
		}
	}

	/** An optional value read with `read`: null when absent, or when wrong (with a warning). */
	optional<T>(record: Record_, key: string, read: (value: unknown) => Read<T>, where = key): T | null {
		const value = record[key];
		if (value === undefined || value === null || value === "") return null;
		const result = read(value);
		if ("problem" in result) {
			this.warn(where, `${result.problem} It's ignored for now.`);
			return null;
		}
		return result.value;
	}

	/** An optional positive number. */
	number(record: Record_, key: string, where = key): number | null {
		const value = record[key];
		if (value === undefined || value === null || value === "") return null;
		const n = positive(value);
		if (n === null) this.warn(where, "should be a number above 0. It's ignored for now.");
		return n;
	}
}

/** Reads a scene block's parsed YAML. `parsed` is whatever the YAML held. */
export function validateScene(parsed: unknown): ReadResult {
	const check = new Checker();
	if (parsed === null || parsed === undefined) {
		check.error("", "The block is empty. Give it a picture: picture: My map.png");
		return { block: null, problems: check.problems };
	}
	if (!isRecord(parsed)) {
		check.error("", "The block should be settings, one per line, such as picture: My map.png");
		return { block: null, problems: check.problems };
	}

	const format = parsed.format === undefined ? 1 : positive(parsed.format);
	if (format === null || !Number.isInteger(format)) {
		check.error("format", "should be a whole number, such as 1.");
		return { block: null, problems: check.problems };
	}
	if (format > SCENE_FORMAT) {
		check.error("format", `is ${format}, from a newer version of Anvil-Landmarks. Update the plugin to show this scene.`);
		return { block: null, problems: check.problems };
	}

	const isWindow = parsed.show !== undefined;
	if (isWindow && parsed.picture !== undefined) {
		check.error("", "A block shows its own picture or another note's scene, not both. Remove picture or show.");
		return { block: null, problems: check.problems };
	}
	const block = isWindow ? readWindow(parsed, format, check) : readScene(parsed, format, check);
	return { block, problems: check.problems };
}

function readWindow(record: Record_, format: number, check: Checker): SceneWindow | null {
	check.unknownKeys(record, WINDOW_KEYS, "");
	const show = text(record.show);
	if (!show) {
		check.error("show", "should name the note holding the scene, such as show: \"[[Saltmarsh]]\".");
		return null;
	}
	let study: StudyMode | null = null;
	if (record.study !== undefined && record.study !== null) {
		const mode = text(record.study).toLowerCase();
		if (STUDY_MODES.includes(mode as StudyMode)) study = mode as StudyMode;
		else check.warn("study", "should be reveal, where or what. It's ignored for now.");
	}
	return {
		kind: "window",
		format,
		show,
		focus: text(record.focus),
		zoom: check.number(record, "zoom"),
		view: text(record.view),
		study,
		tour: text(record.tour),
		compare: readCompareOf(record, check),
		viewSize: readViewSizeOf(record, check),
		align: check.optional(record, "align", readAlign) ?? "center",
	};
}

/** `compare: Old map | New map`: the two sides a scene or window opens compared. */
function readCompareOf(record: Record_, check: Checker): { left: string; right: string } | null {
	const value = record.compare;
	if (value === undefined || value === null || value === "") return null;
	const read = readCompareText(value);
	if (!read) check.warn("compare", "should be two views or layers with a bar between, such as Old map | New map. It's ignored for now.");
	return read;
}

/** How big a scene or window shows, or null to take the picture's shape. */
function readViewSizeOf(record: Record_, check: Checker): ViewSize | null {
	return check.optional(record, "view-size", readViewSize);
}

/**
 * A scene's name for links, `[[Note#id]]`: its id, with the characters a link can't
 * hold made dashes. "" for none.
 */
export function cleanSceneId(value: string): string {
	return value
		.trim()
		.replace(/[#|^[\]\\/:]+/g, "-")
		.replace(/\s+/g, " ");
}

function sceneIdOf(record: Record_, check: Checker): string {
	const written = text(record.id);
	const id = cleanSceneId(written);
	if (id !== written) check.warn("id", `can't hold # | ^ [ ] \\ / or :, so it's read as "${id}".`);
	return id;
}

function readScene(record: Record_, format: number, check: Checker): Scene | null {
	check.unknownKeys(record, SCENE_KEYS, "");
	const picture = text(record.picture);
	if (!picture) {
		check.error("picture", "is missing. Name the picture to show, such as picture: My map.png");
		return null;
	}

	const scene: Scene = {
		kind: "scene",
		format,
		id: sceneIdOf(record, check),
		picture,
		size: check.optional(record, "size", readSize),
		scale: check.optional(record, "scale", readScale),
		calibrated: check.optional(record, "calibrated", readCalibration),
		units: text(record.units),
		travel: names(record.travel),
		viewSize: readViewSizeOf(record, check),
		align: check.optional(record, "align", readAlign) ?? "center",
		layers: [],
		defaultLayers: null,
		landmarks: [],
		views: {},
		viewOverlays: {},
		look: record.look === undefined || record.look === null ? null : readLook(record.look, (where, message) => check.warn(where, message)),
		overlays: [],
		tours: [],
		compare: readCompareOf(record, check),
	};

	scene.layers = readLayers(record.layers, check, "layers");
	// A grid written for the whole scene, as the first versions did, is a grid layer on top.
	const grid = check.optional(record, "grid", readGrid);
	const views = readViews(record.views, check);
	scene.views = views.layers;
	scene.viewOverlays = views.overlays;
	if (Object.keys(views.settings).length) scene.viewSettings = views.settings;
	const shown = text(record["shown-view"]);
	if (shown) scene.shownView = shown;
	const calendar = text(record.calendar);
	if (calendar) scene.calendar = calendar;
	if (grid) {
		let name = "Grid";
		for (let n = 2; scene.layers.some((l) => l.name === name); n++) name = `Grid ${n}`;
		scene.layers.push({ ...BLANK_LAYER, name, content: { kind: "grid", grid, style: { ...DEFAULT_GRID_STYLE } } });
		// It showed in every view, so every view shows it.
		for (const view of Object.keys(scene.views)) scene.views[view].push(name);
	}
	if (record.default !== undefined && record.default !== null) scene.defaultLayers = readLayers(record.default, check, "default");
	scene.landmarks = readLandmarks(record.landmarks, check);
	scene.overlays = readOverlays(record.overlays, check);
	scene.tours = readTours(record.tours, check);
	crossCheck(scene, check);
	return scene;
}

function listOf(value: unknown, key: string, check: Checker): unknown[] {
	if (value === undefined || value === null) return [];
	if (Array.isArray(value)) return value;
	check.warn(key, "should be a list, each item starting with a dash. It's ignored for now.");
	return [];
}

const BLANK_LAYER: Omit<Layer, "name" | "content"> = { at: { x: 0, y: 0 }, size: null, scale: null, opacity: 1, hidden: false, locked: false, zoom: null };


/** A grid layer's style: its color, line weight, heavier lines and coordinates. What can't be read is the default. */
function readGridStyle(item: Record_, where: string, check: Checker): GridStyle {
	const style: GridStyle = { ...DEFAULT_GRID_STYLE };
	const color = text(item.color);
	if (color) {
		if (isColor(color)) style.color = color;
		else check.warn(`${where}, color`, "should be a color, such as #3a5a8a or black. It's ignored for now.");
	}
	if (item.weight !== undefined && item.weight !== null) {
		const n = Number(item.weight);
		if (Number.isFinite(n) && n > 0 && n <= 20) style.weight = n;
		else check.warn(`${where}, weight`, "should be a line width in pixels, from 0.5 to 20. It's ignored for now.");
	}
	if (item.major !== undefined && item.major !== null) {
		const n = Number(item.major);
		if (Number.isInteger(n) && n >= 2) style.major = n;
		else check.warn(`${where}, major`, "should be how many cells between heavier lines, 2 or more. It's ignored for now.");
	}
	if (item.labels !== undefined && item.labels !== null) {
		const on = yesNo(item.labels);
		if (on === null) check.warn(`${where}, labels`, "should be true or false. It's ignored for now.");
		style.labels = on ?? false;
	}
	const rule = text(item.rule);
	if (rule) {
		const read = readGridRule(rule);
		if (read) style.rule = read;
		else check.warn(`${where}, rule`, "should be straight, steps or alternate. Distances are measured straight for now.");
	}
	return style;
}

function readLayers(value: unknown, check: Checker, key: string): Layer[] {
	const layers: Layer[] = [];
	listOf(value, key, check).forEach((item, index) => {
		const where = `${key}, item ${index + 1}`;
		if (!isRecord(item)) {
			check.warn(where, "should be a layer's settings, starting with its name. It's skipped.");
			return;
		}
		check.unknownKeys(item, LAYER_KEYS, where);
		const name = text(item.name);
		if (!name) {
			check.warn(where, "has no name, so views and landmarks can't refer to it. It's skipped.");
			return;
		}
		if (layers.some((l) => l.name === name)) {
			check.warn(where, `has the same name as an earlier layer, "${name}". It's skipped.`);
			return;
		}
		const image = text(item.image);
		const frame = text(item.frame);
		const drawing = text(item.drawing);
		const hasGrid = item.grid !== undefined && item.grid !== null;
		// `fog: true` before any brushing, then the strokes file's path.
		const fogFlag = item.fog === undefined || item.fog === null ? null : yesNo(item.fog);
		const fogFile = fogFlag === null ? text(item.fog) : "";
		const hasFog = fogFlag === true || fogFile !== "";
		if ([image, frame, drawing, hasGrid, hasFog].filter(Boolean).length > 1) {
			check.warn(where, "names more than one of a picture (image:), a frame, a drawing, a grid and fog. A layer holds one: it's skipped.");
			return;
		}
		// A frame, as earlier versions had one, is a picture on top stretched over the whole picture.
		let content: LayerContent = image
			? { kind: "image", file: image }
			: frame
				? { kind: "image", file: frame, onTop: true, stretched: true, wasFrame: true }
				: drawing
					? { kind: "drawing", file: drawing }
					: hasFog
						? { kind: "fog", file: fogFile, cleared: names(item.cleared), color: text(item.color), soft: softOf(item.soft, `${where}, soft`, check) }
						: { kind: "group" };
		if (hasGrid) {
			const grid = readGrid(item.grid);
			if ("problem" in grid) {
				check.warn(`${where}, grid`, `${grid.problem} The layer is skipped.`);
				return;
			}
			content = { kind: "grid", grid: grid.value, style: readGridStyle(item, where, check) };
		}
		let opacity = 1;
		if (item.opacity !== undefined && item.opacity !== null) {
			const n = Number(item.opacity);
			if (Number.isFinite(n) && n >= 0 && n <= 1) opacity = n;
			else check.warn(`${where}, opacity`, "should be from 0 (invisible) to 1 (solid). It's ignored for now.");
		}
		const flag = (key: string): boolean => {
			if (item[key] === undefined || item[key] === null) return false;
			const value = yesNo(item[key]);
			if (value === null) check.warn(`${where}, ${key}`, "should be true or false. It's ignored for now.");
			return value ?? false;
		};
		if (content.kind === "image") {
			if (flag("on-top")) content.onTop = true;
			if (typeof item.size === "string" && item.size.trim().toLowerCase() === "picture") content.stretched = true;
		} else if (item["on-top"] !== undefined) {
			check.warn(`${where}, on-top`, "is for a picture layer. It's ignored.");
		}
		const stretched = content.kind === "image" && content.stretched === true;
		layers.push({
			name,
			content,
			at: stretched ? { x: 0, y: 0 } : (check.optional(item, "at", readPoint, `${where}, at`) ?? { x: 0, y: 0 }),
			size: stretched ? null : check.optional(item, "size", readSize, `${where}, size`),
			scale: check.optional(item, "scale", readScale, `${where}, scale`),
			opacity,
			hidden: flag("hidden"),
			locked: flag("locked"),
			zoom: check.optional(item, "zoom", readZoomRange, `${where}, zoom`),
		});
	});
	return layers;
}

/** A fog's soft edges: `soft: 30` pixels, `soft: true` for the usual, else sharp. */
export const SOFT_FOG = 24;

function softOf(value: unknown, where: string, check: Checker): number {
	if (value === undefined || value === null || value === "" || value === false) return 0;
	if (value === true) return SOFT_FOG;
	const n = typeof value === "number" ? value : Number(value);
	if (Number.isFinite(n) && n >= 0) return n;
	check.warn(where, "should be how far the edges fade, in picture pixels, such as 24, or true. The edges stay sharp for now.");
	return 0;
}

function readLandmarks(value: unknown, check: Checker): BlockLandmark[] {
	const landmarks: BlockLandmark[] = [];
	listOf(value, "landmarks", check).forEach((item, index) => {
		const where = `landmarks, item ${index + 1}`;
		if (!isRecord(item)) {
			check.warn(where, "should be a landmark's settings, starting with at, area or path. It's skipped.");
			return;
		}
		check.unknownKeys(item, LANDMARK_KEYS, where);
		const shapes = (["at", "area", "path"] as const).filter((key) => item[key] !== undefined && item[key] !== null);
		if (shapes.length !== 1) {
			check.warn(
				where,
				shapes.length === 0
					? "has no place: give it at (a point), area or path. It's skipped."
					: `has more than one place (${shapes.join(", ")}). Give it one. It's skipped.`
			);
			return;
		}
		const key = shapes[0];
		let shape: BlockLandmark["shape"];
		if (key === "at") {
			const at = readPoint(item.at);
			if ("problem" in at) return check.warn(`${where}, at`, `${at.problem} The landmark is skipped.`);
			shape = { kind: "point", at: at.value };
		} else {
			const points = readPoints(item[key], key === "area" ? 3 : 2);
			if ("problem" in points) return check.warn(`${where}, ${key}`, `${points.problem} The landmark is skipped.`);
			shape = { kind: key, points: points.value };
		}
		const id = text(item.id);
		if (id && landmarks.some((l) => l.id === id)) {
			check.warn(`${where}, id`, `"${id}" is already used by an earlier landmark, so this one has none.`);
		}
		const labelLook = readLabelLook(item, "", (key, message) => check.warn(`${where}, ${key}`, message));
		landmarks.push({
			shape,
			label: text(item.label),
			aliases: names(item.aliases),
			link: text(item.link),
			icon: check.optional(item, "icon", readIcon, `${where}, icon`),
			layer: text(item.layer),
			id: id && !landmarks.some((l) => l.id === id) ? id : "",
			zoom: check.optional(item, "zoom", readZoomRange, `${where}, zoom`),
			color: colorOf(item.color, `${where}, color`, check),
			size: check.optional(item, "size", readPinSize, `${where}, size`),
			...pinShapeOf(check.optional(item, "pin-shape", readLandmarkPinShape, `${where}, pin-shape`)),
			...ownColor("pinBackground", colorOf(item["pin-background"], `${where}, pin-background`, check)),
			...ownColor("iconColor", colorOf(item["icon-color"], `${where}, icon-color`, check)),
			status: check.optional(item, "status", readStatus, `${where}, status`),
			number: text(item.number),
			terrain: key === "at" ? "" : text(item.terrain),
			width: key === "path" ? check.number(item, "width", `${where}, width`) : null,
			...(labelLook ? { labelLook } : {}),
		});
		if (key === "at" && text(item.terrain)) check.warn(`${where}, terrain`, "is for areas and paths: a point has no ground to cover. It's ignored.");
		if (key !== "path" && item.width !== undefined && item.width !== null) check.warn(`${where}, width`, "is a road's width, for paths only. It's ignored.");
	});
	return landmarks;
}

const VIEW_KEYS = new Set(["layers", "overlays", "layer-settings", "overlay-settings"]);
const LAYER_SETTING_KEYS = new Set(["opacity", "zoom", "grid", "color", "weight", "major", "labels", "rule", "soft"]);
const OVERLAY_SETTING_KEYS = new Set(["at", "width", "turned"]);
/** Words that set something back to none, or to its default, in a view's own settings. */
const NONE = new Set(["none", "all", "every", "default", "off"]);

/** A view's own settings for one layer, as written: what each is checked against comes later, by the layer's kind. */
function readLayerSettings(item: Record_, where: string, check: Checker): LayerSettings {
	check.unknownKeys(item, LAYER_SETTING_KEYS, where);
	const s: LayerSettings = {};
	const style: Partial<GridStyle> = {};
	if (item.opacity !== undefined && item.opacity !== null) {
		const raw = scalar(item.opacity).trim();
		const n = raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw);
		if (Number.isFinite(n) && n >= 0 && n <= 1) s.opacity = n;
		else check.warn(`${where}, opacity`, "should be from 0 (invisible) to 1 (solid), or 0% to 100%. It's ignored for now.");
	}
	if (item.zoom !== undefined && item.zoom !== null) {
		if (NONE.has(scalar(item.zoom).trim().toLowerCase())) s.zoom = null;
		else {
			const read = readZoomRange(item.zoom);
			if ("problem" in read) check.warn(`${where}, zoom`, `${read.problem} It's ignored for now.`);
			else s.zoom = read.value;
		}
	}
	if (item.grid !== undefined && item.grid !== null) {
		const read = readGrid(item.grid);
		if ("problem" in read) check.warn(`${where}, grid`, `${read.problem} It's ignored for now.`);
		else s.grid = read.value;
	}
	if (item.color !== undefined && item.color !== null) {
		const color = text(item.color);
		if (!color || NONE.has(color.toLowerCase())) s.color = "";
		else if (isColor(color)) s.color = color;
		else check.warn(`${where}, color`, "should be a color, such as #3a5a8a or black. It's ignored for now.");
	}
	if (item.weight !== undefined && item.weight !== null) {
		const n = Number(item.weight);
		if (Number.isFinite(n) && n > 0 && n <= 20) style.weight = n;
		else check.warn(`${where}, weight`, "should be a line width in pixels, from 0.5 to 20. It's ignored for now.");
	}
	if (item.major !== undefined && item.major !== null) {
		const n = Number(item.major);
		if (NONE.has(scalar(item.major).trim().toLowerCase()) || n === 0) style.major = null;
		else if (Number.isInteger(n) && n >= 2) style.major = n;
		else check.warn(`${where}, major`, "should be how many cells between heavier lines, 2 or more, or none. It's ignored for now.");
	}
	if (item.labels !== undefined && item.labels !== null) {
		const on = yesNo(item.labels);
		if (on === null) check.warn(`${where}, labels`, "should be true or false. It's ignored for now.");
		else style.labels = on;
	}
	const rule = text(item.rule);
	if (rule) {
		const read = readGridRule(rule);
		if (read) style.rule = read;
		else check.warn(`${where}, rule`, "should be straight, steps or alternate. It's ignored for now.");
	}
	if (Object.keys(style).length) s.style = style;
	if (item.soft !== undefined && item.soft !== null) s.soft = softOf(item.soft, `${where}, soft`, check);
	return s;
}

/** A view's own settings for one overlay. */
function readOverlaySettings(item: Record_, where: string, check: Checker): OverlaySettings {
	check.unknownKeys(item, OVERLAY_SETTING_KEYS, where);
	const s: OverlaySettings = {};
	const place = check.optional(item, "at", readOverlayPlace, `${where}, at`);
	if (place) {
		s.corner = place.corner;
		s.offset = place.offset;
	}
	if (item.width !== undefined && item.width !== null) {
		const n = Number(item.width);
		if (NONE.has(scalar(item.width).trim().toLowerCase())) s.width = null;
		else if (Number.isFinite(n) && n >= 8) s.width = Math.round(n);
		else check.warn(`${where}, width`, "should be a width in pixels on screen, 8 or more, or default. It's ignored for now.");
	}
	if (item.turned !== undefined && item.turned !== null) {
		const n = Number(scalar(item.turned).trim().replace(/\s*(?:°|deg(?:rees)?)$/i, ""));
		if (Number.isFinite(n)) s.turned = normalAngle(n);
		else check.warn(`${where}, turned`, "should be degrees clockwise, such as 15 or -30. It's ignored for now.");
	}
	return s;
}

/** A view's own settings, each layer's or overlay's by name, from `layer-settings:` or `overlay-settings:`. */
function readOwnSettings<T>(value: unknown, where: string, check: Checker, read: (item: Record_, where: string, check: Checker) => T): Record<string, T> {
	const out: Record<string, T> = {};
	if (value === undefined || value === null) return out;
	if (!isRecord(value)) {
		check.warn(where, "should be names, each with the settings this view gives it. They're ignored for now.");
		return out;
	}
	for (const [name, item] of Object.entries(value)) {
		if (!isRecord(item)) {
			check.warn(`${where}, ${name}`, "should be settings, such as opacity: 0.3. It's ignored for now.");
			continue;
		}
		out[name] = read(item, `${where}, ${name}`, check);
	}
	return out;
}

/**
 * Views, each the layers it shows (`Player: [Routes]`), or in the long form the layers
 * and the overlays it shows (`GM: { layers: [Routes, Notes], overlays: [Compass] }`).
 */
function readViews(
	value: unknown,
	check: Checker
): { layers: Record<string, string[]>; overlays: Record<string, string[]>; settings: Record<string, ViewSettings> } {
	const layers: Record<string, string[]> = {};
	const overlays: Record<string, string[]> = {};
	const settings: Record<string, ViewSettings> = {};
	if (value === undefined || value === null) return { layers, overlays, settings };
	if (!isRecord(value)) {
		check.warn("views", "should be view names, each with the layers it shows, such as Player: [Routes]. They're ignored for now.");
		return { layers, overlays, settings };
	}
	for (const [name, item] of Object.entries(value)) {
		if (isRecord(item)) {
			check.unknownKeys(item, VIEW_KEYS, `views, ${name}`);
			layers[name] = names(item.layers);
			if (item.overlays !== undefined) overlays[name] = names(item.overlays);
			const own: ViewSettings = {
				layers: readOwnSettings(item["layer-settings"], `views, ${name}, layer-settings`, check, readLayerSettings),
				overlays: readOwnSettings(item["overlay-settings"], `views, ${name}, overlay-settings`, check, readOverlaySettings),
			};
			if (Object.keys(own.layers).length || Object.keys(own.overlays).length) settings[name] = own;
		} else {
			layers[name] = names(item);
		}
	}
	return { layers, overlays, settings };
}

/**
 * Tours: each a name, a zoom for its stops, and the stops, each a landmark's name or,
 * in the long form, `stop:` with `text:` and `zoom:` of its own. Which landmark a stop
 * means is worked out as the tour is taken, since note landmarks come and go.
 */
function readTours(value: unknown, check: Checker): Tour[] {
	const tours: Tour[] = [];
	listOf(value, "tours", check).forEach((item, index) => {
		const where = `tours, item ${index + 1}`;
		if (!isRecord(item)) {
			check.warn(where, "should be a tour with a name and stops. It's skipped.");
			return;
		}
		check.unknownKeys(item, TOUR_KEYS, where);
		const name = text(item.name);
		if (!name) return check.warn(where, "has no name. It's skipped.");
		if (tours.some((t) => t.name.toLowerCase() === name.toLowerCase())) return check.warn(where, `is a second tour called ${name}. It's skipped.`);
		const stops: TourStop[] = [];
		listOf(item.stops, `${where}, stops`, check).forEach((stop, n) => {
			const at = `${where}, stop ${n + 1}`;
			if (!isRecord(stop)) {
				const landmark = text(stop);
				if (landmark) stops.push({ landmark, text: "", zoom: null });
				else check.warn(at, "names no landmark. It's skipped.");
				return;
			}
			check.unknownKeys(stop, STOP_KEYS, at);
			const landmark = text(stop.stop);
			if (!landmark) return check.warn(at, "should name its landmark, such as stop: Greenhouse. It's skipped.");
			stops.push({ landmark, text: text(stop.text), zoom: check.optional(stop, "zoom", readZoomLevel, `${at}, zoom`) });
		});
		tours.push({ name, zoom: check.optional(item, "zoom", readZoomLevel, `${where}, zoom`), stops });
	});
	return tours;
}

/** Things right on their own but wrong together: a landmark on a layer that isn't there. */
function crossCheck(scene: Scene, check: Checker): void {
	const layerNames = new Set(scene.layers.map((l) => l.name));
	// Frames, as earlier versions read them, showed in every view: they still do, now that views choose them.
	const frames = scene.layers.filter((l) => l.content.kind === "image" && l.content.wasFrame);
	for (const frame of frames) if (frame.content.kind === "image") delete frame.content.wasFrame;
	scene.landmarks.forEach((landmark, index) => {
		if (landmark.layer && !layerNames.has(landmark.layer)) {
			check.warn(`landmarks, item ${index + 1}, layer`, `names a layer, "${landmark.layer}", that the scene doesn't have. It shows on the picture itself.`);
			landmark.layer = "";
		}
	});
	for (const [view, layers] of Object.entries(scene.views)) {
		const missing = layers.filter((name) => !layerNames.has(name));
		if (missing.length) check.warn(`views, ${view}`, `names layers the scene doesn't have: ${missing.join(", ")}.`);
		const known = layers.filter((name) => layerNames.has(name));
		for (const frame of frames) if (!frame.hidden && !known.includes(frame.name)) known.push(frame.name);
		// With a frame added, in the scene's order, as the editor keeps a view's layers.
		scene.views[view] = frames.length ? scene.layers.map((l) => l.name).filter((name) => known.includes(name)) : known;
	}
	// A view's own settings, for layers and overlays the scene has, of the kinds they are.
	for (const [view, own] of Object.entries(scene.viewSettings ?? {})) {
		for (const [name, settings] of Object.entries(own.layers)) {
			const layer = scene.layers.find((l) => l.name === name);
			if (!layer) {
				check.warn(`views, ${view}, layer-settings, ${name}`, "names a layer the scene doesn't have. It's ignored.");
				delete own.layers[name];
				continue;
			}
			const kind = layer.content.kind;
			// A color is a grid's lines' or fog's.
			if (kind === "grid" && settings.color !== undefined) {
				settings.style = { ...settings.style, color: settings.color };
				delete settings.color;
			}
			const wrong = [
				kind !== "grid" && (settings.grid || settings.style) ? "a grid's settings" : "",
				kind !== "fog" && kind !== "grid" && settings.color !== undefined ? "a color" : "",
				kind !== "fog" && settings.soft !== undefined ? "soft edges" : "",
			].filter(Boolean);
			if (wrong.length) check.warn(`views, ${view}, layer-settings, ${name}`, `gives ${wrong.join(" and ")}, which a layer like this doesn't have. They're ignored.`);
			if (kind !== "grid") {
				delete settings.grid;
				delete settings.style;
			}
			if (kind !== "fog" && kind !== "grid") delete settings.color;
			if (kind !== "fog") delete settings.soft;
			if (!Object.keys(settings).length) delete own.layers[name];
		}
		for (const name of Object.keys(own.overlays)) {
			const overlay = scene.overlays.find((o) => o.name === name);
			if (!overlay) {
				check.warn(`views, ${view}, overlay-settings, ${name}`, "names an overlay the scene doesn't have. It's ignored.");
				delete own.overlays[name];
			} else if (overlay.content.kind !== "image") delete own.overlays[name].turned;
		}
		if (!(view in scene.views) || (!Object.keys(own.layers).length && !Object.keys(own.overlays).length)) delete scene.viewSettings?.[view];
	}
	if (scene.viewSettings && !Object.keys(scene.viewSettings).length) delete scene.viewSettings;
	trimViewSettings(scene);
	if (scene.shownView !== undefined && !(scene.shownView in scene.views)) delete scene.shownView;
	const overlayNames = new Set(scene.overlays.map((o) => o.name));
	for (const [view, chosen] of Object.entries(scene.viewOverlays)) {
		const missing = chosen.filter((name) => !overlayNames.has(name));
		if (missing.length) check.warn(`views, ${view}, overlays`, `names overlays the scene doesn't have: ${missing.join(", ")}.`);
		scene.viewOverlays[view] = chosen.filter((name) => overlayNames.has(name));
	}
	if (scene.size) {
		const { width, height } = scene.size;
		const outside = (x: number, y: number): boolean => x < 0 || y < 0 || x > width || y > height;
		scene.landmarks.forEach((landmark, index) => {
			const points = landmark.shape.kind === "point" ? [landmark.shape.at] : landmark.shape.points;
			if (points.some((p) => outside(p.x, p.y))) {
				check.warn(`landmarks, item ${index + 1}`, `is outside the picture, which is ${width} x ${height}. It's shown where it says, off the edge.`);
			}
		});
	}
}

/** A landmark's color, or "" when it has none or it isn't one. */
function colorOf(value: unknown, where: string, check: Checker): string {
	const color = text(value);
	if (!color) return "";
	if (isColor(color)) return color;
	check.warn(where, "should be a color, such as #c0392b or teal. It's ignored for now.");
	return "";
}

const OVERLAY_KEYS = new Set(["name", "image", "scale-bar", "at", "width", "turned", "hidden", "locked"]);

function readOverlays(value: unknown, check: Checker): Overlay[] {
	const overlays: Overlay[] = [];
	listOf(value, "overlays", check).forEach((item, index) => {
		const where = `overlays, item ${index + 1}`;
		if (!isRecord(item)) {
			check.warn(where, "should be an overlay's settings: a picture (image:) or the scale bar (scale-bar: true). It's skipped.");
			return;
		}
		check.unknownKeys(item, OVERLAY_KEYS, where);
		const image = text(item.image);
		const bar = yesNo(item["scale-bar"]) === true;
		if (image && bar) {
			check.warn(where, "is both a picture and the scale bar. An overlay is one: it's skipped.");
			return;
		}
		if (!image && !bar) {
			check.warn(where, "shows nothing: give it a picture (image:) or make it the scale bar (scale-bar: true). It's skipped.");
			return;
		}
		const content: OverlayContent = image ? { kind: "image", file: image } : { kind: "scale-bar" };
		const fallback = image ? (image.split("/").pop() ?? image).replace(/\.[^.]+$/, "") : "Scale bar";
		const name = text(item.name) || fallback;
		if (overlays.some((o) => o.name === name)) {
			check.warn(where, `has the same name as an earlier overlay, "${name}". It's skipped.`);
			return;
		}
		const { corner, offset } = check.optional(item, "at", readOverlayPlace, `${where}, at`) ?? {
			corner: image ? "top right" : "bottom left",
			offset: { ...DEFAULT_OFFSET },
		};
		let hidden = false;
		if (item.hidden !== undefined && item.hidden !== null) {
			const on = yesNo(item.hidden);
			if (on === null) check.warn(`${where}, hidden`, "should be true or false. It's ignored for now.");
			hidden = on ?? false;
		}
		let locked = false;
		if (item.locked !== undefined && item.locked !== null) {
			const on = yesNo(item.locked);
			if (on === null) check.warn(`${where}, locked`, "should be true or false. It's ignored for now.");
			locked = on ?? false;
		}
		const overlay: Overlay = { name, content, corner, offset, width: check.number(item, "width", `${where}, width`), hidden, locked };
		if (item.turned !== undefined && item.turned !== null) {
			const degrees = Number(scalar(item.turned).trim().replace(/\s*(?:°|deg(?:rees)?)$/i, ""));
			if (!image) check.warn(`${where}, turned`, "turns a picture: the scale bar stays straight. It's ignored.");
			else if (!Number.isFinite(degrees)) check.warn(`${where}, turned`, "should be degrees clockwise, such as 15 or -30. It's ignored for now.");
			else if (normalAngle(degrees)) overlay.turned = normalAngle(degrees);
		}
		overlays.push(overlay);
	});
	return overlays;
}

/** "steps", "alternate", "straight", and the ways people say them. */
export function readGridRule(value: string): GridRule | null {
	const word = value.trim().toLowerCase();
	if (["straight", "euclidean", "crow"].includes(word)) return "straight";
	if (["steps", "step", "diagonal steps", "hex steps", "chebyshev"].includes(word)) return "steps";
	if (["alternate", "alternating", "alternating diagonals", "5-10-5", "1-2-1"].includes(word)) return "alternate";
	return null;
}

/** A landmark's own pin background or icon color, kept off it when it has none. */
function ownColor<K extends "pinBackground" | "iconColor">(key: K, color: string): Partial<Record<K, string>> {
	return color ? ({ [key]: color } as Partial<Record<K, string>>) : {};
}

/** A landmark's own pin shape, kept off it when it has none. */
function pinShapeOf(shape: PinShape | null): { pinShape?: PinShape } {
	return shape ? { pinShape: shape } : {};
}
