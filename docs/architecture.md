# Architecture

`extension/` is the publication boundary. Keep tests and development tooling outside it so they can evolve independently of the Store package.

## Commands and device access

Entry points route Raycast launches. `commands/` defines the vocabulary shared by callers and recipients. `controls/` owns changes to the device and `status/` owns status refreshes.

`features/` defines the states the extension presents. `cli/` translates between those states and the external CLI. Device-specific behavior belongs in the CLI, not in Raycast views.

`setup/` owns CLI setup. `homebrew/` supervises installation separately from ordinary CLI calls because it must keep an installation exclusive through process cleanup.

Arrows point from a folder to a dependency it imports. Only the main paths are shown.

```mermaid
flowchart TD
    Controls["controls/"] --> Setup["setup/"]
    Setup --> Brew["homebrew/"]
    Setup --> CLI["cli/"]
    Controls --> CLI
    Status["status/"] --> CLI
    Controls --> Subtitles["subtitles/"]
    Status --> Subtitles
    Controls --> Store["confirmed-state/"]
    Status --> Store
    Widget["widgets/"] --> Store
```

## Sharing confirmed state

Commands can overlap. `subtitles/` coordinates device operations and publication so a delayed result cannot supersede a newer one.

`confirmed-state/` shares the last confirmed state across launches. It holds one status record: one device name and both features. Each save replaces the whole record for one device, so the features cannot disagree about the device or its connection. A feature that was not confirmed keeps its last confirmed state if the device is the same. `cli/` chooses the device.

A control command that confirms a state then reads the status and saves its own confirmed state over that read, because macOS can still report the old one. If a successful read names another device, the read is saved as it is. A control command that confirms nothing saves nothing. Toggle Conversation Awareness also reads that feature before its change, but only to choose the new state.

The Pods Status widget renders the status record and requests work through commands. This keeps device access independent of rendering.

```mermaid
flowchart LR
    Widget[Pods Status widget] -. requests a read .-> Refresh[Status refresh]
    CLI -->|Status read| Refresh
    CLI -->|Change, then status read| Controls[Control commands]
    Refresh -->|Save| Store[(Status record)]
    Controls -->|Save| Store
    Store -->|Last confirmed state| Widget
    Refresh -->|Publish| Status[Status subtitle]
    Refresh -->|Results and revision| Commands[Feature commands]
    Commands -->|Publish if current| Subtitles[Feature subtitles]
```

## Dependencies

Use direct imports so dependencies stay visible. Keep workflow decisions in the command that owns them.

See the [import rules](../extension/eslint.config.js) for permitted dependencies and the [manifest](../extension/package.json) for entry points.
