import { execFile } from "child_process";
import { accessSync } from "fs";
import { expect, vi, test } from "vitest";
import { detectDeveloperTools } from "@/setup/developer-tools";

vi.mock("child_process", () => ({ execFile: vi.fn() }));

vi.mock("fs", () => ({ accessSync: vi.fn(), constants: { X_OK: 1 } }));

const exec = vi.mocked(execFile);

function mockXcodeSelectAvailable() {
  vi.mocked(accessSync).mockImplementation(() => undefined);
}

function mockXcodeSelectUnavailable() {
  vi.mocked(accessSync).mockImplementation(() => {
    throw new Error("ENOENT");
  });
}

function mockCommands(failure: (file: string, args: readonly string[]) => Error | null = () => null) {
  exec.mockImplementation((file, args, _options, callback) => {
    const command = String(file);
    const error = failure(command, Array.isArray(args) ? args : []);

    if (typeof callback === "function") callback(error && Object.assign(error, { cmd: command }), "", "");
    return {} as ReturnType<typeof execFile>;
  });
}

test("accepts a working selected Swift toolchain, including full Xcode", async () => {
  mockXcodeSelectAvailable();
  mockCommands();

  const result = await detectDeveloperTools();

  expect(result).toBe("ready");
  expect(exec).toHaveBeenNthCalledWith(1, "/usr/bin/xcode-select", ["-p"], expect.anything(), expect.any(Function));
  expect(exec).toHaveBeenNthCalledWith(
    2,
    "/usr/bin/xcrun",
    ["swiftc", "--version"],
    expect.anything(),
    expect.any(Function),
  );
});

test("reports developer tools as unavailable when xcode-select is absent", async () => {
  mockXcodeSelectUnavailable();
  mockCommands();

  const result = await detectDeveloperTools();

  expect(result).toBe("unavailable");
  expect(exec).not.toHaveBeenCalled();
});

test("does not invoke xcrun without a selected toolchain", async () => {
  mockXcodeSelectAvailable();
  mockCommands((file) => (file === "/usr/bin/xcode-select" ? new Error("no developer directory") : null));

  const result = await detectDeveloperTools();

  expect(result).toBe("missing");
  expect(exec).toHaveBeenCalledTimes(1);
});

test("detects a broken Swift compiler even when xcode-select succeeds", async () => {
  mockXcodeSelectAvailable();
  mockCommands((file) => (file === "/usr/bin/xcrun" ? new Error("broken compiler") : null));

  const result = await detectDeveloperTools();

  expect(result).toBe("missing");
});

test("requires clang as well as Swift for the companion library", async () => {
  mockXcodeSelectAvailable();
  mockCommands((_file, args) => (args[0] === "clang" ? new Error("missing clang") : null));

  const result = await detectDeveloperTools();

  expect(result).toBe("missing");
});
