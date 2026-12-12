# Contributing

[Report bugs and discuss ideas](https://github.com/raulgg/raycast-extension-pods-control/issues) in the development repository. Discuss new features and behavior changes before writing code. Small fixes can go straight to a pull request.

Device communication belongs to the [pods-control CLI](https://github.com/raulgg/pods-control). [Report device problems or request new CLI capabilities there](https://github.com/raulgg/pods-control/issues).

## Sending code

Use the development repository to change the extension and its tests together. Branch from `main` and follow the [getting started instructions](README.md). Use macOS and Raycast for development and a compatible device for end-to-end checks.

- Run scripts from the root. Install dependencies that ship with the extension using `npm install --prefix extension <package>`.
- Keep command identifiers, entry point names and preference keys stable to preserve shortcuts and settings.
- Follow the [architecture](docs/architecture.md) and [testing conventions](docs/testing.md). Use [project terminology](GLOSSARY.md) throughout.
- Write short, imperative commit summaries with a conventional prefix.
- Run `npm run check` before opening a pull request. Report relevant manual checks, including the device model, macOS version and CLI version for hardware checks.

To contribute directly to the [Store repository](https://github.com/raycast/extensions/tree/main/extensions/pods-control), follow [Raycast's contribution guide](https://developers.raycast.com/basics/contribute-to-an-extension).

For either route, add your Raycast handle to `contributors` in the [extension manifest](extension/package.json).

## Docs

Reference docs change only when the architecture or a development rule changes. A routine feature or fix belongs in code and tests. Each test name states one rule.

Keep one home for each fact. Link to configuration instead of describing enforced rules. Use comments for non-obvious constraints and why they matter. Leave history to Git.

- For user-facing changes, add a `## [Title] - {PR_MERGE_DATE}` entry to the [changelog](extension/CHANGELOG.md). Update the [user guide](extension/README.md) when users need different guidance.
- Update the glossary when adding or removing a term. Keep definitions short and list words to avoid.
- Never edit an approved architecture decision record. Supersede it with a new record in `docs/adr/` that links to the old one.

## Publishing

Maintainers bring Store contributions into `main` with `npm run pull-contributions`. Before publishing, reconcile those changes, preserve contributor attribution and run `npm run check`. Use `npm run publish` to submit the extension to the Store repository.

Contributions are licensed under the [MIT License](LICENSE).
