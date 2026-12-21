/**
 * A window onto another note's scene: what a window block shows, and what
 * Anvil-Landmarks' `render` draws for another plugin (anvil-kit's contracts/landmarks.ts).
 * It finds the note `show:` names and the first scene in it, shows it through the
 * window's view, at its zoom and centered on its focus, and stays live: the scene's
 * note changing, or its note landmarks, draws it again where it was looking.
 */

import { tourNamed } from "./tour/tour";
import { readCompareText } from "./compare/compare";
import { App, Component, TAbstractFile, TFile, debounce } from "obsidian";
import { SceneWindowSpec } from "./kit/contracts/landmarks";
import { SceneTarget } from "./editor/save";
import { drawProblems } from "./problems-view";
import { sceneIndexFor, sceneLinkParts } from "./scene/scene-link";
import { findSceneFences } from "./scene/fences";
import { readSceneBlock } from "./scene/read";
import { BlockLandmark, Problem, ReviewStatus, Scene, ViewerAlign, ViewSize } from "./scene/types";
import { LandmarkRef } from "./view/landmarks";
import { NoteLandmarkIndex } from "./view/note-index";
import { SceneViewer } from "./view/viewer";
import { contractPlace, findFocus, linkPath, windowScene } from "./window-plan";

/** What a window needs from the plugin. */
export interface WindowHost {
	app: App;
	noteIndex: NoteLandmarkIndex;
	openInTab(file: TFile, index: number): Promise<void>;
	/** Null on mobile, where scenes aren't edited. */
	editScene: ((target: SceneTarget) => void) | null;
	/** Opens the scene sidebar on a scene. */
	showSidebar(target: SceneTarget): void;
	/** Resolves and reopens landmarks from their popup. */
	setStatus?: (target: SceneTarget, ref: LandmarkRef, landmark: BlockLandmark, status: ReviewStatus) => void;
	/** Copies a link to a landmark, from its popup. */
	copyLink?: (target: SceneTarget, ref: LandmarkRef, landmark: BlockLandmark) => void;
}

/**
 * A scene in a note, and which scene block it is: the one with the id given, or the
 * first for none. Null when there's no such scene.
 */
export async function sceneIn(app: App, file: TFile, id = ""): Promise<{ scene: Scene; index: number } | null> {
	const text = await app.vault.cachedRead(file);
	const scenes: Array<{ scene: Scene; index: number }> = [];
	for (const fence of findSceneFences(text)) {
		const { block } = readSceneBlock(fence.source);
		if (block?.kind === "scene") scenes.push({ scene: block, index: fence.index });
	}
	const at = sceneIndexFor(
		scenes.map((s) => s.scene.id),
		id
	);
	return scenes[at] ?? null;
}

/** A window block's size and place, which the suite's contract doesn't carry (yet). */
export interface WindowPlace {
	viewSize: ViewSize | null;
	align: ViewerAlign;
	/** A tour to open on, by name, or "". */
	tour?: string;
	/** Two sides to open compared, over the scene's own. */
	compare?: { left: string; right: string } | null;
}

export function drawWindow(
	host: WindowHost,
	el: HTMLElement,
	spec: SceneWindowSpec,
	sourcePath: string,
	owner: Component,
	place?: WindowPlace
): Promise<void> {
	// From the contract, the size and place are written as in a block.
	const asked = place ? { ...place, problems: [] } : contractPlace(spec);
	const { viewSize, align } = asked;
	const { app } = host;
	el.addClass("anvil-landmarks");
	const holder = el.createDiv({ cls: "lm-window" });
	const life = owner.addChild(new Component());
	let viewer: SceneViewer | null = null;
	let shownPath: string | null = null;
	/** Bumped with each draw, so a slow read never draws over a newer one. */
	let drawing = 0;

	const notice = (text: string): void => {
		holder.createDiv({ cls: "lm-viewer-notice lm-viewer-notice-error", text });
	};

	const draw = async (): Promise<void> => {
		const turn = ++drawing;
		const path = linkPath(spec.show);
		const sceneId = sceneLinkParts(spec.show).scene;
		const file = path ? app.metadataCache.getFirstLinkpathDest(path, sourcePath) : null;
		const found = file && file.extension === "md" ? await sceneIn(app, file, sceneId) : null;
		if (turn !== drawing) return;
		const camera = viewer?.currentCamera() ?? null;
		if (viewer) life.removeChild(viewer);
		viewer = null;
		holder.empty();
		shownPath = file?.path ?? null;
		if (!file) {
			notice(`This window shows "${path}", but there's no such note. Check the name after show:.`);
			return;
		}
		if (!found) {
			notice(
				sceneId
					? `This window shows the scene "${sceneId}" in "${file.basename}", but no scene there has that id. Check the name after the #.`
					: `This window shows "${file.basename}", but it has no scene. A window shows the first scene in a note, or the one named after a #.`
			);
			return;
		}
		const notes = host.noteIndex.forScene(file.path, found.index, found.scene.id).landmarks;
		const { scene, problems } = windowScene(found.scene, { view: spec.view ?? "", viewSize, align });
		problems.unshift(...asked.problems);
		const focus = spec.focus ? findFocus(scene, notes, spec.focus) : null;
		if (spec.focus && !focus) problems.push(`No landmark in the scene goes by "${spec.focus}", so the window shows the whole picture.`);
		const tour = place?.tour ?? spec.tour ?? "";
		const compare = place?.compare ?? (spec.compare ? readCompareText(spec.compare) : null);
		if (spec.compare && !place && !compare) problems.push(`"${spec.compare}" isn't two sides to compare, such as Old map | New map.`);
		if (tour && !tourNamed(scene, tour)) problems.push(`The scene has no tour called "${tour}".`);
		const target: SceneTarget = { file, index: found.index };
		viewer = life.addChild(
			new SceneViewer(holder, {
				app,
				scene,
				sourcePath: file.path,
				inTab: false,
				notes,
				camera,
				start: { focus, zoom: spec.zoom ?? null, study: spec.study ?? null, tour: tour || null, compare },
				openInTab: () => void host.openInTab(file, found.index),
				edit: host.editScene ? () => host.editScene?.(target) : undefined,
				sidebar: () => host.showSidebar(target),
				setStatus: host.setStatus ? (ref, landmark, status) => host.setStatus?.(target, ref, landmark, status) : undefined,
				copyLink: host.copyLink ? (ref, landmark) => host.copyLink?.(target, ref, landmark) : undefined,
			})
		);
		if (problems.length) {
			drawProblems(
				holder,
				problems.map((message): Problem => ({ severity: "warning", where: "", message })),
				true
			);
		}
		await viewer.ready;
	};

	const redraw = debounce(() => void draw(), 300, true);
	const concerns = (file: TAbstractFile, oldPath?: string): boolean =>
		// The note shown changed, moved or went; or, while none is shown, perhaps it came.
		shownPath === null || file.path === shownPath || oldPath === shownPath;
	life.registerEvent(app.vault.on("modify", (file) => concerns(file) && redraw()));
	life.registerEvent(app.vault.on("create", (file) => shownPath === null && concerns(file) && redraw()));
	life.registerEvent(app.vault.on("delete", (file) => concerns(file) && redraw()));
	life.registerEvent(app.vault.on("rename", (file, oldPath) => concerns(file, oldPath) && redraw()));
	host.noteIndex.onChange((scenes) => {
		if (shownPath && scenes.has(shownPath)) redraw();
	}, life);
	// Settled once first drawn: a PDF export waits for it.
	return draw();
}
