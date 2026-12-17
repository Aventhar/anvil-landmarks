/**
 * Study mode on a scene: a panel over the picture to choose how to study and what,
 * then the questions, one at a time, and the score. The viewer draws the landmarks;
 * this says how each should look (hidden, asked, revealed, right or wrong) and takes
 * the clicks meant for it.
 */

import { setIcon } from "obsidian";
import { Point, Scene } from "../scene/types";
import { LandmarkRef, SceneNoteList, refKey, sameRef } from "../view/landmarks";
import { STUDY_MODES, StudyItem, StudyMode, StudyScope, StudySession, choicesFor, hits, isRight, studyItems, studyScopes } from "./study";

/** How a landmark looks while studying. */
export type StudyLook = "hidden" | "asked" | "revealed" | "right" | "wrong";

export interface StudyHost {
	/** Where the panel goes: over the picture. */
	parent: HTMLElement;
	scene(): Scene;
	notes(): SceneNoteList;
	/** Draws each landmark as studying needs, by ref key; null when study ends. */
	show(looks: Map<string, StudyLook> | null): void;
	/** How near, in picture pixels, a click must be to a point or path to count. */
	near(): number;
	/** Brings a landmark into view, as when it's asked about. */
	reveal(ref: LandmarkRef): void;
}

/** After an answer: whether it was right, and what the right answer was. */
interface Feedback {
	right: boolean;
	item: StudyItem;
}

export class StudyPanel {
	private el: HTMLElement | null = null;
	private mode: StudyMode = "where";
	private scope: StudyScope = { kind: "all" };
	/** Hide every landmark in scope, or only the one asked, leaving the rest as context. */
	private hideAll = true;
	private session: StudySession | null = null;
	private feedback: Feedback | null = null;
	/** In reveal mode: the item clicked, waiting for "knew it" or not. */
	private checking: StudyItem | null = null;

	constructor(private host: StudyHost) {}

	get open(): boolean {
		return this.el !== null;
	}

	/** Shows the panel, ready to start, with a mode chosen if one is given. */
	show(mode?: StudyMode): void {
		if (mode) this.mode = mode;
		this.el ??= this.host.parent.createDiv({ cls: "lm-study", attr: { role: "region", "aria-label": "Study" } });
		this.session = null;
		this.feedback = null;
		this.checking = null;
		this.draw();
	}

	close(): void {
		this.el?.remove();
		this.el = null;
		this.session = null;
		this.host.show(null);
	}

	/** Starts a session on these items, or on everything in scope. */
	private start(items?: StudyItem[]): void {
		const all = studyItems(this.host.scene(), this.host.notes(), this.scope);
		this.session = new StudySession(this.mode, items ?? all, all);
		this.feedback = null;
		this.checking = null;
		this.draw();
		const first = this.session.current;
		if (first && this.mode === "what") this.host.reveal(first.ref);
	}

	/** A click on the scene while studying. True when it was study's to handle. */
	clicked(ref: LandmarkRef | null, at: Point): boolean {
		const session = this.session;
		if (!this.el) return false;
		if (!session || session.done) return true;
		if (session.mode === "reveal") {
			// The landmark clicked, or one near the click, as a finger lands beside a pin.
			const unanswered = session.order.filter((i) => !session.answered(i.ref));
			const item = ref ? unanswered.find((i) => sameRef(i.ref, ref)) : unanswered.find((i) => hits(i.landmark, at, this.host.near()));
			if (item) {
				this.checking = item;
				this.draw();
			}
			return true;
		}
		if (session.mode === "where" && !this.feedback) {
			const item = session.current;
			if (!item) return true;
			const right = (ref !== null && sameRef(ref, item.ref)) || hits(item.landmark, at, this.host.near());
			this.answer(item, right);
		}
		return true;
	}

	private answer(item: StudyItem, right: boolean): void {
		this.session?.answer(right);
		this.feedback = { right, item };
		this.draw();
	}

	private next(): void {
		this.feedback = null;
		this.draw();
		const current = this.session?.current;
		if (current && this.mode === "what") this.host.reveal(current.ref);
	}

