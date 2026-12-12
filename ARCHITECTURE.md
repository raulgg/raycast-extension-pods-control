# Architecture

`extension/` holds only what ships to the Raycast Store, plus a short `CONTRIBUTING.md` that points to the full guide. Tests, test tooling, and the other contributor docs stay at the repository root, because Raycast's publish tooling copies the folder it runs in.

Pods Control has eight Raycast command entry points in `extension/src/` and one widget entry point, the Pods Status widget, at `extension/src/widgets/status.tsx`. Keep those filenames and their manifest identifiers stable (`pods-status`, `manage-cli`, and the widget's `status` among them). The folders below group the implementation by responsibility; none of them changes the CLI's contract. The wrapped CLI is `pods-control` from `raulgg/tap/pods-control`, minimum `v0.5.0`.

## Finding the code

| Task                                                          | Start here                                                                                                                                                        |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Follow a set command                                          | `extension/src/set-*.ts` → `controls/delegate-listening-mode.ts` → Cycle entrypoint → `controls/listening-mode.ts`                                                |
| Change cycling or Conversation Awareness logic                | `extension/src/controls/`                                                                                                                                         |
| Understand a background launch payload                        | `extension/src/commands/launch-context.ts`                                                                                                                        |
| Follow combined status reads and subtitle dispatch            | `extension/src/status/refresh.ts`                                                                                                                                 |
| Understand subtitle ordering across commands                  | `extension/src/subtitles/coordination.ts`                                                                                                                         |
| Inspect CLI arguments and confirmed-state handling            | `extension/src/cli/client.ts`                                                                                                                                     |
| Inspect CLI version comparison                                | `extension/src/cli/version.ts`                                                                                                                                    |
| Inspect executable discovery and search paths                 | `extension/src/cli/discovery.ts`, `extension/src/cli/preferences.ts`                                                                                              |
| Inspect JSON validation or error classification               | `extension/src/cli/protocol.ts`, `extension/src/cli/errors.ts`, `extension/src/cli/transport.ts`                                                                  |
| Change CLI setup screens or actions                           | `extension/src/setup/screens.ts`, `view.tsx`, `lifecycle.ts`                                                                                                      |
| Understand setup detection or installation                    | `extension/src/setup/detection.ts`, `developer-tools.ts`, `latest-release.ts`, `installation.ts`                                                                  |
| Understand the pre-command CLI check                          | `extension/src/setup/guard.ts`, `navigation.ts`                                                                                                                   |
| Understand Homebrew termination and locking                   | `extension/src/homebrew/commands.ts`, `lock.ts`, `process-lifetime.ts`                                                                                            |
| Change what the Pods Status widget's card shows               | `extension/src/widgets/status/card.ts`, `card-model.ts`, `empty-cards.ts`, `feature-rows.ts`, `rows-card.ts`, `device-row.ts`, `recent-read.ts`                   |
| Follow a Pods Status widget launch or action                  | `extension/src/widgets/status/status-refresh-request.ts`, `use-status-refresh-request.ts`, `card-actions.ts`, `action-launches.ts`, `command-turned-off-error.ts` |
| Inspect the last confirmed state the Pods Status widget reads | `extension/src/confirmed-state/format.ts`, `read.ts`, `write.ts`                                                                                                  |
| Change state labels or symbols                                | `extension/src/features/presentation.ts`                                                                                                                          |
| Change control toasts or error actions                        | `extension/src/feedback/`                                                                                                                                         |

## Module map

Solid arrows are imports. Dashed arrows are Raycast command launches. Shared types, constants, and presentation helpers are omitted.

```mermaid
flowchart TD
  Entry[Raycast entrypoints] --> Contracts[commands: names and launch contexts]
  Entry --> Controls[controls: delegation, set, cycle, toggle]
  Entry --> Status[status: refresh and feedback]
  Entry --> Setup[setup: guard, detection, installation, view]
  Controls --> Setup
  Controls --> Subtitles[subtitles: feature publishing and coordination]
  Status --> Subtitles
  Controls --> Client[cli/client]
  Status --> Client
  Subtitles --> Client
  Controls -. Request background refresh .-> Entry
  Status -. Dispatch feature subtitles .-> Entry
  Client --> Transport[cli/transport]
  Transport --> Discovery[cli/discovery]
  Transport --> Protocol[cli/protocol, errors and types]
  Setup --> Discovery
  Setup --> Brew[homebrew: commands, lock, process lifetime]
  Controls --> Feedback[feedback: toast lifecycle and error actions]
  Status --> Feedback
  Setup --> Feedback
  Controls --> Domain[features: control types and formatting]
  Status --> Domain
  Subtitles --> Domain
  Client --> Domain
  Controls --> ConfirmedState[confirmed-state: format, read, write]
  Status --> ConfirmedState
  Subtitles --> ConfirmedState
  ConfirmedState --> Protocol
  ConfirmedState --> Files[files: atomic writes]
  Subtitles --> Files
  WidgetEntry[Pods Status widget entry point] --> WidgetStatus[widgets/status: view, card, card actions, status refresh request]
  WidgetStatus --> ConfirmedState
  WidgetStatus --> Discovery
  WidgetStatus --> Domain
  WidgetStatus -. Request status refresh .-> Entry
  WidgetStatus -. Run control command .-> Entry
```

Raycast metadata updates apply in the executing command's context. Set commands therefore delegate to Cycle Listening Mode, and the status command dispatches confirmed values back to the feature commands. Preserve these launches when reorganizing files.

## Dependency rules

ESLint enforces these boundaries for production code. Keep `extension/eslint.config.js` in sync with this list.

- Entrypoints route user and background launches. They may depend on feature modules; feature modules never import entrypoints.
- `commands/` owns command identifiers and launch payload validation. It depends only on `features/`.
- `features/` holds the tokens and labels for the features of the connected device (listening mode and Conversation Awareness). It has no Raycast or Node dependencies.
- `cli/` owns the external CLI contract and execution. It never imports setup, controls, status, subtitles, or feedback.
- `subtitles/` reads state through the CLI client and publishes metadata. It never imports controls or status.
- The Pods Status widget's entry point, `widgets/status.tsx`, only re-exports its view from `widgets/status/`. Nothing outside `widgets/` imports from it.
- `confirmed-state/` owns the last confirmed state that the Pods Status widget shows. It depends only on `features/`, `files/`, and on `cli/errors.ts`, `cli/protocol.ts`, and `cli/types.ts`, which never run the CLI. Only code that reads under the operation lock imports `write.ts`; the widget imports only `format.ts` (the types and the file name) and `read.ts`.
- `widgets/status/` maps the last confirmed state to the card and launches commands. It never imports the CLI client, the CLI transport, the CLI version check, the lock, or child processes. It reaches Refresh Pods Status and the control commands only through Raycast launches.
- ESLint checks only direct imports. The folder lists, and the rule that `cli/discovery.ts`, `preferences.ts`, `errors.ts`, and `types.ts` never import the client or transport, keep the widget's whole import chain away from the CLI and the lock.
- `controls/` and `status/` coordinate their own workflows and talk to each other only through Raycast launches.
- `setup/` owns CLI detection, install, update, and recovery. `homebrew/` owns command execution, OS locks, and supervisor cleanup.
- `feedback/` owns shared Raycast feedback primitives and has no feature dependencies.
- `files/` owns atomic file writes for the support files that `subtitles/` and `confirmed-state/` keep. It has no project dependencies.
- Production modules never import tests or test helpers. Unit tests live in `tests/`, in the same subfolders as their modules; composed workflows, real-process tests, and macOS lock tests live in `tests/integration/`.

Use direct imports. Avoid barrel files and generic workflow abstractions that hide command-specific behavior.

## Behavior contracts

These describe existing behavior. Changing any of them needs its own behavior review.

**Commands and delegation**

- Set-command delegation keeps its guarded fallback. Setup belongs to the originating command, and a successful installation never resumes the original command.
- Invalid or legacy background contexts without a usable revision trigger a fresh read. A valid context may carry an explicit null state. User-initiated invalid contexts keep their existing error handling.
- Background commands stay silent, never start an installation, and never change a listening setting.
- Preserve command identifiers, preference keys, visible messages, action ordering, shortcuts, and CLI version references during structural maintenance.
- A Pods Status widget action changes a feature only by launching a control command with a user-initiated launch, as set commands delegate, and requests a status refresh only by launching Refresh Pods Status in the background. The widget never runs a control itself, and an action never waits for the launched command to finish.
- A Pods Status widget action whose launch fails within 1 s shows a failure toast: "<command title> is turned off" for a turned-off command, otherwise "Couldn't launch <command title>". A launch failure after that is only logged.
- The Pods Status widget sends Raycast a new render only when its card changes. A store write that leaves the card as it was, such as a read that confirms the same state, renders nothing, because Raycast warns about, and may end, an extension that renders many times without changes.

**CLI client**

- Writes use confirmed readback. A no-op that confirms the requested state is accepted. Preserve invalid-envelope checks and process-failure precedence.
- Classify a CLI failure from the JSON `error` token. Keep the process exit status in diagnostics only. Do not map it to an error code; the CLI can renumber statuses without changing the token. An unrecognized token stays `unknown` and the toast names that token.
- A custom CLI path overrides automatic discovery, including when it is invalid. Preserve search order, arguments, timeouts, buffer limits, and bounded diagnostics.

**Locks and subtitles**

- Control operations, feature refreshes, and status snapshots take one operation lock, so only one CLI transaction runs at a time. Metadata writes compare durable revisions under the metadata lock.
- Preserve lock filenames, revision JSON keys, lock acquisition order, and atomic revision writes. A delayed publication must not overwrite a newer operation.
- Every status refresh and fallback feature-subtitle refresh writes each read's confirmed state or outcome for the Pods Status widget, and every control command that ends with a confirmed state writes that state. Each write happens under the operation lock, before the lock is released. Background launches that dispatch subtitles never write.
- A widget refresh requests a status refresh by launching Refresh Pods Status in the background after its first finished render, without awaiting it, unless the latest read finished less than 10 s ago. The Pods Status widget never runs the CLI or takes the operation lock.
- A control command requests a status refresh after releasing its operation lock, including after a failed CLI action. A lock acquisition failure does not run the CLI.
- The combined subtitle keeps its last confirmed value on transient or malformed total reads. Not connected, unavailable features, and partial reads keep their separate outcomes. Feature subtitles can reset independently.

**Setup and updates**

- Setup detection precedence, persistent completion and error screens, cancellation guards, and in-process pending promises stay unchanged.
- An update is offered when the latest release is newer than the installed CLI, when the latest check fails, when the installed version cannot be read, or when the installed CLI is below `MIN_CLI_VERSION`. `MIN_CLI_VERSION` is a compatibility floor only; latest versions come from Homebrew (`brew info`, local tap, no `brew update`) or GitHub (`releases/latest`). The copied source-install command resolves `releases/latest`. User-facing docs link GitHub `HEAD`.
- Actions follow the current setup state: Homebrew install help only when Homebrew is missing, the source-install copy only for a source install that needs an update, and no update or install-docs action on an up-to-date CLI.
- When Homebrew owns the formula but discovery finds no CLI, setup diagnoses before recommending: a keg without a usable executable gets `brew reinstall`; a usable keg executable gets `brew link`, or `brew link --overwrite` when Homebrew's `linked_keg` says it is already linked; an unreadable link status keeps the plain link. The keg path is diagnostic only and never joins `CLI_SEARCH_PATHS`. Homebrew is asked for link status only on this path.

**Homebrew processes**

- Homebrew holds its OS lock until descendant cleanup finishes, including timeout escalation and parent termination.
- The CLI transport and the Homebrew supervisor have different lifetimes; keep their execution mechanisms separate.

## Verification

See [TESTING.md](TESTING.md) for the kinds of test, conventions, and the commands to run before you finish. Raycast rendering, Pods Status widget rendering and widget-action window behavior, HUD fallback, Homebrew installation, and AirPods or Beats hardware are not covered by automated tests; check those manually against a distribution build with compatible hardware connected.
