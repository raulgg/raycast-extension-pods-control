import { accessSync, statSync } from "fs";
import { getPreferenceValues } from "@raycast/api";
import { expect, vi, test } from "vitest";
import type * as Fs from "fs";
import { findBrewPrefixCli, findCliPath, isCliInstalled } from "@/cli/discovery";

vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<typeof Fs>();
  return {
    ...actual,
    accessSync: vi.fn(),
    statSync: vi.fn(),
    constants: { ...actual.constants, X_OK: 1 },
  };
});

const mockAccessSync = vi.mocked(accessSync);

const mockStatSync = vi.mocked(statSync);

const mockGetPreferenceValues = vi.mocked(getPreferenceValues);

function stubMachine({ cliPath, paths = [], isFile = true }: { cliPath?: string; paths?: string[]; isFile?: boolean }) {
  mockGetPreferenceValues.mockReturnValue((cliPath === undefined ? {} : { cliPath }) as never);
  mockStatSync.mockReturnValue({ isFile: () => isFile } as never);
  mockAccessSync.mockImplementation(((path: string) => {
    if (!paths.includes(path)) {
      throw new Error(`ENOENT: ${path}`);
    }
  }) as typeof accessSync);
}

test("returns the Homebrew path when the CLI is there", () => {
  stubMachine({ paths: ["/opt/homebrew/bin/pods-control", "/usr/local/bin/pods-control"] });

  const result = findCliPath();

  expect(result).toBe("/opt/homebrew/bin/pods-control");
});

test("falls back to the next search path", () => {
  stubMachine({ paths: ["/usr/local/bin/pods-control"] });

  const result = findCliPath();

  expect(result).toBe("/usr/local/bin/pods-control");
});

test("returns null when the CLI is nowhere to be found", () => {
  stubMachine({});

  const result = findCliPath();

  expect(result).toBeNull();
});

test("uses the CLI Path preference when set", () => {
  stubMachine({ cliPath: "/custom/bin/pods-control", paths: ["/custom/bin/pods-control"] });

  const result = findCliPath();

  expect(result).toBe("/custom/bin/pods-control");
});

test("does not fall back to default paths when the CLI Path preference is invalid", () => {
  stubMachine({ cliPath: "/custom/bin/pods-control", paths: ["/opt/homebrew/bin/pods-control"] });

  const result = findCliPath();

  expect(result).toBeNull();
});

test("rejects a CLI Path preference that points at a directory", () => {
  stubMachine({ cliPath: "/opt/homebrew/bin", paths: ["/opt/homebrew/bin"], isFile: false });

  const result = findCliPath();

  expect(result).toBeNull();
});

test("ignores a whitespace-only CLI Path preference", () => {
  stubMachine({ cliPath: "   ", paths: ["/opt/homebrew/bin/pods-control"] });

  const result = findCliPath();

  expect(result).toBe("/opt/homebrew/bin/pods-control");
});

test("finds the CLI inside a Homebrew keg that no search path exposes", () => {
  stubMachine({ paths: ["/opt/homebrew/opt/pods-control/bin/pods-control"] });

  const result = findBrewPrefixCli("/opt/homebrew/opt/pods-control");

  expect(result).toBe("/opt/homebrew/opt/pods-control/bin/pods-control");

  expect(findCliPath()).toBeNull();
});

test.each([
  { name: "the keg holds no executable", paths: [], isFile: true },
  { name: "the keg path is a directory", paths: ["/opt/homebrew/opt/pods-control/bin/pods-control"], isFile: false },
])("reports no keg CLI when $name", ({ paths, isFile }) => {
  stubMachine({ paths, isFile });

  const result = findBrewPrefixCli("/opt/homebrew/opt/pods-control");

  expect(result).toBeNull();
});

test("reports whether the CLI is installed", () => {
  stubMachine({});

  const result = isCliInstalled();

  expect(result).toBe(false);

  stubMachine({ paths: ["/opt/homebrew/bin/pods-control"] });
  const result2 = isCliInstalled();

  expect(result2).toBe(true);
});
