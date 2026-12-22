/**
 * What every scene viewer shares: the settings they all follow (where the toolbar sits,
 * what the mouse buttons do, the vault's style), the viewers on screen, which scenes hide
 * their resolved landmarks, and the sizes the viewer's parts agree on.
 */

import { Look, blankLook } from "../look";
import { MouseButtons, ToolbarPlace } from "../settings";
import type { SceneViewer } from "./viewer";

/** Where every viewer's toolbar sits: the setting, shared by all of them. */
let toolbarPlace: ToolbarPlace = "over";
/** The viewers on screen, so a change of the setting moves their toolbars at once. */
export const liveViewers = new Set<SceneViewer>();

/**
 * The viewers showing a scene, for the scene sidebar to measure on and find landmarks
 * in: those in notes and tabs, not the editor's canvas.
 */
export function viewersOf(path: string, index: number): SceneViewer[] {
	return [...liveViewers].filter((v) => v.showing(path, index));
}

/** Sets where toolbars sit, and moves the toolbars of the viewers already showing. */
export function setToolbarPlace(place: ToolbarPlace): void {
	if (place === toolbarPlace) return;
	toolbarPlace = place;
	for (const viewer of liveViewers) viewer.placeToolbar();
}

/** Where toolbars sit now. */
export const currentToolbarPlace = (): ToolbarPlace => toolbarPlace;

/** What the wheel and the other mouse buttons do: the settings, shared by every viewer. */
let mouse: MouseButtons = { wheel: "modifier", middleButton: "pan", rightButton: "none" };

export function setMouseButtons(buttons: MouseButtons): void {
	mouse = { wheel: buttons.wheel, middleButton: buttons.middleButton, rightButton: buttons.rightButton };
}

/** What the wheel and the other mouse buttons do now. */
export const mouseButtons = (): MouseButtons => mouse;

/** How landmarks look in every scene: the setting, which a scene's own look changes. */
let vaultLook: Look = blankLook();

/** The vault's look, as settings have it. */
export const currentVaultLook = (): Look => vaultLook;

/** Sets the vault's look, and redraws the look of the viewers already showing. */
export function setLook(look: Look): void {
	vaultLook = { ...look };
	for (const viewer of liveViewers) viewer.applyLook();
}

/** One step of the zoom buttons and keys. */
export const STEP = 1.25;
/** How far, in screen pixels, a press moves before it's a drag rather than a click. */
export const DRAG_START = 4;
/** How near, in screen pixels, a click on an area's first corner closes it. */
export const CLOSE_NEAR = 10;

/** A toolbar toggle shown on or off, to the eye and to screen readers. */
export function setActive(button: HTMLElement | null, on: boolean): void {
	button?.toggleClass("is-active", on);
	button?.setAttr("aria-pressed", String(on));
}

/** Scenes hiding their resolved landmarks, by note path and scene: set from the sidebar, for this session. */
const hidingResolved = new Set<string>();
export const sceneKey = (path: string, index: number): string => `${index}:${path}`;

export function hidesResolved(path: string, index: number): boolean {
	return hidingResolved.has(sceneKey(path, index));
}

/** Hides or shows a scene's resolved landmarks, in every viewer showing it. */
export function setHideResolved(path: string, index: number, hide: boolean): void {
	if (hide) hidingResolved.add(sceneKey(path, index));
	else hidingResolved.delete(sceneKey(path, index));
	for (const viewer of viewersOf(path, index)) viewer.applyReview();
}