	/** How each landmark should look now. */
	private looks(): Map<string, StudyLook> {
		const looks = new Map<string, StudyLook>();
		const session = this.session;
		if (!session) return looks;
		const current = session.done ? null : session.current;
		for (const item of session.all) {
			const key = refKey(item.ref);
			const result = session.results.find((r) => sameRef(r.item.ref, item.ref));
			const inSession = session.order.some((i) => sameRef(i.ref, item.ref));
			if (this.feedback && sameRef(this.feedback.item.ref, item.ref)) looks.set(key, this.feedback.right ? "right" : "wrong");
			else if (session.mode === "reveal" && this.checking && sameRef(this.checking.ref, item.ref)) looks.set(key, "revealed");
			else if (session.mode === "reveal" && result) looks.set(key, result.right ? "right" : "wrong");
			else if (session.done) looks.set(key, "revealed");
			else if (session.mode === "what" && current && sameRef(current.ref, item.ref)) looks.set(key, "asked");
			else if (session.mode === "reveal" || this.hideAll || (current && sameRef(current.ref, item.ref))) {
				if (inSession || this.hideAll) looks.set(key, "hidden");
			}
		}
		return looks;
	}

	private draw(): void {
		const el = this.el;
		if (!el) return;
		el.empty();
		const head = el.createDiv({ cls: "lm-study-head" });
		head.createDiv({ cls: "lm-study-title", text: this.session ? (STUDY_MODES.find((m) => m.mode === this.session?.mode)?.name ?? "Study") : "Study" });
		const close = head.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Stop studying" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.close());

		const session = this.session;
		if (!session) this.drawSetup(el);
		else if (!session.order.length) {
			el.createDiv({ cls: "lm-study-text", text: "Nothing to study here: give landmarks labels, or choose more of the scene." });
			this.button(el, "Back", () => this.show(), true);
		} else if (session.done && !this.feedback) this.drawScore(el, session);
		else if (session.mode === "reveal") this.drawReveal(el, session);
		else this.drawQuestion(el, session);
		this.host.show(this.looks());
	}

	private button(parent: HTMLElement, text: string, run: () => void, cta = false): HTMLButtonElement {
		const b = parent.createEl("button", { text, cls: cta ? "mod-cta" : "" });
		b.addEventListener("click", run);
		return b;
	}

	private drawSetup(el: HTMLElement): void {
		const modes = el.createDiv({ cls: "lm-study-modes", attr: { role: "radiogroup", "aria-label": "How to study" } });
		for (const { mode, name, icon } of STUDY_MODES) {
			const b = modes.createEl("button", { cls: "lm-study-mode", attr: { role: "radio", "aria-checked": String(mode === this.mode) } });
			b.toggleClass("is-active", mode === this.mode);
			setIcon(b.createSpan(), icon);
			b.createSpan({ text: name });
			b.addEventListener("click", () => {
				this.mode = mode;
				this.draw();
			});
		}
		el.createDiv({ cls: "lm-study-hint", text: STUDY_MODES.find((m) => m.mode === this.mode)?.hint ?? "" });

		const scopes = studyScopes(this.host.scene(), this.host.notes());
		if (scopes.length > 1) {
			const select = el.createEl("select", { cls: "dropdown", attr: { "aria-label": "What to study" } });
			scopes.forEach(({ scope, name }, i) => {
				select.createEl("option", { text: name, value: String(i) });
				if (JSON.stringify(scope) === JSON.stringify(this.scope)) select.value = String(i);
			});
			select.addEventListener("change", () => {
				this.scope = scopes[Number(select.value)]?.scope ?? { kind: "all" };
			});
		}
		if (this.mode !== "reveal") {
			const label = el.createEl("label", { cls: "lm-study-option" });
			const box = label.createEl("input", { attr: { type: "checkbox" } });
			box.checked = !this.hideAll;
			label.appendText(" Leave the others showing");
			box.addEventListener("change", () => (this.hideAll = !box.checked));
		}
		const count = studyItems(this.host.scene(), this.host.notes(), this.scope).length;
		const start = this.button(el, "Start", () => this.start(), true);
		start.setAttribute("aria-label", `Start: ${count} to study`);
		start.focus({ preventScroll: true });
	}

