// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Following the Anvil folder: every Anvil plugin but Anvil-Tools uses Anvil-Tools' folder
 * unless the user turns that off, and moves its own files when it changes. Each plugin
 * used to carry the same hundred-odd lines of this; now it gives an AnvilFolderFollower
 * what's its own (where its folder is saved, which subfolders are its) and the rest is here.
 */

import { Notice, normalizePath, Plugin, TFile, Vault } from "obsidian";
import type { AnvilToolsApi } from "./contracts/tools";
import { cleanAnvilFolder } from "./folders";
import type { PaletteStore } from "./palette-store";
import { freePath, movedPath, nested } from "./paths";
import { ensureFolder } from "./vault-files";

/** How long typing in the folder field must stop before files move. */
export const MOVE_SETTLE_MS = 1500;

/** One folder of a plugin's own, moved with the Anvil folder. */
export interface OwnFolder {
	/** As said in the notice: "Drawings", "Samples/Anvil-Landmarks". */
	name: string;
	/** Its path under the given Anvil folder. */
	path: string;
}

export interface AnvilFolderHost {
	plugin: Plugin;
	/** "Anvil-Layouts": for notices and the console. */
	pluginName: string;
	/** The Anvil folder as saved in this plugin's settings. */
	folder(): string;
	setFolder(folder: string): void;
	/** Whether the user wants Anvil-Tools' folder (the "Use Anvil folder location" toggle). */
	usesToolsFolder(): boolean;
	setUsesToolsFolder(on: boolean): void;
	save(): Promise<void>;
	palette: PaletteStore;
	/** This plugin's own folders under an Anvil folder. Shared ones (Exports, Images) aren't listed. */
	ownFolders(root: string): OwnFolder[];
	/** After the folder changed and its files moved, or came by Sync: reread what's kept there. */
	reread?(): void | Promise<void>;
	/** Redraw the settings tab, if it's open. Not called while the folder is being typed. */
	refresh(): void;
}

export class AnvilFolderFollower {
	/** Anvil-Tools' API while it runs. */
	tools: AnvilToolsApi | null = null;
	/** Set while the folder is being typed here, so the settings tab isn't redrawn under the cursor. */
	private typing = false;
	/** Where the Anvil folder was before a change still settling. */
	private movingFrom: string | null = null;
	private moveTimer = 0;

	constructor(private readonly host: AnvilFolderHost) {
		// A move still waiting for typing to stop doesn't outlive the plugin.
		host.plugin.register(() => window.clearTimeout(this.moveTimer));
	}

	/**
	 * Anvil-Tools arrived or left: call from the plugin's onApi for it. While it runs, a
	 * change of its folder is taken up here, and this plugin's files move, unless the
	 * change came by Sync.
	 */
	toolsChanged(api: AnvilToolsApi | null): void {
		this.tools = api;
		if (!api) return;
		api.onAnvilFolderChanged?.((folder, _from, moved) => {
			if (this.follows()) void this.adopt(cleanAnvilFolder(folder), moved);
		}, this.host.plugin);
		// Changed while this plugin was off: catch up, once the vault is loaded.
		this.host.plugin.app.workspace.onLayoutReady(() => {
			if (this.follows() && api.anvilFolder) void this.adopt(cleanAnvilFolder(api.anvilFolder()), true);
		});
	}

	/** Why Anvil-Tools' folder can't be followed now, or null when it can. */
	unavailable(): string | null {
		if (!this.tools) return "Anvil-Tools isn't installed, or is turned off.";
		if (!this.tools.anvilFolder || !this.tools.setAnvilFolder) return "Needs Anvil-Tools 1.0 or later.";
		return null;
	}

	/** Whether the Anvil folder is Anvil-Tools' one now. */
	follows(): boolean {
		return this.host.usesToolsFolder() && this.unavailable() === null;
	}

	/**
	 * Sets the Anvil folder from these settings. Following Anvil-Tools, it's set there,
	 * for every plugin, and comes back here as a change; otherwise it's this plugin's.
	 */
	async set(value: unknown): Promise<void> {
		this.typing = true;
		try {
			if (this.follows() && this.tools?.setAnvilFolder) await this.tools.setAnvilFolder(cleanAnvilFolder(value));
			else await this.adopt(cleanAnvilFolder(value), true);
		} finally {
			this.typing = false;
		}
	}

