import { realpathSync } from "fs";
import { expect, vi, test } from "vitest";
import type * as CliDiscovery from "@/cli/discovery";
import type * as CliVersion from "@/cli/version";
import { findBrewPrefixCli, findCliPath, getConfiguredCliPath } from "@/cli/discovery";
import { readInstalledVersion } from "@/cli/version";
import { findBrewCliPrefix, findBrewLatestVersion, findBrewLinkedKeg, findBrewPath } from "@/homebrew/commands";
import { isBrewOperationRunning } from "@/homebrew/lock";
import { detectCliSetup } from "@/setup/detection";
import { detectDeveloperTools } from "@/setup/developer-tools";
import { fetchLatestGithubRelease } from "@/setup/latest-release";

vi.mock("@/homebrew/lock", () => ({ isBrewOperationRunning: vi.fn(async () => false) }));

vi.mock("fs", () => ({ realpathSync: vi.fn() }));

vi.mock("@/homebrew/commands", () => ({
  findBrewCliPrefix: vi.fn(),
  findBrewLatestVersion: vi.fn(async () => null),
  findBrewLinkedKeg: vi.fn(async () => null),
  findBrewPath: vi.fn(),
}));

vi.mock("@/cli/discovery", async (importOriginal) => {
  const actual = await importOriginal<typeof CliDiscovery>();
  return { ...actual, findBrewPrefixCli: vi.fn(), findCliPath: vi.fn(), getConfiguredCliPath: vi.fn() };
});

vi.mock("@/cli/version", async (importOriginal) => {
  const actual = await importOriginal<typeof CliVersion>();
  return { ...actual, readInstalledVersion: vi.fn(async () => null) };
});

vi.mock("@/setup/latest-release", () => ({
  fetchLatestGithubRelease: vi.fn(async () => ({
    version: null,
    source: null,
    liveCheckFailed: true,
  })),
}));

vi.mock("@/setup/developer-tools", () => ({ detectDeveloperTools: vi.fn() }));

interface Machine {
  cliPath?: string | null;
  configuredCliPath?: string | null;
  brewPath?: string | null;
  brewCliPrefix?: string | null;
  developerTools?: "ready" | "missing" | "unavailable";
  realPath?: string;
}

function stubMachine({
  cliPath = null,
  configuredCliPath = null,
  brewPath = "/opt/homebrew/bin/brew",
  brewCliPrefix = null,
  developerTools = "ready",
  realPath,
}: Machine = {}) {
  vi.mocked(findCliPath).mockReturnValue(cliPath);
  vi.mocked(getConfiguredCliPath).mockReturnValue(configuredCliPath);
  vi.mocked(findBrewPath).mockReturnValue(brewPath);
  vi.mocked(findBrewCliPrefix).mockResolvedValue(brewCliPrefix);
  vi.mocked(detectDeveloperTools).mockResolvedValue(developerTools);
  if (realPath) vi.mocked(realpathSync).mockReturnValue(realPath);
  else vi.mocked(realpathSync).mockImplementation((path) => String(path));
}

const HOMEBREW_CLI = {
  cliPath: "/opt/homebrew/bin/pods-control",
  brewCliPrefix: "/opt/homebrew/opt/pods-control",
  realPath: "/opt/homebrew/Cellar/pods-control/0.5.0/bin/pods-control",
};

test("offers installation when Homebrew and tools are ready", async () => {
  stubMachine();

  const result = (await detectCliSetup()).state;

  expect(result).toBe("install");
});

test.each(["missing", "unavailable"] as const)("reports %s developer tools before trying brew", async (status) => {
  stubMachine({ developerTools: status });

  const result = await detectCliSetup();

  expect(result).toMatchObject({ state: "needs-developer-tools", developerTools: status });
  expect(findBrewCliPrefix).not.toHaveBeenCalled();
});

test("detects a Homebrew CLI through symlinks, including through the CLI Path", async () => {
  stubMachine({
    cliPath: "/custom/cli",
    configuredCliPath: "/custom/cli",
    brewCliPrefix: "/opt/homebrew/opt/pods-control",
    realPath: "/opt/homebrew/Cellar/pods-control/0.5.0/bin/pods-control",
  });

  const result = (await detectCliSetup()).state;

  expect(result).toBe("update");
});

test("does not update a source-install CLI just because Homebrew is available", async () => {
  stubMachine({ cliPath: "/usr/local/bin/pods-control" });

  const result = (await detectCliSetup()).state;

  expect(result).toBe("source-cli");
});

