# Contributing

Thanks for helping improve the Pods Control Raycast extension. This page explains where to report bugs, where to propose ideas, and where to send code.

The Pods Control Raycast extension lives in two places:

- **The development repository**, [raulgg/raycast-extension-pods-control](https://github.com/raulgg/raycast-extension-pods-control). This is where the Pods Control Raycast extension is developed and where discussions happen.
- **The Store repository**, [raycast/extensions](https://github.com/raycast/extensions), under [`extensions/pods-control`](https://github.com/raycast/extensions/tree/main/extensions/pods-control). This is what the [Raycast Store](https://www.raycast.com/raulg/pods-control) publishes.

The maintainer keeps the two in sync. This guide lives only in the development repository, and every instruction below names the repository it refers to.

## Where things go

| I want to...                         | Do this                                                                                                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Report a bug                         | Open an issue in the [development repository](https://github.com/raulgg/raycast-extension-pods-control/issues)                                                                                                                                    |
| Propose a feature or discuss an idea | Open an issue in the [development repository](https://github.com/raulgg/raycast-extension-pods-control/issues) before writing code                                                                                                                |
| Submit code                          | Open a pull request in the [development repository](https://github.com/raulgg/raycast-extension-pods-control) **or** directly in the [Store repository](https://github.com/raycast/extensions). Both are fine. See [Sending code](#sending-code). |
| Report a CLI or hardware problem     | Open an issue in the [pods-control CLI repository](https://github.com/raulgg/pods-control/issues). The Pods Control Raycast extension only runs the CLI.                                                                                          |

## Discuss ideas first

Please open an issue in the [development repository](https://github.com/raulgg/raycast-extension-pods-control/issues) before building a new feature or changing behavior. Small bug fixes do not need one.

Why: Raycast will not merge significant changes to an extension without the author's sign-off, so agreeing on the idea first means your pull request will not stall in review. It also settles whether the change belongs in the extension or in the [pods-control CLI](https://github.com/raulgg/pods-control), and lets the maintainer point you at the relevant notes in the [architecture guide](docs/architecture.md) and the [testing guide](docs/testing.md) before you start.

You can also open issues in the Store repository (Raycast labels them per extension), but the development repository is preferred so discussions stay in one place.

## Sending code

You are not required to open your pull request in the development repository. Pick whichever suits you:

**Directly in the Store repository.** Follow Raycast's [Contribute to an Extension](https://developers.raycast.com/basics/contribute-to-an-extension) guide: use the **Fork Extension** action in Raycast (or a [sparse checkout](https://developers.raycast.com/information/developer-tools/forked-extensions), since the Store repository is very large), run `npm install && npm run dev` inside `extensions/pods-control`, then open a pull request against `raycast/extensions` `main`. The maintainer is pinged automatically as code owner, reviews it there, and syncs the merged change back into the development repository. This path gives you full credit: you are the pull request author, which is what Raycast's contributor credits are based on.

**In the development repository.** Fork [raulgg/raycast-extension-pods-control](https://github.com/raulgg/raycast-extension-pods-control), branch from `main`, run `npm install` and `npm run dev` from the repository root. `npm install` also installs the extension's dependencies. To add a dependency the extension ships, run `npm install --prefix extension <package>`, so it lands in `extension/package-lock.json`. The extension lives in `extension/`; tests, test tooling, and contributor docs stay at the root. After review and merge, the maintainer publishes the change to the Store repository. Because Raycast's publish tooling opens that pull request from the maintainer's account, your credit is preserved in the commit: you are recorded as the commit author, or as co-author (`Co-authored-by:`) when several people contributed, so the change shows up on your GitHub profile and in the history of the Store repository. Raycast's own contributor credits, however, go to whoever opens the pull request in the Store repository. If that matters to you, use the direct path above.

In both repositories:

- `npm run dev` loads the Pods Control Raycast extension into Raycast from the directory you run it in and reloads on changes. You need macOS, Raycast, and the [pods-control CLI](https://github.com/raulgg/pods-control) installed to exercise the commands end to end.
- Read the [architecture guide](docs/architecture.md) for how the code is organized, and the [testing guide](docs/testing.md) for how we write tests.
- Update [CHANGELOG.md](extension/CHANGELOG.md) with a `## [Title] - {PR_MERGE_DATE}` entry. Raycast fills in the date on release.
- Add your Raycast Store handle to `contributors` in `extension/package.json` (`package.json` in the Store repository). This is the credit shown on the Store page, and it makes you a code owner for future changes.
- Say what you tested on real hardware (AirPods or Beats model, macOS version, CLI version). Automated tests stub Raycast, the CLI, and Homebrew, so they cannot prove device behavior.
- Run `npm run check` from the root of the development repository before opening the pull request. The Quality workflow runs those checks on your pull request. In a stack, the integration tests run on the bottom and top pull requests.

The Store repository has no tests, so run only these inside `extensions/pods-control`:

```sh
npm run lint
npm run build
```

Commit messages use a light conventional style (`fix:`, `feat:`, `docs:`, `refactor:`, `test:`, `chore:`) with a short imperative summary.

## How sync works

For the maintainer, and for anyone curious why both paths are safe.

- **From the Store repository to the development repository.** When a pull request touching `extensions/pods-control` merges in `raycast/extensions`, the maintainer runs `npm run pull-contributions` on `main` of the development repository. It brings the upstream changes in as a single `Pull contributions` commit; conflicts are resolved with `git add` and `git merge --continue`. If the CLI cannot fast-forward, the fallback is `git format-patch -1 <merge-commit> -- extensions/pods-control` from a sparse checkout of `raycast/extensions`, applied at the root of the development repository with `git am -p3 --directory=extension`.
- **From the development repository to the Store repository.** The maintainer runs `npm run pull-contributions` first, then `npm run publish`, both from the root of the development repository. That pushes the extension to the `ext/pods-control` branch of the maintainer's fork of `raycast/extensions` and opens or updates the pull request there. Contributors are credited as commit author or co-author, in `CHANGELOG.md`, and in `contributors`. Publishing is a manual step, so there can be a short delay between a merge in the development repository and the Store release.

## Store screenshots

The Store screenshots live in `extension/metadata/`, named `pods-control-1.png`, `pods-control-2.png`, and so on. Each one is a 2000×1250 PNG. Recapture them with **Capture Window**, the command that ships with Raycast.

Open **Capture Window**'s settings and set **Custom Wallpaper** to [`assets/pods-control-wallpaper.jpg`](assets/pods-control-wallpaper.jpg). Capture Window uses that file as the background of the capture. Use it for every screenshot.

Open the command you want to capture in development mode. Press the Capture Window hotkey, tick **Save to Metadata**, and capture. Raycast's [screenshot guidelines](https://developers.raycast.com/basics/prepare-an-extension-for-store#screenshots) cover the size, the format, and what to leave out of the image.

Publishing copies `extension/` to the Store repository. The wallpaper stays at the root of the development repository.

## Ground rules

- The Pods Control Raycast extension runs the pods-control CLI and reads back macOS state. Anything that needs a new CLI capability starts in the [pods-control CLI repository](https://github.com/raulgg/pods-control).
- Keep command names, entrypoint filenames, and preference keys stable; users have shortcuts and settings bound to them.
- Raycast's [Store guidelines](https://developers.raycast.com/basics/prepare-an-extension-for-store) and [Community Guidelines](https://manual.raycast.com/community-guidelines) apply to every change, in either repository.

## Docs

The reference notes are meant to stay still. A feature or fix belongs in the code, the tests, and the changelog when someone using the extension would notice. Please change a reference doc when the shape of the code changes, or when we change a rule for how we build.

The glossary changes when a term arrives or leaves. The Store README changes with what people see. Once we accept an architecture decision, leave it as written and add a new one that points back to it.

Contributions are licensed under the [MIT License](LICENSE), like the rest of the project.
