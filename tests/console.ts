import { beforeEach, expect, onTestFinished, vi } from "vitest";

let errors: unknown[][];
let warnings: unknown[][];
let expectedErrors: unknown[][];
let expectedWarnings: unknown[][];

beforeEach(() => {
  errors = [];
  warnings = [];
  expectedErrors = [];
  expectedWarnings = [];
  vi.spyOn(console, "error").mockImplementation((...args) => {
    errors.push(args);
  });
  vi.spyOn(console, "warn").mockImplementation((...args) => {
    warnings.push(args);
  });

  // Include diagnostics from fixture cleanup in the test's expectations.
  onTestFinished(() => {
    try {
      expect(errors, "console.error calls must match the errors declared by this scenario").toEqual(expectedErrors);
      expect(warnings, "console.warn calls must match the warnings declared by this scenario").toEqual(
        expectedWarnings,
      );
    } finally {
      vi.mocked(console.error).mockRestore();
      vi.mocked(console.warn).mockRestore();
    }
  });
});

export function expectConsoleError(tag: string, error: unknown) {
  expectedErrors.push([tag, error]);
}

export function expectConsoleWarning(tag: string, error: unknown) {
  expectedWarnings.push([tag, error]);
}