	/** Turns following Anvil-Tools' folder on or off. On, its folder is taken up at once. */
	async setFollowing(on: boolean): Promise<void> {
		this.host.setUsesToolsFolder(on);
		await this.host.save();
		if (on && this.follows() && this.tools?.anvilFolder) await this.adopt(cleanAnvilFolder(this.tools.anvilFolder()), true);
	}

	/** What the "Use Anvil folder location" row says, with why it's grayed out when it is. */
	toggleDesc(): string {
		const name = this.host.pluginName;
		const base =
			`On, ${name} uses the Anvil folder set in Anvil-Tools, and changing it here changes it ` +
			`for every Anvil plugin. Off, ${name} keeps a folder of its own, and its own colors, ` +
			"apart from the other Anvil plugins'.";
		const unavailable = this.unavailable();
		return unavailable ? `${base} ${unavailable} Until then, the folder below is used as it is.` : base;
	}

	/** What the Anvil folder row says: `what` tells what this plugin keeps there and what moves. */
	folderDesc(what: string): string {
		const shared = this.follows()
			? "Anvil-Tools' folder, shared by every Anvil plugin that uses it: changing it here changes it there. "
			: "";
		return `${shared}${what} Files you put elsewhere stay there.`;
	}

	/** Makes `folder` the Anvil folder; with `move`, this plugin's files go there too. */
	private async adopt(folder: string, move: boolean): Promise<void> {
		const from = cleanAnvilFolder(this.host.folder());
		if (folder === from) return;
		this.host.setFolder(folder);
		await this.host.save();
		if (move) this.moved(from);
		else {
			// Moved by Sync, with its files: they're read from there.
			void this.host.palette.reload();
			void this.host.reread?.();
		}
		if (!this.typing) this.host.refresh();
	}

	/** Waits for typing to stop, then moves this plugin's folders from the folder first left. */
	private moved(from: string): void {
		this.movingFrom ??= from;
		window.clearTimeout(this.moveTimer);
		this.moveTimer = window.setTimeout(() => {
			const start = this.movingFrom;
			this.movingFrom = null;
			if (start) void this.moveOwnFiles(start, cleanAnvilFolder(this.host.folder()));
		}, MOVE_SETTLE_MS);
	}

	/**
	 * Moves the palette and this plugin's own folders from one Anvil folder to another,
	 * with Obsidian's own rename, so links to them follow. Into an empty place a folder
	 * moves whole; where one is already, file by file, a name taken there getting " 2".
	 * Exports stay: they were made for taking elsewhere.
	 */
	async moveOwnFiles(fromRoot: string, toRoot: string): Promise<void> {
		if (fromRoot === toRoot) return;
		const { app } = this.host.plugin;
		const { vault, fileManager } = app;
		const name = this.host.pluginName;
		// The palette is every Anvil plugin's: whichever notices first moves it.
		try {
			await this.host.palette.moveFolder(fromRoot, toRoot);
		} catch (error) {
			console.error(`${name}: moving the palette failed`, error);
		}
		const targets = new Map(this.host.ownFolders(toRoot).map((f) => [f.name, f.path]));
		const moved: string[] = [];
		for (const own of this.host.ownFolders(fromRoot)) {
			const from = normalizePath(own.path);
			const to = normalizePath(targets.get(own.name) ?? "");
			const folder = vault.getFolderByPath(from);
			if (!to || !folder || from === to || nested(from, to)) continue;
			try {
				if (!vault.getAbstractFileByPath(to)) {
					await ensureFolder(app, to.slice(0, to.lastIndexOf("/")));
					await fileManager.renameFile(folder, to);
				} else {
					const files: TFile[] = [];
					Vault.recurseChildren(folder, (child) => {
						if (child instanceof TFile) files.push(child);
					});
					for (const file of files) {
						const target = movedPath(file.path, from, to);
						if (!target) continue;
						await ensureFolder(app, target.slice(0, target.lastIndexOf("/")));
						await fileManager.renameFile(file, freePath(target, (p) => vault.getAbstractFileByPath(p) !== null));
					}
					// The old folder goes, if moving left nothing in it.
					let left = false;
					Vault.recurseChildren(folder, (child) => {
						if (child instanceof TFile) left = true;
					});
					if (!left) await fileManager.trashFile(folder);
				}
				moved.push(own.name);
			} catch (error) {
				console.error(`${name}: moving ${from} to ${to} failed`, error);
				new Notice(`${name} couldn't move ${from} to ${to}. What's left is still in ${from}.`);
			}
		}
		if (moved.length > 0) new Notice(`${name} moved ${moved.join(" and ")} to ${toRoot}.`);
		await this.host.reread?.();
	}
}
