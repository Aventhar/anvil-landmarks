/**
 * A view's own settings for its layers and overlays. Every view shows the scene's
 * layers and overlays as set, unless it changes some of their settings for itself: fog
 * faint for the game master and solid for the players, a grid in another color, the
 * compass in another corner. A view keeps only what differs, so a setting it leaves
 * alone follows the scene's.
 *
 * Shown, a view's settings are laid over the scene's (`applyView`). Changed while a
 * view is shown, the settings that now differ from the scene's are kept as the view's
 * own and the scene's are left as they were (`foldView`). Plain code, no Obsidian.
 */

import { Corner, Grid, GridStyle, Layer, Overlay, Point, Scene, ZoomRange } from "./types";
import { shownView } from "./views";

/** What a view can set for one of its layers. Which apply depends on the layer: a grid's, fog's. */
export interface LayerSettings {
	opacity?: number;
	/** The zooms it shows at; null for every zoom. */
	zoom?: ZoomRange | null;
	/** A grid's cells: their kind, size, dots, where they're lined up and how they're turned. */
	grid?: Grid;
	/** A grid's look and how it's measured on. */
	style?: Partial<GridStyle>;
	/** Fog's color; "" for the usual. */
	color?: string;
	/** How far fog's edges fade. */
	soft?: number;
}

/** What a view can set for one of its overlays. */
export interface OverlaySettings {
	corner?: Corner;
	offset?: Point;
	/** null for the default width. */
	width?: number | null;
	turned?: number;
}

export interface ViewSettings {
	layers: Record<string, LayerSettings>;
	overlays: Record<string, OverlaySettings>;
}

const GRID_STYLE_KEYS: Array<keyof GridStyle> = ["color", "weight", "major", "labels", "rule"];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const copy = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

/** A layer's settings as they are, of the kinds it has. */
function layerSettings(layer: Layer): LayerSettings {
	const s: LayerSettings = { opacity: layer.opacity, zoom: layer.zoom };
	const { content } = layer;
	if (content.kind === "grid") {
		s.grid = content.grid;
		s.style = content.style;
	}
	if (content.kind === "fog") {
		s.color = content.color;
		s.soft = content.soft;
	}
	return s;
}

/** Sets a layer's settings, those of its kind, leaving the rest. */
function setLayer(layer: Layer, s: LayerSettings): void {
	if (s.opacity !== undefined) layer.opacity = s.opacity;
	if (s.zoom !== undefined) layer.zoom = copy(s.zoom);
	const { content } = layer;
	if (content.kind === "grid") {
		if (s.grid) content.grid = { ...copy(s.grid) };
		if (s.style) content.style = { ...content.style, ...copy(s.style) };
	}
	if (content.kind === "fog") {
		if (s.color !== undefined) content.color = s.color;
		if (s.soft !== undefined) content.soft = s.soft;
	}
}

/** The settings of `edited` that differ from `base`'s, or null for none. */
function layerDifference(base: Layer, edited: Layer): LayerSettings | null {
	const a = layerSettings(base);
	const b = layerSettings(edited);
	const d: LayerSettings = {};
	if (!same(a.opacity, b.opacity)) d.opacity = b.opacity;
	if (!same(a.zoom, b.zoom)) d.zoom = copy(b.zoom ?? null);
	if (b.grid && a.grid && !same(a.grid, b.grid)) d.grid = copy(b.grid);
	if (b.style && a.style) {
		const style: Partial<GridStyle> = {};
		for (const key of GRID_STYLE_KEYS) if (!same(a.style[key], b.style[key])) Object.assign(style, { [key]: copy(b.style[key]) });
		if (Object.keys(style).length) d.style = style;
	}
	if (b.color !== undefined && !same(a.color, b.color)) d.color = b.color;
	if (b.soft !== undefined && !same(a.soft, b.soft)) d.soft = b.soft;
	return Object.keys(d).length ? d : null;
}

function overlaySettings(o: Overlay): OverlaySettings {
	return { corner: o.corner, offset: o.offset, width: o.width, turned: o.turned ?? 0 };
}

function setOverlay(o: Overlay, s: OverlaySettings): void {
	if (s.corner !== undefined) o.corner = s.corner;
	if (s.offset !== undefined) o.offset = { ...s.offset };
	if (s.width !== undefined) o.width = s.width;
	if (s.turned !== undefined) {
		if (s.turned && o.content.kind === "image") o.turned = s.turned;
		else delete o.turned;
	}
}

function overlayDifference(base: Overlay, edited: Overlay): OverlaySettings | null {
	const a = overlaySettings(base);
	const b = overlaySettings(edited);
	const d: OverlaySettings = {};
	// A place is a corner and how far in from it: one setting.
	if (!same(a.corner, b.corner) || !same(a.offset, b.offset)) {
		d.corner = b.corner;
		d.offset = { ...(b.offset as Point) };
	}
	if (!same(a.width, b.width)) d.width = b.width;
	if (!same(a.turned, b.turned)) d.turned = b.turned;
	return Object.keys(d).length ? d : null;
}

