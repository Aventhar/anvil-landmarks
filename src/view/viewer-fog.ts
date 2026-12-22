/**
 * Fog in the scene viewer: hiding the landmarks under it, and clearing it in a scene's own tab,
 * by areas or with a brush, with undo.
 */

import { TFile } from "obsidian";
import { FogContent, Layer, Point, Scene } from "../scene/types";
import { toPicture } from "./camera";
import { refKey, shownLandmarks } from "./landmarks";
import { anchorOf } from "./shapes";
import { findPicture } from "./picture";
import { areaAt, clearedAreas, fogLayers, FogStroke, readFogFile, thinStroke, toggleArea, underFog } from "../fog/fog";
import { FogShown, showStroke } from "../fog/fog-draw";
import { FogPanel, FogSession } from "../fog/fog-panel";
import { sceneKey, setActive, viewersOf } from "./viewer-shared";
import type { SceneViewer } from "./viewer";

/**
 * Fog being cleared, by scene: kept while the scene is drawn again after each change,
 * so the panel stays open, with what can be undone.
 */
const fogSessions = new Map<string, FogSession>();
const fogUndo = new Map<string, FogSnapshot[]>();
const FOG_UNDO_LIMIT = 30;

/** A fog layer as it was before a change, to undo it. */
interface FogSnapshot {
	layer: string;
	cleared: string[];
	strokes: FogStroke[];
}

/** Opens the fog panel on a scene: in the tabs showing it now, and in the next one drawn. */
export function clearFogIn(path: string, index: number): void {
	const key = sceneKey(path, index);
	if (!fogSessions.has(key)) fogSessions.set(key, { layer: "", tool: "areas", brush: 60 });
	for (const viewer of viewersOf(path, index)) viewer.fog.resumeFog();
}

/** Fog: what it hides, and clearing it in a scene's own tab. */
export class ViewerFog {
	fogButton: HTMLElement | null = null;
	fogPanel: FogPanel | null = null;
	/** Fog strokes read from their files, by the file's path; a layer without a file yet, by "layer:" and its name. */
	private fogStrokes = new Map<string, FogStroke[]>();
	private fogReading = new Set<string>();
	/** Each fog layer's mask as last drawn, by layer name, to brush into. */
	fogMasks = new Map<string, SVGMaskElement>();
	fogPress: { id: number; layer: string; stroke: FogStroke; path: SVGPathElement | null } | null = null;
	private fogSaving: Promise<void> = Promise.resolve();

	constructor(private viewer: SceneViewer) {}

	private fogKey(): string | null {
		return this.viewer.sceneIndex === null ? null : sceneKey(this.viewer.options.sourcePath, this.viewer.sceneIndex);
	}

	/** Where a fog layer's strokes are kept: its file's path, or its name before it has one. */
	private fogStrokesKey(layer: Layer & { content: FogContent }): string {
		const file = layer.content.file ? findPicture(this.viewer.options.app, layer.content.file, this.viewer.options.sourcePath) : null;
		return file ? file.path : `layer:${layer.name}`;
	}

	/** A fog layer's strokes, read from its file the first time. */
	private strokesOf(layer: Layer & { content: FogContent }): FogStroke[] {
		const key = this.fogStrokesKey(layer);
		const known = this.fogStrokes.get(key);
		if (known) return known;
		const file = key.startsWith("layer:") ? null : this.viewer.options.app.vault.getFileByPath(key);
		if (file) this.readFog(file);
		return [];
	}

	/** Reads a fog file's strokes, then draws the fog and the landmarks again. */
	readFog(file: TFile): void {
		if (this.fogReading.has(file.path)) return;
		this.fogReading.add(file.path);
		void this.viewer.options.app.vault
			.cachedRead(file)
			.then((text) => {
				this.fogStrokes.set(file.path, readFogFile(text));
				this.viewer.drawLayers();
				this.applyFog();
			})
			.finally(() => this.fogReading.delete(file.path));
	}

	fogShown(layer: Layer): FogShown {
		if (layer.content.kind !== "fog") return { areas: [], strokes: [] };
		const fog = { ...layer, content: layer.content };
		return { areas: clearedAreas(this.viewer.options.scene, this.viewer.notes(), fog.content.cleared), strokes: this.strokesOf(fog) };
	}

	/** The scene as drawn: the fog layer being cleared shows even when the view hides it. */
	withFogShown(scene: Scene): Scene {
		const target = this.fogPanel?.open ? this.fogTarget()?.name : undefined;
		if (!target) return scene;
		return { ...scene, layers: scene.layers.map((l) => (l.name === target && l.hidden ? { ...l, hidden: false } : l)) };
	}

