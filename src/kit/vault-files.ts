// Generated from anvil-kit 1.16.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Writing files in the vault the same way in every Anvil plugin: folders made as
 * needed, never written over, named safely. Each plugin used to carry its own
 * ensureFolder and numbered-path loop.
 */

import { App, normalizePath } from "obsidian";
import { freePath, safeFileName } from "./paths";

/** Makes a folder and any folders it's in. Nothing happens for one already there. */
export async function ensureFolder(app: App, folder: string): Promise<void> {
	const clean = normalizePath(folder);
	if (!clean || clean === "/") return;
	let path = "";
	for (const part of clean.split("/")) {
		path = path ? `${path}/${part}` : part;
		if (!app.vault.getAbstractFileByPath(path)) await app.vault.createFolder(path);
	}
}

/**
 * Writes a new file in a folder, never over one already there ("Name 2" instead),
 * and returns its path. Text or bytes; the name is made safe first.
 */
export async function writeUnique(app: App, folder: string, name: string, extension: string, data: string | ArrayBuffer): Promise<string> {
	await ensureFolder(app, folder);
	const path = freePath(normalizePath(`${folder}/${safeFileName(name, "Untitled")}.${extension}`), (p) => app.vault.getAbstractFileByPath(p) !== null);
	if (typeof data === "string") await app.vault.create(path, data);
	else await app.vault.createBinary(path, data);
	return path;
}

/** Whether two files' bytes are the same. */
export function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
	if (a.byteLength !== b.byteLength) return false;
	const x = new Uint8Array(a);
	const y = new Uint8Array(b);
	for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
	return true;
}