/** A view's own settings, or null for a view that has none. */
export function settingsOf(scene: Scene, view: string): ViewSettings | null {
	const s = scene.viewSettings?.[view];
	return s && (Object.keys(s.layers).length || Object.keys(s.overlays).length) ? s : null;
}

/** Whether a view sets anything of its own for a layer, or for an overlay. */
export function viewChanges(scene: Scene, view: string, kind: "layer" | "overlay", name: string): boolean {
	const s = scene.viewSettings?.[view];
	return !!s && name in (kind === "layer" ? s.layers : s.overlays);
}

/**
 * The scene as a view shows it: a copy, with the view's settings over the scene's. The
 * layers and overlays it shows are another matter: `showView` sets those.
 */
/**
 * The scene each copy from `applyView` was made from: kept aside, not on the copy, so
 * it's never written, compared or copied with it.
 */
const bases = new WeakMap<Scene, Scene>();

/** The scene without any view's own settings: what `applyView` worked from, or the scene itself. */
export const unviewed = (scene: Scene): Scene => bases.get(scene) ?? scene;

export function applyView(scene: Scene, view: string): Scene {
	const out = copy(scene);
	bases.set(out, unviewed(scene));
	const s = scene.viewSettings?.[view];
	if (!s) return out;
	for (const layer of out.layers) if (s.layers[layer.name]) setLayer(layer, s.layers[layer.name]);
	for (const overlay of out.overlays) if (s.overlays[overlay.name]) setOverlay(overlay, s.overlays[overlay.name]);
	return out;
}

/** The scene as it's shown now: with the shown view's settings, if it has any. Otherwise the scene itself. */
export function viewed(scene: Scene): Scene {
	const view = shownView(scene);
	return view && settingsOf(scene, view) ? applyView(scene, view) : scene;
}

/**
 * After a change made to `edited` (the scene as `view` shows it, from `applyView`):
 * the settings that now differ from `base`'s become the view's own, and the layers and
 * overlays get the scene's settings back. Everything else changed stays changed: what's
 * added, removed, shown, locked, or renamed elsewhere. Returns `edited`, changed so.
 */
export function foldView(base: Scene, edited: Scene, view: string): Scene {
	const own: ViewSettings = { layers: {}, overlays: {} };
	for (const layer of edited.layers) {
		const was = base.layers.find((l) => l.name === layer.name && l.content.kind === layer.content.kind);
		if (!was) continue;
		const d = layerDifference(was, layer);
		if (d) own.layers[layer.name] = d;
		setLayer(layer, layerSettings(was));
	}
	for (const overlay of edited.overlays) {
		const was = base.overlays.find((o) => o.name === overlay.name);
		if (!was) continue;
		const d = overlayDifference(was, overlay);
		if (d) own.overlays[overlay.name] = d;
		setOverlay(overlay, overlaySettings(was));
	}
	const all = { ...(edited.viewSettings ?? {}) };
	// The view may have been renamed or deleted by the change itself.
	if (view in edited.views) {
		if (Object.keys(own.layers).length || Object.keys(own.overlays).length) all[view] = own;
		else delete all[view];
	}
	if (Object.keys(all).length) edited.viewSettings = all;
	else delete edited.viewSettings;
	return edited;
}

/**
 * Makes a change to a scene, view by view: while a view with settings of its own, or
 * any view, is shown, the change is made to the scene as that view shows it, and
 * settings changed become the view's own. With `allViews`, or no view shown, it's the
 * scene's. Returns the scene changed: `scene` itself, or a new one.
 */
export function changeViewed(scene: Scene, change: (scene: Scene) => void, allViews = false): Scene {
	const view = allViews ? "" : shownView(scene);
	if (!view) {
		change(scene);
		return scene;
	}
	const edited = applyView(scene, view);
	change(edited);
	return foldView(scene, edited, view);
}

/** Drops a view's own settings for a layer or an overlay: it shows the scene's again. */
export function clearViewSettings(scene: Scene, view: string, kind: "layer" | "overlay", name: string): void {
	const s = scene.viewSettings?.[view];
	if (!s) return;
	delete (kind === "layer" ? s.layers : s.overlays)[name];
	if (!Object.keys(s.layers).length && !Object.keys(s.overlays).length) delete scene.viewSettings?.[view];
	if (scene.viewSettings && !Object.keys(scene.viewSettings).length) delete scene.viewSettings;
}

