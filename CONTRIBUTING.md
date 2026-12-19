# Contributing to Anvil-Landmarks

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug

Open an [issue](https://github.com/aventhar/anvil-landmarks/issues) and include:

- your Anvil-Landmarks and Obsidian versions, and whether you're on desktop or mobile;
- what you did, what you expected, and what happened instead;
- the scene, if one is involved: its `anvil-landmarks` block, or a file from
  **Export scene**. Leave out anything private;
- anything the scene's problems list says, and any errors in the developer console
  (`Ctrl+Shift+I`, or `Cmd+Opt+I` on macOS) that mention Anvil-Landmarks.

Report a security issue privately, not in a public issue. Use GitHub's
[private vulnerability reporting](https://github.com/aventhar/anvil-landmarks/security/advisories/new).

## Suggesting a feature

Open an issue that describes what you're trying to do with a picture, not only the
setting you want. A map, plan or diagram you'd like to use is the most useful example.
[DESIGN.md](DESIGN.md) explains what the plugin is meant to do and what it leaves to
other plugins. Read it before proposing something large.

## Pull requests

For anything bigger than a small fix, open an issue first so we can agree on the
approach.

Setup is in the reference under [Development](docs/REFERENCE.md#development). Requires
Node.js 20.19 or later. Before you open the pull request, these must pass:

```
npm run check   # typecheck
npm test        # tests
npm run lint    # Obsidian's plugin review rules, for the code and styles.css
npm run build
```

The release workflow runs the same checks. Some things to keep in mind:

- **minAppVersion is enforced.** Lint fails on any Obsidian API newer than the
  `minAppVersion` in `manifest.json`. Don't raise it without a good reason.
- **Popout windows.** The editor can open in its own window. Create elements and
  check types against the window they're in (`el.doc`, `el.win`), not the global
  `document` or `window`.
- **Notes are the user's.** The plugin writes to notes only when the user asks it to
  (saving in the editor, resolving a comment, clearing fog, choosing a note's icon,
  importing), and never loses what it can't read: a block it can't parse is left as
  it is, with its problems listed. See [What it touches](docs/REFERENCE.md#what-it-touches).
- **No network or remote code.** The one request it makes, downloading the samples,
  happens only when the user asks for it, and is checked against fingerprints.
- **The kit is generated.** `src/kit/` comes from anvil-kit's `npm run sync`. Change
  anvil-kit, not the copy here.
- **Tests.** Logic that runs without Obsidian (the block, measuring, terrain, fog,
  exchange) belongs in plain modules with tests in `test/`. Add or update tests with
  your change.
- **Docs.** If you change what a user sees or does, update the README (the user manual) and, for syntax and details, docs/REFERENCE.md.

Keep each pull request to one change, and describe in it what you tested inside
Obsidian.

## License

By contributing, you agree that your work is released under the project's
[MIT License](LICENSE).
