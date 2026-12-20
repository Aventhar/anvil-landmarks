// Generated from anvil-kit 1.10.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The Anvil sidebar's panel: a heading with the note followed, then each plugin's
 * section under a heading that folds. See ../sidebar.ts for who hosts it and how
 * sections are added, and docs/SIDEBAR.md for the design.
 */

import { App, FileView, ItemView, Plugin, WorkspaceLeaf, setIcon } from "obsidian";
import {
	ANVIL_SIDEBAR_VIEW_TYPE,
	SidebarNote,
	SidebarPanel,
	SidebarSection,
	SidebarSectionView,
	offerSidebarHost,
	onSidebarSections,
	sidebarSections,
} from "../sidebar";

/** Which sections are folded, by id, kept for the vault across restarts. */
const FOLDS_KEY = "anvil-sidebar-folds";

interface Mounted {
	section: SidebarSection;
	box: HTMLElement;
	view: SidebarSectionView | null;
	/** The note last drawn for, so a section is updated only when it changes. */
	drawn: SidebarNote | null;
}

export class AnvilSidebarView extends ItemView {
	private followed: SidebarNote = { file: null, leaf: null };
	private mounted = new Map<string, Mounted>();
	private titleEl!: HTMLElement;
	private sectionsEl!: HTMLElement;
	private emptyEl!: HTMLElement;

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
		for (const section of sections) {
			const mounted = this.mounted.get(section.id) ?? this.mount(section);
			this.sectionsEl.appendChild(mounted.box);
		}
		this.refresh();
	}

	private mount(section: SidebarSection): Mounted {
		const box = createDiv({ cls: "anvil-sidebar-section" });
		box.dataset.section = section.id;
		const heading = box.createEl("button", { cls: "anvil-sidebar-heading", attr: { "aria-expanded": "true" } });
		setIcon(heading.createSpan({ cls: "anvil-sidebar-chevron" }), "chevron-down");
		heading.createSpan({ text: section.title });
		const body = box.createDiv({ cls: "anvil-sidebar-body" });
		const mounted: Mounted = { section, box, view: null, drawn: null };
		heading.addEventListener("click", () => this.setFolded(mounted, !box.hasClass("is-folded")));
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

	/** Asks each section whether it shows for the note, and updates those whose note changed. */
	private refresh(): void {
		let shown = 0;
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
			mounted.box.toggle(shows);
			if (shows) shown++;
		}
		this.emptyEl.toggle(shown === 0);
		this.emptyEl.setText(
			this.mounted.size === 0
				? "No Anvil plugin has anything to show here."
				: this.followed.file
					? "Nothing from the Anvil plugins for this note."
					: "Open a note to see what the Anvil plugins have for it."
		);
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

function readFolds(app: App): Record<string, boolean> {
	const saved: unknown = app.loadLocalStorage(FOLDS_KEY);
	return typeof saved === "object" && saved !== null ? (saved as Record<string, boolean>) : {};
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
			if (!reopen) return;
			// The last host left with the panel open. Obsidian brings back a closed view's
			// tab when its kind is registered again, a moment later: open one only if it
			// hasn't, and never keep two.
			app.workspace.onLayoutReady(() => {
				window.setTimeout(() => {
					const panels = app.workspace.getLeavesOfType(ANVIL_SIDEBAR_VIEW_TYPE);
					for (const extra of panels.slice(1)) extra.detach();
					if (panels.length === 0) void showAnvilSidebar(app);
				}, 500);
			});
		},
		isOpen: () => app.workspace.getLeavesOfType(ANVIL_SIDEBAR_VIEW_TYPE).length > 0,
	});
}