	/** The fog layer the panel is clearing. */
	private fogTarget(): (Layer & { content: FogContent }) | null {
		const layers = fogLayers(this.viewer.options.scene);
		return layers.find((l) => l.name === this.fogPanel?.session.layer) ?? layers[0] ?? null;
	}

	/**
	 * Hides the landmarks under fog: those whose pin is under a fog layer shown. While
	 * fog is being cleared they show, faintly. Not in the editor, where all are worked on.
	 */
	applyFog(): void {
		if (!this.viewer.marksEl) return;
		const clearing = this.fogPanel?.open ?? false;
		this.viewer.rootEl?.toggleClass("is-fog-editing", clearing);
		this.viewer.viewportEl?.toggleClass("is-fog-brushing", clearing && this.fogPanel?.session.tool !== "areas");
		const target = clearing ? this.fogTarget()?.name : undefined;
		const layers = this.viewer.options.editing ? [] : fogLayers(this.viewer.options.scene).filter((l) => !l.hidden || l.name === target);
		const notes = this.viewer.notes();
		const fogs = layers.map((l) => ({ areas: clearedAreas(this.viewer.options.scene, notes, l.content.cleared), strokes: this.strokesOf(l) }));
		const fogged = new Set<string>();
		if (fogs.length) {
			for (const { ref, landmark } of shownLandmarks(this.viewer.options.scene, notes)) {
				const at = anchorOf(landmark.shape);
				if (fogs.some((f) => underFog(at, f.areas, f.strokes))) fogged.add(refKey(ref));
			}
		}
		for (const el of [...Array.from(this.viewer.marksEl.children), ...Array.from(this.viewer.shapesEl.children)]) {
			const key = el.getAttribute("data-key");
			el.classList.toggle("is-fogged", key !== null && fogged.has(key));
		}
	}

	/** Opens the fog panel, or opens it again after the scene was drawn again with it open. */
	startFog(): void {
		const key = this.fogKey();
		if (!key || !this.viewer.options.fog || this.viewer.options.editing || !this.viewer.areaEl) return;
		if (!fogSessions.has(key)) fogSessions.set(key, { layer: "", tool: "areas", brush: 60 });
		this.resumeFog();
	}

	/** Opens the panel if fog is being cleared on this scene: in a tab, once the picture is in. */
	resumeFog(): void {
		const key = this.fogKey();
		const session = key ? fogSessions.get(key) : undefined;
		if (!key || !session || !this.viewer.options.fog || this.viewer.options.editing || !this.viewer.picture || this.fogPanel?.open) return;
		const layers = fogLayers(this.viewer.options.scene);
		if (!layers.length) return;
		this.viewer.measure.stopMeasuring();
		this.viewer.popup.closePopup();
		if (this.viewer.studyPanel?.open) this.viewer.studyPanel.close();
		if (this.viewer.tourPanel?.open) this.viewer.tourPanel.close();
		if (!layers.some((l) => l.name === session.layer)) session.layer = layers[0].name;
		this.fogPanel = new FogPanel(
			{
				parent: this.viewer.areaEl,
				layers: () => fogLayers(this.viewer.options.scene),
				changed: (next) => {
					fogSessions.set(key, next);
					this.viewer.drawLayers();
					this.applyFog();
				},
				canUndo: () => (fogUndo.get(key)?.length ?? 0) > 0,
				undo: () => void this.undoFog(),
				coverAll: () => void this.coverAllFog(),
				closed: () => {
					fogSessions.delete(key);
					this.fogPanel = null;
					setActive(this.fogButton, false);
					this.viewer.drawLayers();
					this.applyFog();
				},
			},
			{ ...session }
		);
		this.fogPanel.show();
		setActive(this.fogButton, true);
		this.viewer.drawLayers();
		this.applyFog();
	}

	/** Keeps a fog layer as it is now, to undo the change about to be made. */
	private rememberFog(layer: Layer & { content: FogContent }): void {
		const key = this.fogKey();
		if (!key) return;
		const list = fogUndo.get(key) ?? [];
		list.push({ layer: layer.name, cleared: [...layer.content.cleared], strokes: [...this.strokesOf(layer)] });
		if (list.length > FOG_UNDO_LIMIT) list.shift();
		fogUndo.set(key, list);
	}

