# Architecture

`extension/` is the publication boundary. Keep tests and development tooling outside it so they can evolve independently of the Store package.

## Commands and device access

Entry points route Raycast launches. `commands/` defines the vocabulary shared by callers and recipients. `controls/` owns changes to the device and `status/` owns status refreshes.

`features/` defines the states the extension presents. `cli/` translates between those states and the external CLI. Device-specific behavior belongs in the CLI, not in Raycast views.

`setup/` owns CLI setup. `homebrew/` supervises installation separately from ordinary CLI calls because it must keep an installation exclusive through process cleanup.

## Sharing confirmed state

Commands can overlap. `subtitles/` coordinates device operations and publication so a delayed result cannot supersede a newer one.

`confirmed-state/` shares the last confirmed state across launches. The Pods Status widget renders that state and requests work through commands. This keeps device access independent of rendering.

## Dependencies

Use direct imports so dependencies stay visible. Keep workflow decisions in the command that owns them.

See the [import rules](../extension/eslint.config.js) for permitted dependencies and the [manifest](../extension/package.json) for entry points.