	private progress(el: HTMLElement, session: StudySession): void {
		el.createDiv({ cls: "lm-study-progress", text: `${Math.min(session.results.length + (this.feedback ? 0 : 1), session.order.length)} of ${session.order.length} · ${session.score} right` });
	}

	private drawQuestion(el: HTMLElement, session: StudySession): void {
		this.progress(el, session);
		const feedback = this.feedback;
		const item = feedback?.item ?? session.current;
		if (!item) return;
		if (feedback) {
			el.createDiv({
				cls: `lm-study-feedback ${feedback.right ? "is-right" : "is-wrong"}`,
				text: feedback.right ? `Right: ${item.answer}.` : session.mode === "where" ? `Not there. ${item.answer} is lit up.` : `It's ${item.answer}.`,
			});
			const next = this.button(el, session.done ? "See the score" : "Next", () => this.next(), true);
			next.focus({ preventScroll: true });
			return;
		}
		if (session.mode === "where") {
			const q = el.createDiv({ cls: "lm-study-question" });
			q.appendText("Where is ");
			q.createEl("strong", { text: item.answer });
			q.appendText("?");
			this.button(el, "Show me", () => this.answer(item, false));
			return;
		}
		el.createDiv({ cls: "lm-study-question", text: "What is the lit-up place?" });
		const form = el.createEl("form", { cls: "lm-study-form" });
		const input = form.createEl("input", { attr: { type: "text", placeholder: "Its name", "aria-label": "Its name", spellcheck: "false", autocomplete: "off" } });
		form.createEl("button", { text: "Check", attr: { type: "submit" } });
		form.addEventListener("submit", (evt) => {
			evt.preventDefault();
			if (input.value.trim()) this.answer(item, isRight(item, input.value));
		});
		const choices = el.createDiv({ cls: "lm-study-choices" });
		for (const choice of choicesFor(item, session.all)) this.button(choices, choice, () => this.answer(item, isRight(item, choice)));
		input.focus({ preventScroll: true });
	}

	private drawReveal(el: HTMLElement, session: StudySession): void {
		el.createDiv({ cls: "lm-study-progress", text: `${session.results.length} of ${session.order.length} checked · ${session.score} known` });
		const item = this.checking;
		if (!item) {
			el.createDiv({ cls: "lm-study-hint", text: "Name each to yourself, then click it to check." });
			if (session.results.length) this.button(el, "Finish", () => this.finish(session));
			return;
		}
		const q = el.createDiv({ cls: "lm-study-question" });
		q.createEl("strong", { text: item.answer });
		q.appendText(": did you know it?");
		const row = el.createDiv({ cls: "lm-study-choices" });
		const record = (right: boolean): void => {
			session.answerItem(item.ref, right);
			this.checking = null;
			if (session.done) this.finish(session);
			else this.draw();
		};
		this.button(row, "Knew it", () => record(true), true).focus({ preventScroll: true });
		this.button(row, "Didn't", () => record(false));
	}

	/** Ends a reveal session early: what wasn't checked isn't counted. */
	private finish(session: StudySession): void {
		const checked = session.results.map((r) => r.item);
		const ended = new StudySession(session.mode, checked, session.all);
		for (const result of session.results) ended.answerItem(result.item.ref, result.right);
		this.session = ended;
		this.checking = null;
		this.draw();
	}

	private drawScore(el: HTMLElement, session: StudySession): void {
		el.createDiv({ cls: "lm-study-score", text: session.summary() });
		const missed = session.missed();
		const row = el.createDiv({ cls: "lm-study-choices" });
		if (missed.length) this.button(row, `Go again on the ${missed.length} missed`, () => this.start(missed), true).focus({ preventScroll: true });
		this.button(row, "Start over", () => this.start());
		this.button(row, "Change", () => this.show());
	}
}
