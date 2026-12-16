/**
 * The browser-feature check Obsidian's community plugin review runs on styles.css.
 * `npm run lint` includes it, so the release workflow does too.
 *
 * The review judges features against the Chromium of an older Obsidian (1.11.4
 * when last checked), so this targets a Chromium from around then. The review
 * ignores stylelint-disable comments, so this does too: a flagged feature has to
 * be written another way.
 */
export default {
	ignoreDisables: true,
	plugins: ["stylelint-no-unsupported-browser-features"],
	rules: {
		"plugin/no-unsupported-browser-features": [
			true,
			{ browsers: ["Chrome 130"] },
		],
	},
};