test("does not update an unrelated Homebrew CLI when a custom CLI is active", async () => {
  stubMachine({ cliPath: "/custom/cli", brewCliPrefix: "/opt/homebrew/opt/pods-control" });

  const result = (await detectCliSetup()).state;

  expect(result).toBe("source-cli");
});

test("reports a stale CLI Path before offering any installation", async () => {
  stubMachine({ configuredCliPath: "/old/cli" });

  const result = (await detectCliSetup()).state;

  expect(result).toBe("invalid-cli-path");
});

test.each([
  { name: "an unlinked formula", linked: false },
  { name: "a formula Homebrew already reports as linked", linked: true },
  { name: "a link status Homebrew cannot report", linked: null },
] as const)("offers linking when the keg CLI exists behind $name", async ({ linked }) => {
  stubMachine({ brewCliPrefix: "/opt/homebrew/opt/pods-control" });
  vi.mocked(findBrewPrefixCli).mockReturnValue("/opt/homebrew/opt/pods-control/bin/pods-control");
  vi.mocked(findBrewLinkedKeg).mockResolvedValue(linked);

  const result = await detectCliSetup();

  expect(result).toMatchObject({ state: "needs-link", brewLinked: linked });
  expect(findBrewPrefixCli).toHaveBeenCalledWith("/opt/homebrew/opt/pods-control");
});

test("asks for a reinstall when the Homebrew keg has no usable CLI", async () => {
  stubMachine({ brewCliPrefix: "/opt/homebrew/opt/pods-control" });
  vi.mocked(findBrewPrefixCli).mockReturnValue(null);

  const result = await detectCliSetup();

  expect(result).toMatchObject({ state: "needs-reinstall", brewLinked: null });
  expect(findBrewLinkedKeg).not.toHaveBeenCalled();
});

test("surfaces broken Homebrew instead of treating it as a missing formula", async () => {
  stubMachine();
  vi.mocked(findBrewCliPrefix).mockRejectedValueOnce(new Error("Homebrew permissions need repair"));

  const result = detectCliSetup();

  await expect(result).rejects.toThrow("permissions");
});

test.each([
  { name: "missing Homebrew and xcode-select", brewPath: null, tools: "unavailable", state: "needs-developer-tools" },
  {
    name: "Homebrew with missing xcode-select",
    brewPath: "/opt/homebrew/bin/brew",
    tools: "unavailable",
    state: "needs-developer-tools",
  },
  { name: "ready tools without Homebrew", brewPath: null, tools: "ready", state: "needs-homebrew" },
] as const)("prioritizes prerequisites for $name", async ({ brewPath, tools, state }) => {
  stubMachine({ brewPath, developerTools: tools });

  const setup = await detectCliSetup();

  expect(setup).toMatchObject({ state, brewPath, developerTools: tools });
  expect(findBrewCliPrefix).not.toHaveBeenCalled();
});

test("reports an active install before checking prerequisites or querying Homebrew", async () => {
  stubMachine();
  vi.mocked(isBrewOperationRunning).mockResolvedValueOnce(true);

  const result = (await detectCliSetup()).state;

  expect(result).toBe("installing");
  expect(detectDeveloperTools).not.toHaveBeenCalled();
  expect(findBrewCliPrefix).not.toHaveBeenCalled();
});

test("does not query CLI versions when the CLI still needs installation", async () => {
  stubMachine();

  await detectCliSetup();

  expect(readInstalledVersion).not.toHaveBeenCalled();
  expect(findBrewLatestVersion).not.toHaveBeenCalled();
  expect(fetchLatestGithubRelease).not.toHaveBeenCalled();
  expect(findBrewLinkedKeg).not.toHaveBeenCalled();
});

test("reports a Homebrew CLI as up to date when it matches the tap version", async () => {
  stubMachine({ ...HOMEBREW_CLI });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.5.0");
  vi.mocked(findBrewLatestVersion).mockResolvedValue("0.5.0");

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "update",
    installationMethod: "homebrew",
    installedVersion: "0.5.0",
    latestVersion: "0.5.0",
    latestSource: "homebrew",
    liveCheckFailed: false,
    versionStatus: "up-to-date",
    meetsMinimum: true,
  });
  expect(fetchLatestGithubRelease).not.toHaveBeenCalled();

  expect(findBrewLinkedKeg).not.toHaveBeenCalled();
});

test("reports a Homebrew CLI update when the installed version is older than the tap", async () => {
  stubMachine({ ...HOMEBREW_CLI });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.3.0");
  vi.mocked(findBrewLatestVersion).mockResolvedValue("0.5.0");

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "update",
    installationMethod: "homebrew",
    installedVersion: "0.3.0",
    latestVersion: "0.5.0",
    latestSource: "homebrew",
    versionStatus: "update-available",
    meetsMinimum: false,
  });
});

