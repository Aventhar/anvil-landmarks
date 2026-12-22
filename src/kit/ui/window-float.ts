// Generated from anvil-kit 1.16.0. Do not edit: change anvil-kit, then run its `npm run sync`.
// The editors of Anvil-Layouts, Anvil-Landmarks and Anvil-Chronicles each open in a
// window of their own this way.
import { Platform } from "obsidian";

/**
 * Keeps the editor's own window a regular window when Obsidian is full screen.
 *
 * On macOS a window opened from a full-screen window is given a full-screen space of
 * its own, whatever size was asked for — so the editor, which wants to sit beside the
 * note it styles, would take over the screen instead. Attaching it to the window it
 * was opened from, as Obsidian's own Settings window is, keeps it a floating window
 * in that same space. The cost is that it stays in front of that window.
 *
 * Obsidian's API says nothing about a popout's native window, so this reaches
 * Electron directly. Anything missing — mobile, another platform, a future Obsidian
 * without the remote module — leaves the window exactly as Obsidian made it.
 */

interface Bounds {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface NativeWindow {
	id: number;
	isFullScreen(): boolean;
	setFullScreen(flag: boolean): void;
	setParentWindow(parent: NativeWindow | null): void;
	getBounds(): Bounds;
	setBounds(bounds: Bounds): void;
	on(event: string, listener: () => void): void;
	removeListener(event: string, listener: () => void): void;
	isDestroyed(): boolean;
}

interface Remote {
	BrowserWindow: {
		getAllWindows(): NativeWindow[];
		getFocusedWindow(): NativeWindow | null;
	};
	getCurrentWindow(): NativeWindow;
}

function electronRemote(): Remote | null {
	if (!Platform.isDesktopApp || !Platform.isMacOS) return null;
	try {
		// Through the window's require, not an import: bundling it would fail, and its
		// absence has to be survivable.
		const load = (window as unknown as { require?: (id: string) => unknown }).require;
		const remote = load?.("@electron/remote") as Remote | undefined;
		return remote?.BrowserWindow ? remote : null;
	} catch {
		return null;
	}
}

/**
 * Runs `open`, which opens a popout, and — only if the window it was opened from is
 * full screen — keeps the new window a regular one floating over it, at `size`.
 */
export function openFloatingOverFullScreen<T>(
	open: () => T,
	size: { width: number; height: number }
): T {
	const remote = electronRemote();
	if (!remote) return open();

	let origin: NativeWindow;
	let before: Set<number>;
	try {
		const focused = remote.BrowserWindow.getFocusedWindow();
		origin = focused && !focused.isDestroyed() ? focused : remote.getCurrentWindow();
		if (!origin.isFullScreen()) return open();
		before = new Set(remote.BrowserWindow.getAllWindows().map((w) => w.id));
	} catch {
		return open();
	}

	const result = open();
	void float(remote, origin, before, size).catch(() => {
		// Left as Obsidian made it: full screen, but working.
	});
	return result;
}

async function float(
	remote: Remote,
	origin: NativeWindow,
	before: Set<number>,
	size: { width: number; height: number }
): Promise<void> {
	// The native window can lag the leaf by a moment.
	let win: NativeWindow | undefined;
	for (let i = 0; i < 80 && !win; i++) {
		win = remote.BrowserWindow.getAllWindows().find((w) => !before.has(w.id));
		if (!win) await pause(25);
	}
	if (!win || win.isDestroyed() || origin.isDestroyed()) return;
	const target = win;

	target.setParentWindow(origin);

	// macOS takes the window full screen on its own schedule — sometimes before it can
	// be caught, sometimes a moment after. So for a few seconds, any move to full
	// screen is undone as it lands, and the window centered again once it is back.
	const center = (): void => {
		if (target.isDestroyed() || origin.isDestroyed() || target.isFullScreen()) return;
		const area = origin.getBounds();
		const width = Math.min(size.width, area.width - 80);
		const height = Math.min(size.height, area.height - 80);
		target.setBounds({
			x: Math.round(area.x + (area.width - width) / 2),
			y: Math.round(area.y + (area.height - height) / 2),
			width,
			height,
		});
	};
	const leave = (): void => {
		if (!target.isDestroyed() && target.isFullScreen()) target.setFullScreen(false);
	};

	target.on("enter-full-screen", leave);
	target.on("leave-full-screen", center);
	leave();
	center();

	await pause(4000);
	if (target.isDestroyed()) return;
	// After this, full screen is the user's own choice again.
	target.removeListener("enter-full-screen", leave);
	target.removeListener("leave-full-screen", center);
	leave();
	center();
}

function pause(ms: number): Promise<void> {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}
