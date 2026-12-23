// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The Anvil sidebar's panel: a heading with the note followed, then each plugin's
 * section under a heading that folds, in the order the person drags them into. See ../sidebar.ts for who hosts it and how
 * sections are added, and docs/SIDEBAR.md for the design.
 */

import { App, FileView, ItemView, Menu, Plugin, WorkspaceLeaf, setIcon } from "obsidian";
import { canOpenPluginSettings, openPluginSettings, pluginName } from "./settings";
import {
	ANVIL_SIDEBAR_VIEW_TYPE,
	SidebarNote,
	SidebarPanel,
	SidebarSection,
	SidebarSectionView,
	arrangeSections,
	movedSections,
	offerSidebarHost,
	onSidebarSections,
	sidebarHost,
	sidebarSections,
} from "../sidebar";

/** Which sections are folded, by id, kept for the vault across restarts. */
const FOLDS_KEY = "anvil-sidebar-folds";
/** The sections' order, by id, as dragged, kept for the vault across restarts. */
const ORDER_KEY = "anvil-sidebar-order";

interface Mounted {
	section: SidebarSection;
	box: HTMLElement;
	view: SidebarSectionView | null;
	/** The note last drawn for, so a section is updated only when it changes. */
	drawn: SidebarNote | null;
	/** Its body, shown while it has something for the note. */
	body: HTMLElement;
	/** In its place while it hasn't: a line saying so, under the heading kept in sight. */
	idle: HTMLElement;
}