test("leaves latest unknown when brew info fails for a Homebrew CLI", async () => {
  stubMachine({ ...HOMEBREW_CLI });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.5.0");
  vi.mocked(findBrewLatestVersion).mockResolvedValue(null);

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "update",
    installedVersion: "0.5.0",
    latestVersion: null,
    latestSource: null,
    liveCheckFailed: true,
    versionStatus: "unknown",
    meetsMinimum: true,
  });
});

test("leaves latest unknown when the Homebrew latest check rejects", async () => {
  stubMachine({ ...HOMEBREW_CLI });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.5.0");
  vi.mocked(findBrewLatestVersion).mockRejectedValue(new Error("brew info failed"));

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "update",
    installedVersion: "0.5.0",
    latestVersion: null,
    latestSource: null,
    liveCheckFailed: true,
    versionStatus: "unknown",
    meetsMinimum: true,
  });
});

test("treats a stale tap that matches an old install as up to date and below the minimum", async () => {
  stubMachine({
    cliPath: "/opt/homebrew/bin/pods-control",
    brewCliPrefix: "/opt/homebrew/opt/pods-control",
    realPath: "/opt/homebrew/Cellar/pods-control/0.3.0/bin/pods-control",
  });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.3.0");
  vi.mocked(findBrewLatestVersion).mockResolvedValue("0.3.0");

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "update",
    installedVersion: "0.3.0",
    latestVersion: "0.3.0",
    latestSource: "homebrew",
    liveCheckFailed: false,
    versionStatus: "up-to-date",
    meetsMinimum: false,
  });
});

test("reports a source-install CLI as up to date when it matches the GitHub release", async () => {
  stubMachine({ cliPath: "/usr/local/bin/pods-control", brewPath: null });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.5.0");
  vi.mocked(fetchLatestGithubRelease).mockResolvedValue({
    version: "0.5.0",
    source: "github",
    liveCheckFailed: false,
  });

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "source-cli",
    installationMethod: "source",
    installedVersion: "0.5.0",
    latestVersion: "0.5.0",
    latestSource: "github",
    liveCheckFailed: false,
    versionStatus: "up-to-date",
    meetsMinimum: true,
  });
  expect(findBrewLatestVersion).not.toHaveBeenCalled();
});

test("reports a source-install CLI update when GitHub has a newer release", async () => {
  stubMachine({ cliPath: "/usr/local/bin/pods-control" });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.3.0");
  vi.mocked(fetchLatestGithubRelease).mockResolvedValue({
    version: "0.4.0",
    source: "github",
    liveCheckFailed: false,
  });

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "source-cli",
    installationMethod: "source",
    installedVersion: "0.3.0",
    latestVersion: "0.4.0",
    latestSource: "github",
    versionStatus: "update-available",
    meetsMinimum: false,
  });
});

test("leaves latest unknown when the GitHub latest-release check fails", async () => {
  stubMachine({ cliPath: "/usr/local/bin/pods-control", brewPath: null });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.5.0");
  vi.mocked(fetchLatestGithubRelease).mockResolvedValue({
    version: null,
    source: null,
    liveCheckFailed: true,
  });

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "source-cli",
    installedVersion: "0.5.0",
    latestVersion: null,
    latestSource: null,
    liveCheckFailed: true,
    versionStatus: "unknown",
    meetsMinimum: true,
  });
});

test("treats a CLI newer than the live GitHub release as up to date", async () => {
  stubMachine({ cliPath: "/usr/local/bin/pods-control", brewPath: null });
  vi.mocked(readInstalledVersion).mockResolvedValue("0.5.0");
  vi.mocked(fetchLatestGithubRelease).mockResolvedValue({
    version: "0.4.0",
    source: "github",
    liveCheckFailed: false,
  });

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "source-cli",
    installedVersion: "0.5.0",
    latestVersion: "0.4.0",
    latestSource: "github",
    versionStatus: "up-to-date",
    meetsMinimum: true,
  });
});

test("keeps the Homebrew CLI state when the version command fails", async () => {
  stubMachine({ ...HOMEBREW_CLI });
  vi.mocked(readInstalledVersion).mockResolvedValue(null);
  vi.mocked(findBrewLatestVersion).mockResolvedValue("0.4.0");

  const result = await detectCliSetup();

  expect(result).toMatchObject({
    state: "update",
    installationMethod: "homebrew",
    installedVersion: null,
    latestVersion: "0.4.0",
    latestSource: "homebrew",
    versionStatus: "unknown",
    meetsMinimum: null,
  });
});
