// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Exports and imports, as every Anvil plugin shows them: an export is a file in the
 * Exports folder inside the Anvil folder, and an import is chosen from the vault's
 * files, those in the Exports folder first. See exchange.ts for the files' shape.
 */

import { App, Notice, Setting, TFile } from "obsidian";
import { ExchangeKind, importedName, packExchange, readExchange } from "../exchange";
import { PaletteColor, readPaletteFile } from "../palette";
import type { PaletteStore } from "../palette-store";
import { writeUnique } from "../vault-files";
import { VaultFileModal } from "./pickers";

/**
 * Writes an export to a new file in the folder, never over one already there ("Name 2"
 * instead), and says where. Returns its path.
 */
export async function writeExport(app: App, folder: string, name: string, data: string | ArrayBuffer, extension = "json"): Promise<string> {
	const path = await writeUnique(app, folder, name || "Export", extension, data);
	new Notice(`Exported to ${path}.`);
	return path;
}

/** Packs contents as this kind and writes them; see writeExport. */
export function exportAs(app: App, folder: string, name: string, kind: ExchangeKind, body: Record<string, unknown>): Promise<string> {
	return writeExport(app, folder, name, packExchange(kind, body));
}

/** A file of exports from the vault: by default .json, those in the Exports folder first, newest first. */
export class ExchangeFileModal extends VaultFileModal {
	constructor(app: App, what: string, exportsFolder: string, onPick: (file: TFile) => void | Promise<void>, extension = "json") {
		super(app, {
			match: (f) => f.path.toLowerCase().endsWith(`.${extension}`),
			placeholder: `Find a file of ${what} (.${extension})`,
			firstFolder: exportsFolder,
			empty: `No .${extension} files in this vault. Put the export in the vault first.`,
			onPick,
		});
	}
}

/**
 * Chooses a file and reads it as this kind, then hands over its contents. A file that
 * isn't one is said, and nothing more happens.
 */
export function importAs(app: App, exportsFolder: string, kind: ExchangeKind, use: (body: Record<string, unknown>) => void | Promise<void>): void {
	new ExchangeFileModal(app, kind.what, exportsFolder, async (file) => {
		const read = readExchange(await app.vault.read(file), kind);
		if ("problem" in read) {
			new Notice(read.problem);
			return;
		}
		try {
			await use(read.body);
		} catch (err) {
			new Notice(`Couldn't import: ${err instanceof Error ? err.message : String(err)}`);
		}
	}).open();
}

/** The suite's palette, as an export: its named colors. */
export const COLORS_EXCHANGE: ExchangeKind = { kind: "anvil/colors", format: 1, what: "named colors", plugin: "Anvil plugin" };

/**
 * Adds colors to the palette. One it has already, the same, is skipped. One whose id
 * it has with another value comes in as "Name (imported)", so yours keeps its look.
 * Returns how many were added.
 */
export async function importColors(palette: PaletteStore, incoming: PaletteColor[]): Promise<{ added: number; renamed: string[] }> {
	const merged = await palette.merge(incoming);
	const renamed: string[] = [];
	for (const { theirs } of merged.conflicts) {
		const names = new Set(palette.colors().map((c) => c.name.toLowerCase()));
		const name = importedName(theirs.name, (n) => names.has(n.toLowerCase()));
		await palette.add(name, theirs.value);
		renamed.push(name);
	}
	return { added: merged.added.length + renamed.length, renamed };
}

/**
 * Export and Import buttons for the palette, on a settings row. An import reads an
 * export of named colors, or another vault's palette.json itself.
 */
export function paletteExchangeButtons(setting: Setting, app: App, palette: PaletteStore, exportsFolder: () => string, changed: () => void): void {
	setting.addButton((b) =>
		b
			.setButtonText("Export")
			.setDisabled(palette.colors().length === 0)
			.onClick(() => {
				const colors = palette.colors().map(({ id, name, value }) => ({ id, name, value }));
				void exportAs(app, exportsFolder(), "Colors", COLORS_EXCHANGE, { colors });
			})
	);
	setting.addButton((b) =>
		b
			.setButtonText("Import…")
			.setDisabled(palette.readOnly)
			.onClick(() =>
				new ExchangeFileModal(app, COLORS_EXCHANGE.what, exportsFolder(), async (file) => {
					const text = await app.vault.read(file);
					const asExport = readExchange(text, COLORS_EXCHANGE);
					// A palette file has colors and no kind: read as one.
					const read = readPaletteFile("problem" in asExport ? text : JSON.stringify({ colors: asExport.body.colors }));
					if (!read.colors.length) {
						new Notice("problem" in asExport ? asExport.problem : "This file has no colors in it.");
						return;
					}
					const { added, renamed } = await importColors(palette, read.colors);
					new Notice(
						added === 0
							? "You have every color in this file already."
							: `Imported ${added} color${added === 1 ? "" : "s"}` + (renamed.length ? `; already used names came in as ${renamed.join(", ")}.` : ".")
					);
					changed();
				}).open()
			)
	);
}