export class AnvilSidebarView extends ItemView {
	private followed: SidebarNote = { file: null, leaf: null };
	private mounted = new Map<string, Mounted>();
	private titleEl!: HTMLElement;
	private sectionsEl!: HTMLElement;
	private emptyEl!: HTMLElement;
	/** The section being dragged, by id. */
	private dragging: string | null = null;

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
	}

	getViewType(): string {
		return ANVIL_SIDEBAR_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Anvil";
	}

	getIcon(): string {
		return "anvil";
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass("anvil-sidebar");
		this.titleEl = this.contentEl.createDiv({ cls: "anvil-sidebar-title" });
		this.emptyEl = this.contentEl.createDiv({ cls: "anvil-sidebar-empty" });
		this.sectionsEl = this.contentEl.createDiv({ cls: "anvil-sidebar-sections" });
		this.register(onSidebarSections(this.app, () => this.sync()));
		this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => this.follow(leaf)));
		this.registerEvent(
			this.app.vault.on("rename", (file) => {
				if (file === this.followed.file) this.drawTitle();
			})
		);
		this.follow(this.app.workspace.getMostRecentLeaf(), true);
		this.sync();
		await Promise.resolve();
	}

	async onClose(): Promise<void> {
		for (const mounted of this.mounted.values()) closeView(mounted);
		this.mounted.clear();
		await Promise.resolve();
	}

	/** Unfolds a section and brings it into sight. */
	reveal(sectionId: string): void {
		const mounted = this.mounted.get(sectionId);
		if (!mounted) return;
		this.setFolded(mounted, false);
		mounted.box.scrollIntoView({ block: "nearest" });
	}

	/** Follows the tab brought to the front in the main area; tabs in the sidebars leave the note as it is. */
	private follow(leaf: WorkspaceLeaf | null, first = false): void {
		if (!leaf) return;
		const root = leaf.getRoot();
		const { workspace } = this.app;
		if (root === workspace.leftSplit || root === workspace.rightSplit) return;
		const file = leaf.view instanceof FileView ? leaf.view.file : null;
		if (!first && leaf === this.followed.leaf && file === this.followed.file) return;
		this.followed = { file, leaf };
		this.drawTitle();
		this.refresh();
	}

	private drawTitle(): void {
		const { file, leaf } = this.followed;
		this.titleEl.setText(file?.basename ?? leaf?.getDisplayText() ?? "");
	}

	/** Mounts sections newly added, removes those gone, and puts them in order. */
	private sync(): void {
		const sections = sidebarSections(this.app);
		const ids = new Set(sections.map((s) => s.id));
		for (const [id, mounted] of this.mounted) {
			if (ids.has(id) && this.mounted.get(id)?.section === sections.find((s) => s.id === id)) continue;
			closeView(mounted);
			mounted.box.remove();
			this.mounted.delete(id);
		}
		for (const section of sections) if (!this.mounted.has(section.id)) this.mount(section);
		this.arrange();
		this.refresh();
	}

	/** Puts the sections in the order dragged into, or their own. */
	private arrange(): void {
		const ids = sidebarSections(this.app)
			.map((s) => s.id)
			.filter((id) => this.mounted.has(id));
		for (const id of arrangeSections(ids, readOrder(this.app))) {
			const box = this.mounted.get(id)?.box;
			if (box) this.sectionsEl.appendChild(box);
		}
	}

	/** The sections' ids as shown, top to bottom. */
	private shownOrder(): string[] {
		return Array.from(this.sectionsEl.children)
			.map((el) => (el as HTMLElement).dataset.section ?? "")
			.filter((id) => this.mounted.has(id));
	}

	/** Moves a section before or after another, and keeps the order. */
	private move(id: string, target: string, after: boolean): void {
		if (id === target) return;
		this.app.saveLocalStorage(ORDER_KEY, movedSections(this.shownOrder(), readOrder(this.app), id, target, after));
		this.arrange();
	}

	/** Moves a section one place up or down among those shown. */
	private step(id: string, by: -1 | 1): void {
		const shown = this.shownOrder();
		const at = shown.indexOf(id);
		const target = shown[at + by];
		if (at < 0 || !target) return;
		this.move(id, target, by > 0);
	}

	/** Back to each plugin's own order. */
	private resetOrder(): void {
		this.app.saveLocalStorage(ORDER_KEY, null);
		this.arrange();
	}

	/**
	 * Dragging a section by its heading, onto the top or bottom half of another; a menu
	 * on the heading, and Alt with the up and down arrows, for where dragging can't be done.
	 */
	private makeMovable(mounted: Mounted, heading: HTMLElement): void {
		const { box, section } = mounted;
		heading.draggable = true;
		heading.setAttr("aria-description", "Drag to move this section, or press Alt and an arrow key.");
		heading.addEventListener("dragstart", (evt) => {
			this.dragging = section.id;
			evt.dataTransfer?.setData("text/plain", section.title);
			if (evt.dataTransfer) evt.dataTransfer.effectAllowed = "move";
			box.addClass("is-dragging");
		});
		heading.addEventListener("dragend", () => {
			this.dragging = null;
			box.removeClass("is-dragging");
			for (const other of this.mounted.values()) other.box.removeClass("is-drop-before", "is-drop-after");
		});
		const after = (evt: DragEvent): boolean => {
			const rect = box.getBoundingClientRect();
			return evt.clientY > rect.top + rect.height / 2;
		};
		box.addEventListener("dragover", (evt) => {
			if (!this.dragging || this.dragging === section.id) return;
			evt.preventDefault();
			if (evt.dataTransfer) evt.dataTransfer.dropEffect = "move";
			const below = after(evt);
			box.toggleClass("is-drop-after", below);
			box.toggleClass("is-drop-before", !below);
		});
		box.addEventListener("dragleave", (evt) => {
			// Still inside the section, onto one of its own parts.
			const into = evt.relatedTarget as Node | null;
			if (into && box.contains(into)) return;
			box.removeClass("is-drop-before", "is-drop-after");
		});
		box.addEventListener("drop", (evt) => {
			if (!this.dragging || this.dragging === section.id) return;
			evt.preventDefault();
			box.removeClass("is-drop-before", "is-drop-after");
			this.move(this.dragging, section.id, after(evt));
			this.dragging = null;
		});
		heading.addEventListener("keydown", (evt) => {
			if (!evt.altKey || (evt.key !== "ArrowUp" && evt.key !== "ArrowDown")) return;
			evt.preventDefault();
			this.step(section.id, evt.key === "ArrowUp" ? -1 : 1);
			heading.focus();
		});
		heading.addEventListener("contextmenu", (evt) => {
			evt.preventDefault();
			const menu = new Menu();
			menu.addItem((item) => item.setTitle("Move up").setIcon("arrow-up").onClick(() => this.step(section.id, -1)));
			menu.addItem((item) => item.setTitle("Move down").setIcon("arrow-down").onClick(() => this.step(section.id, 1)));
			menu.addSeparator();
			menu.addItem((item) => item.setTitle("Reset section order").setIcon("rotate-ccw").onClick(() => this.resetOrder()));
			if (canOpenPluginSettings(this.app)) {
				menu.addSeparator();
				menu.addItem((item) =>
					item
						.setTitle(`Open ${pluginName(this.app, section.plugin)} settings`)
						.setIcon("settings")
						.onClick(() => openPluginSettings(this.app, section.plugin))
				);
			}
			menu.showAtMouseEvent(evt);
		});
	}

	private mount(section: SidebarSection): Mounted {
		const box = createDiv({ cls: "anvil-sidebar-section" });
		box.dataset.section = section.id;
		// The heading folds the section; the gear beside it opens its plugin's settings.
		const head = box.createDiv({ cls: "anvil-sidebar-head" });
		const heading = head.createEl("button", { cls: "anvil-sidebar-heading", attr: { "aria-expanded": "true" } });
		setIcon(heading.createSpan({ cls: "anvil-sidebar-chevron" }), "chevron-down");
		heading.createSpan({ text: section.title });
		if (canOpenPluginSettings(this.app)) {
			const gear = head.createEl("button", {
				cls: "clickable-icon anvil-sidebar-settings",
				attr: { "aria-label": `Open ${pluginName(this.app, section.plugin)} settings` },
			});
			setIcon(gear, "settings");
			gear.addEventListener("click", () => openPluginSettings(this.app, section.plugin));
		}
		const body = box.createDiv({ cls: "anvil-sidebar-body" });
		const idle = box.createDiv({ cls: "anvil-sidebar-idle" });
		const mounted: Mounted = { section, box, view: null, drawn: null, body, idle };
		heading.addEventListener("click", () => this.setFolded(mounted, !box.hasClass("is-folded")));
		this.makeMovable(mounted, heading);
		this.mounted.set(section.id, mounted);
		const folds = readFolds(this.app);
		this.setFolded(mounted, folds[section.id] ?? section.foldedAtFirst ?? false, false);
		try {
			mounted.view = section.open(body, this.panel());
		} catch (err) {
			console.error(`Anvil: the ${section.title} section couldn't be drawn`, err);
			body.createDiv({ cls: "anvil-sidebar-problem", text: `The ${section.title} section couldn't be drawn.` });
		}
		return mounted;
	}

	private panel(): SidebarPanel {
		return {
			app: this.app,
			note: () => this.followed,
			refresh: () => this.refresh(),
		};
	}

	/**
	 * Asks each section whether it has something for the note, and updates those whose
	 * note changed. Every installed plugin's heading stays in sight: a section with
	 * nothing for the note says so under it.
	 */
	private refresh(): void {
		for (const mounted of this.mounted.values()) {
			const { view } = mounted;
			let shows = false;
			try {
				shows = view ? view.shows(this.followed) : true;
				if (shows && view && !sameNote(mounted.drawn, this.followed)) {
					mounted.drawn = { ...this.followed };
					view.update(this.followed);
				}
			} catch (err) {
				console.error(`Anvil: the ${mounted.section.title} section failed`, err);
			}
			mounted.body.toggle(shows);
			mounted.idle.toggle(!shows);
			mounted.box.toggleClass("is-idle", !shows);
			if (!shows) mounted.idle.setText(this.followed.file ? `Nothing from ${mounted.section.title} for this note.` : "Open a note to see what it has for it.");
		}
		this.emptyEl.toggle(this.mounted.size === 0);
		this.emptyEl.setText("No Anvil plugin has anything to show here.");
	}

	private setFolded(mounted: Mounted, folded: boolean, remember = true): void {
		mounted.box.toggleClass("is-folded", folded);
		mounted.box.querySelector(".anvil-sidebar-heading")?.setAttribute("aria-expanded", String(!folded));
		if (!remember) return;
		const folds = readFolds(this.app);
		folds[mounted.section.id] = folded;
		this.app.saveLocalStorage(FOLDS_KEY, folds);
	}
}

