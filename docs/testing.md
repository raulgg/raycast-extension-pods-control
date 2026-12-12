# Testing

## Writing tests

Use top-level tests and name each parameterized case. Keep multiple steps together only when they prove the same rule.

Separate setup, action and assertions with blank lines. Repeat the spacing for later steps. Omit empty phases.

Assert observable results. Write expected values independently of the implementation. Avoid tautologies, incidental wording and checks that cannot fail.

## Choosing a test

Prefer a unit test. Use an integration test when the rule depends on modules working together or on a real process or OS resource. Keep the boundary under test real. Restrict platform-specific tests to their platform.

Keep automated tests offline and independent of installed tools, devices and native Raycast windows. Opt view tests into `happy-dom` with a file-level environment directive.

See the [test configuration](../vitest.config.ts) for discovery and environments, and [console expectations](../tests/console.ts) for intentional diagnostics.

## Isolation

Create state inside each test. Keep shared fixtures stateless and test-only code out of production.

Use `using` or `await using` for fixtures that own resources. Otherwise register cleanup at acquisition. Settle pending work before restoring timers or releasing resources, even on failure.

Attach rejection assertions before advancing time or releasing a deferred failure. After isolation changes, rerun tests in shuffled order and record the seed.

## Manual checks

Check affected areas in a distribution build: native Raycast presentation and actions, CLI setup, and device behavior.