	/** Saves a fog layer's strokes, one save after another, and shows them now. */
	private saveFogStrokes(layer: Layer & { content: FogContent }, strokes: FogStroke[]): void {
		const host = this.viewer.options.fog;
		const picture = this.viewer.picture;
		if (!host || !picture) return;
		this.fogStrokes.set(this.fogStrokesKey(layer), strokes);
		this.viewer.drawLayers();
		this.applyFog();
		this.fogPanel?.draw();
		this.fogSaving = this.fogSaving.then(() => host.saveStrokes(layer.name, strokes, picture)).catch(() => undefined);
	}

	/** Clears the area clicked, or covers it again if it's clear. */
	clearArea(at: Point): void {
		const layer = this.fogTarget();
		const host = this.viewer.options.fog;
		if (!layer || !host) return;
		const notes = this.viewer.notes();
		const areas = shownLandmarks(this.viewer.options.scene, notes).flatMap(({ ref, landmark }) => (landmark.shape.kind === "area" ? [{ ref, points: landmark.shape.points }] : []));
		const ref = areaAt(at, areas);
		if (!ref) return;
		this.rememberFog(layer);
		const cleared = toggleArea(this.viewer.options.scene, notes, layer.content.cleared, ref);
		// Shown now; the scene is drawn again when the note is written.
		layer.content.cleared = cleared;
		this.viewer.drawLayers();
		this.applyFog();
		this.fogPanel?.draw();
		void host.change(layer.name, (content) => (content.cleared = cleared));
	}

	fogDown(event: PointerEvent, start: Point): boolean {
		const panel = this.fogPanel;
		if (!panel?.open || panel.session.tool === "areas" || !this.viewer.picture || event.button !== 0) return false;
		const layer = this.fogTarget();
		if (!layer) return false;
		const stroke: FogStroke = { mode: panel.session.tool, width: panel.session.brush / this.viewer.camera.zoom, points: [toPicture(this.viewer.camera, start)] };
		const mask = this.fogMasks.get(layer.name);
		this.fogPress = { id: event.pointerId, layer: layer.name, stroke, path: mask ? showStroke(mask, stroke, null) : null };
		return true;
	}

	fogMove(point: Point): void {
		const press = this.fogPress;
		if (!press) return;
		const at = toPicture(this.viewer.camera, point);
		const last = press.stroke.points[press.stroke.points.length - 1];
		if (Math.hypot(at.x - last.x, at.y - last.y) < press.stroke.width / 8) return;
		press.stroke.points.push(at);
		const mask = this.fogMasks.get(press.layer);
		if (mask) press.path = showStroke(mask, press.stroke, press.path);
	}

	fogUp(commit: boolean): void {
		const press = this.fogPress;
		this.fogPress = null;
		const layer = fogLayers(this.viewer.options.scene).find((l) => l.name === press?.layer);
		if (!press || !layer || !commit) {
			this.viewer.drawLayers();
			return;
		}
		const stroke = { ...press.stroke, points: thinStroke(press.stroke.points, press.stroke.width / 8) };
		this.rememberFog(layer);
		this.saveFogStrokes(layer, [...this.strokesOf(layer), stroke]);
	}

	private async undoFog(): Promise<void> {
		const key = this.fogKey();
		const host = this.viewer.options.fog;
		const last = key ? fogUndo.get(key)?.pop() : undefined;
		const layer = last ? fogLayers(this.viewer.options.scene).find((l) => l.name === last.layer) : undefined;
		if (!last || !layer || !host) return;
		if (JSON.stringify(this.strokesOf(layer)) !== JSON.stringify(last.strokes)) this.saveFogStrokes(layer, last.strokes);
		if (JSON.stringify(layer.content.cleared) !== JSON.stringify(last.cleared)) {
			layer.content.cleared = last.cleared;
			this.viewer.drawLayers();
			this.applyFog();
			await this.fogSaving;
			await host.change(layer.name, (content) => (content.cleared = last.cleared));
		}
		this.fogPanel?.draw();
	}

	/** Fog back over everything: no areas cleared, no strokes. Undo brings it back. */
	private async coverAllFog(): Promise<void> {
		const layer = this.fogTarget();
		const host = this.viewer.options.fog;
		if (!layer || !host) return;
		this.rememberFog(layer);
		if (this.strokesOf(layer).length) this.saveFogStrokes(layer, []);
		if (layer.content.cleared.length) {
			layer.content.cleared = [];
			this.viewer.drawLayers();
			this.applyFog();
			await this.fogSaving;
			await host.change(layer.name, (content) => (content.cleared = []));
		}
		this.fogPanel?.draw();
	}
}