/**
 * A leaf's panel, if it's one, whichever plugin's copy of the kit drew it: `instanceof`
 * would only know this copy's.
 */
function panelOf(leaf: WorkspaceLeaf): { reveal(sectionId: string): void } | null {
	const view = leaf.view as unknown as { getViewType(): string; reveal?: unknown };
	return view.getViewType() === ANVIL_SIDEBAR_VIEW_TYPE && typeof view.reveal === "function" ? (view as { reveal(sectionId: string): void }) : null;
}

function closeView(mounted: Mounted): void {
	try {
		mounted.view?.close();
	} catch (err) {
		console.error(`Anvil: the ${mounted.section.title} section failed to close`, err);
	}
	mounted.view = null;
}

function sameNote(a: SidebarNote | null, b: SidebarNote): boolean {
	return !!a && a.file === b.file && a.leaf === b.leaf;
}

function readOrder(app: App): string[] {
	const saved: unknown = app.loadLocalStorage(ORDER_KEY);
	return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
}

function readFolds(app: App): Record<string, boolean> {
	const saved: unknown = app.loadLocalStorage(FOLDS_KEY);
	return typeof saved === "object" && saved !== null ? (saved as Record<string, boolean>) : {};
}

/**
 * Makes sure the Anvil sidebar has its tab in the right sidebar, among the others,
 * without bringing it forward: one, and never two.
 */