/** Makes a view's own settings for a layer or an overlay the scene's, for every view. */
export function settingsForEveryView(scene: Scene, view: string, kind: "layer" | "overlay", name: string): void {
	const s = scene.viewSettings?.[view];
	if (!s) return;
	if (kind === "layer") {
		const layer = scene.layers.find((l) => l.name === name);
		if (layer && s.layers[name]) setLayer(layer, s.layers[name]);
	} else {
		const overlay = scene.overlays.find((o) => o.name === name);
		if (overlay && s.overlays[name]) setOverlay(overlay, s.overlays[name]);
	}
	clearViewSettings(scene, view, kind, name);
}

/** Shows a view's layers, and its overlays if it chooses them, as showView does. */
function showViewOn(scene: Scene, view: string): void {
	const names = scene.views[view];
	if (!names) return;
	for (const layer of scene.layers) layer.hidden = !names.includes(layer.name);
	const overlays = scene.viewOverlays[view];
	if (overlays) for (const overlay of scene.overlays) overlay.hidden = !overlays.includes(overlay.name);
	scene.shownView = view;
}

/**
 * For the scene editor: the scene as `view` shows it, its layers and overlays shown as
 * the view shows them, to edit that view's own settings. What it was without them is
 * kept with it, for `settled`. An empty view edits the scene's own settings.
 */
export function editView(scene: Scene, view: string): Scene {
	const plain = settled(scene);
	if (!view || !(view in plain.views)) return plain;
	const base = copy(plain);
	showViewOn(base, view);
	const edited = applyView(base, view);
	edited.editing = { view, base };
	return edited;
}

/** The scene with a view's edited settings made its own again: what's written. The scene itself when not editing a view. */
export function settled(scene: Scene): Scene {
	if (!scene.editing) return scene;
	const { view, base } = scene.editing;
	const edited = copy(scene);
	delete edited.editing;
	return foldView(copy(base), edited, view);
}

/** In the editor, while editing a view: a layer or overlay set back to every view's settings. */
export function sameAsEveryView(scene: Scene, kind: "layer" | "overlay", name: string): void {
	const editing = scene.editing;
	if (!editing) return;
	if (kind === "layer") {
		const was = editing.base.layers.find((l) => l.name === name);
		const layer = scene.layers.find((l) => l.name === name);
		if (was && layer) setLayer(layer, layerSettings(was));
	} else {
		const was = editing.base.overlays.find((o) => o.name === name);
		const overlay = scene.overlays.find((o) => o.name === name);
		if (was && overlay) setOverlay(overlay, overlaySettings(was));
	}
	clearViewSettings(scene, editing.view, kind, name);
	clearViewSettings(editing.base, editing.view, kind, name);
}

/** In the editor, while editing a view: a layer's or overlay's settings, as the view has them, made every view's. */
export function useForEveryView(scene: Scene, kind: "layer" | "overlay", name: string): void {
	const editing = scene.editing;
	if (!editing) return;
	if (kind === "layer") {
		const was = editing.base.layers.find((l) => l.name === name);
		const layer = scene.layers.find((l) => l.name === name);
		if (was && layer) setLayer(was, layerSettings(layer));
	} else {
		const was = editing.base.overlays.find((o) => o.name === name);
		const overlay = scene.overlays.find((o) => o.name === name);
		if (was && overlay) setOverlay(was, overlaySettings(overlay));
	}
	clearViewSettings(scene, editing.view, kind, name);
	clearViewSettings(editing.base, editing.view, kind, name);
}

/** In the editor, while editing a view: whether a layer or overlay differs from every view's settings now. */
export function differsInView(scene: Scene, kind: "layer" | "overlay", name: string): boolean {
	const base = scene.editing?.base;
	if (!base) return false;
	if (kind === "layer") {
		const was = base.layers.find((l) => l.name === name);
		const layer = scene.layers.find((l) => l.name === name);
		return !!was && !!layer && layerDifference(was, layer) !== null;
	}
	const was = base.overlays.find((o) => o.name === name);
	const overlay = scene.overlays.find((o) => o.name === name);
	return !!was && !!overlay && overlayDifference(was, overlay) !== null;
}

/** In the editor, while editing a view: a rename made to the scene as it was too, so the settings follow it. */
export function renameInBase(scene: Scene, kind: "layer" | "overlay", old: string, name: string): void {
	const base = scene.editing?.base;
	if (!base) return;
	const item = kind === "layer" ? base.layers.find((l) => l.name === old) : base.overlays.find((o) => o.name === old);
	if (item) item.name = name;
}

/**
 * Each view's own settings kept to what differs from the scene's, in the order of the
 * layers and overlays: as a block is read, so writing it back changes nothing.
 */
export function trimViewSettings(scene: Scene): void {
	for (const view of Object.keys(scene.viewSettings ?? {})) {
		const edited = foldView(scene, applyView(scene, view), view);
		if (edited.viewSettings?.[view]) (scene.viewSettings ??= {})[view] = edited.viewSettings[view];
		else delete scene.viewSettings?.[view];
	}
	if (scene.viewSettings && !Object.keys(scene.viewSettings).length) delete scene.viewSettings;
}