export async function keepAnvilSidebarTab(app: App): Promise<void> {
	const { workspace } = app;
	const panels = workspace.getLeavesOfType(ANVIL_SIDEBAR_VIEW_TYPE);
	for (const extra of panels.slice(1)) extra.detach();
	if (panels.length) return;
	await workspace.getRightLeaf(false)?.setViewState({ type: ANVIL_SIDEBAR_VIEW_TYPE, active: false });
}

/**
 * Opens the Anvil sidebar in the right sidebar, or brings it forward; with a section
 * unfolded and in sight, when one is named.
 */
export async function showAnvilSidebar(app: App, sectionId?: string): Promise<void> {
	const { workspace } = app;
	let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(ANVIL_SIDEBAR_VIEW_TYPE)[0] ?? null;
	if (!leaf) {
		leaf = workspace.getRightLeaf(false);
		await leaf?.setViewState({ type: ANVIL_SIDEBAR_VIEW_TYPE, active: true });
	}
	if (!leaf) return;
	await workspace.revealLeaf(leaf);
	if (sectionId) panelOf(leaf)?.reveal(sectionId);
}

/**
 * Takes part in the Anvil sidebar: offers to host it, and when hosting registers its
 * view, its ribbon button and the Show Anvil sidebar command. Call once, from onload,
 * before adding sections.
 */
export function setUpAnvilSidebar(plugin: Plugin): void {
	const { app } = plugin;
	offerSidebarHost(plugin, {
		claim: (reopen) => {
			plugin.registerView(ANVIL_SIDEBAR_VIEW_TYPE, (leaf) => new AnvilSidebarView(leaf));
			plugin.addRibbonIcon("anvil", "Show Anvil sidebar", () => void showAnvilSidebar(app));
			plugin.addCommand({ id: "show-anvil-sidebar", name: "Show Anvil sidebar", callback: () => void showAnvilSidebar(app) });
			// Its tab is always among the right sidebar's while an Anvil plugin is installed:
			// closing it puts it back. Obsidian brings back a view's tab when its kind is
			// registered again, a moment later: make one only if it hasn't, and never keep two. When the last host left
			// with the panel in front, it comes forward again.
			const id = plugin.manifest.id;
			app.workspace.onLayoutReady(() => {
				window.setTimeout(() => {
					if (sidebarHost(app) !== id) return;
					void keepAnvilSidebarTab(app).then(() => {
						if (reopen) void showAnvilSidebar(app);
					});
					// Closed, or lost some other way: put back, a moment later, by whoever
					// hosts by then. A plugin that has left hosts no more and does nothing.
					let pending = 0;
					plugin.registerEvent(
						app.workspace.on("layout-change", () => {
							window.clearTimeout(pending);
							pending = window.setTimeout(() => {
								if (sidebarHost(app) === id) void keepAnvilSidebarTab(app);
							}, 300);
						})
					);
				}, 500);
			});
		},
		// In front, not merely there: its tab always is.
		isOpen: () => app.workspace.getLeavesOfType(ANVIL_SIDEBAR_VIEW_TYPE).some((leaf) => leaf.view.containerEl.isShown()),
	});
}
