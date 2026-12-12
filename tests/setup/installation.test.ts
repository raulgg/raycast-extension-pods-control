import { confirmAlert, launchCommand, showToast, Toast } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { expectConsoleError } from "../console";
import { cliSetup, installedCliSetup, outdatedCliSetup } from "../fixtures/cli-setup";
import { deferred } from "../fixtures/deferred";
import { fakeTimers } from "../fixtures/fake-timers";
import { installCliWithBrew, updateCliWithBrew } from "@/homebrew/commands";
import { detectCliSetup } from "@/setup/detection";
import { promptForCliInstallation, runCliInstallation } from "@/setup/installation";

vi.mock("@/homebrew/commands", () => ({ installCliWithBrew: vi.fn(), updateCliWithBrew: vi.fn() }));

vi.mock("@/setup/detection", () => ({ detectCliSetup: vi.fn() }));

function stubHomebrewInstall() {
  vi.mocked(confirmAlert).mockResolvedValue(true);
  vi.mocked(detectCliSetup).mockResolvedValue(cliSetup());
  vi.mocked(installCliWithBrew).mockImplementation(async () => {
    vi.mocked(detectCliSetup).mockResolvedValue(installedCliSetup());
  });
}

async function progressToast() {
  await vi.advanceTimersByTimeAsync(0);
  return await vi.mocked(showToast).mock.results[0].value;
}

test.each(["installing", "needs-homebrew", "needs-developer-tools", "invalid-cli-path", "needs-link"] as const)(
  "opens persistent setup for %s without an install alert or failure toast",
  async (state) => {
    using timers = fakeTimers();
    stubHomebrewInstall();
    vi.mocked(detectCliSetup).mockResolvedValue(cliSetup({ state }));

    await promptForCliInstallation();

    expect(launchCommand).toHaveBeenCalledWith({ name: "manage-cli", type: "userInitiated" });
    expect(confirmAlert).not.toHaveBeenCalled();
    expect(installCliWithBrew).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  },
);

test("opens setup when detection fails", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup).mockRejectedValueOnce(new Error("brew broken"));

  await promptForCliInstallation();

  expect(launchCommand).toHaveBeenCalledOnce();
  expect(confirmAlert).not.toHaveBeenCalled();
});

test("waits for explicit approval and allows cancellation", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  const approval = deferred<boolean>();
  vi.mocked(confirmAlert).mockReturnValue(approval.promise);

  const running = promptForCliInstallation();
  try {
    await vi.advanceTimersByTimeAsync(0);

    expect(installCliWithBrew).not.toHaveBeenCalled();

    approval.resolve(false);
    await running;

    expect(showToast).not.toHaveBeenCalled();
    expect(confirmAlert).toHaveBeenCalledWith(
      expect.objectContaining({ primaryAction: { title: "Install with Homebrew" } }),
    );
  } finally {
    approval.resolve(false);
    await Promise.allSettled([running]);
  }
});

test("shares concurrent prompts and installs only once", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  const approval = deferred<boolean>();
  vi.mocked(confirmAlert).mockReturnValue(approval.promise);

  const first = promptForCliInstallation();
  const second = promptForCliInstallation();
  try {
    await vi.advanceTimersByTimeAsync(0);

    expect(confirmAlert).toHaveBeenCalledOnce();

    approval.resolve(true);
    await Promise.all([first, second]);

    expect(installCliWithBrew).toHaveBeenCalledOnce();
  } finally {
    approval.resolve(false);
    await Promise.allSettled([first, second]);
  }
});

test("skips installation if another command installed the CLI while the alert was open", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup).mockResolvedValueOnce(cliSetup()).mockResolvedValue(installedCliSetup());

  await promptForCliInstallation();

  expect(installCliWithBrew).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ style: Toast.Style.Success }));
  expect(launchCommand).not.toHaveBeenCalled();
});

test("opens setup instead of reporting ready when a CLI older than the minimum version appears", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup).mockResolvedValue(outdatedCliSetup());

  await promptForCliInstallation();

  expect(launchCommand).toHaveBeenCalledWith({ name: "manage-cli", type: "userInitiated" });
  expect(confirmAlert).not.toHaveBeenCalled();
  expect(showToast).not.toHaveBeenCalled();
});

test("does not install after prerequisites change during confirmation", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup)
    .mockResolvedValueOnce(cliSetup())
    .mockResolvedValue(cliSetup({ state: "needs-homebrew" }));

  await promptForCliInstallation();

  expect(installCliWithBrew).not.toHaveBeenCalled();
  expect((await progressToast()).style).toBe(Toast.Style.Failure);
});

test("returns the verified CLI setup without resuming a command", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();

  const result = await runCliInstallation("install");

  expect(result).toEqual(installedCliSetup());
  const toast = await progressToast();
  expect(toast.style).toBe(Toast.Style.Success);

  expect(launchCommand).not.toHaveBeenCalled();
});

test("updates a Homebrew install", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup).mockResolvedValue(installedCliSetup());

  await runCliInstallation("update");

  expect(updateCliWithBrew).toHaveBeenCalledOnce();
  expect(installCliWithBrew).not.toHaveBeenCalled();
});

test("refuses to update a source-install CLI", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup).mockResolvedValue(cliSetup({ state: "source-cli", cliPath: "/custom/cli" }));

  const result = runCliInstallation("update");

  await expect(result).rejects.toThrow("Setup has changed");
  expect(updateCliWithBrew).not.toHaveBeenCalled();
});

test("re-shows the same toast beyond a minute and stops after success", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  const install = deferred<void>();
  vi.mocked(installCliWithBrew).mockReturnValue(install.promise);

  const running = runCliInstallation("install");
  try {
    const toast = await progressToast();
    await vi.advanceTimersByTimeAsync(66000);

    expect(showToast).toHaveBeenCalledOnce();
    expect(toast.show).toHaveBeenCalled();

    vi.mocked(detectCliSetup).mockResolvedValue(installedCliSetup());

    install.resolve();
    await running;

    const count = vi.mocked(toast.show).mock.calls.length;

    await vi.advanceTimersByTimeAsync(60000);

    expect(toast.show).toHaveBeenCalledTimes(count);
    expect(toast.style).toBe(Toast.Style.Success);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    install.resolve();
    await Promise.allSettled([running]);
  }
});

test("keeps refreshing while verifying the completed Homebrew installation", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  const verification = deferred<ReturnType<typeof cliSetup>>();
  vi.mocked(installCliWithBrew).mockImplementation(async () => {
    vi.mocked(detectCliSetup).mockReturnValue(verification.promise);
  });

  const running = runCliInstallation("install");
  try {
    const toast = await progressToast();
    await vi.advanceTimersByTimeAsync(12000);

    expect(toast.style).toBe(Toast.Style.Animated);
    expect(toast.show).toHaveBeenCalled();

    verification.resolve(installedCliSetup());
    await running;

    expect(toast.style).toBe(Toast.Style.Success);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    verification.resolve(installedCliSetup());
    await Promise.allSettled([running]);
  }
});

test("waits for an in-flight refresh before publishing the final result", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  const install = deferred<void>();
  const refresh = deferred<void>();
  vi.mocked(installCliWithBrew).mockReturnValue(install.promise);

  const running = runCliInstallation("install");
  try {
    const toast = await progressToast();
    vi.mocked(toast.show).mockReturnValueOnce(refresh.promise);
    await vi.advanceTimersByTimeAsync(9000);

    expect(toast.show).toHaveBeenCalledOnce();
    vi.mocked(detectCliSetup).mockResolvedValue(installedCliSetup());

    install.resolve();
    await vi.advanceTimersByTimeAsync(0);

    expect(toast.style).toBe(Toast.Style.Animated);

    refresh.resolve();
    await running;

    expect(toast.style).toBe(Toast.Style.Success);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    install.resolve();
    refresh.resolve();
    await Promise.allSettled([running]);
  }
});

test("does not abort brew when a progress refresh fails", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  const refreshError = new Error("toast unavailable");
  expectConsoleError("Could not refresh installation progress", refreshError);
  const install = deferred<void>();
  vi.mocked(installCliWithBrew).mockReturnValue(install.promise);

  const running = runCliInstallation("install");
  try {
    const toast = await progressToast();
    vi.mocked(toast.show).mockRejectedValueOnce(refreshError);
    await vi.advanceTimersByTimeAsync(6000);

    expect(toast.show).toHaveBeenCalledTimes(2);
    vi.mocked(detectCliSetup).mockResolvedValue(installedCliSetup());

    install.resolve();
    await running;

    expect(toast.style).toBe(Toast.Style.Success);
  } finally {
    install.resolve();
    await Promise.allSettled([running]);
  }
});

test("stops progress on failure and allows a later retry", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(installCliWithBrew).mockRejectedValueOnce(new Error("brew failed\nrepair instructions"));

  const result = runCliInstallation("install");

  await expect(result).rejects.toThrow("repair instructions");
  const toast = await progressToast();
  expect(toast.style).toBe(Toast.Style.Failure);
  expect(vi.getTimerCount()).toBe(0);

  await toast.primaryAction.onAction(toast);

  expect(launchCommand).toHaveBeenCalledOnce();

  const result2 = runCliInstallation("install");

  await expect(result2).resolves.toEqual(installedCliSetup());
});

test("requires the active CLI to resolve to the Homebrew installation after success", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(installCliWithBrew).mockResolvedValue(undefined);

  const result = runCliInstallation("install");

  await expect(result).rejects.toThrow("CLI is not ready to use");
});

test("fails with a setup action when Homebrew leaves a CLI older than the minimum version", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup).mockResolvedValue(outdatedCliSetup());

  const result = runCliInstallation("update");

  await expect(result).rejects.toThrow("CLI is not ready to use");
  expect(updateCliWithBrew).toHaveBeenCalledOnce();
  const toast = await progressToast();
  expect(toast.style).toBe(Toast.Style.Failure);
  expect(toast.primaryAction.title).toBe("Open pods-control CLI Setup");

  await toast.primaryAction.onAction(toast);

  expect(launchCommand).toHaveBeenCalledWith({ name: "manage-cli", type: "userInitiated" });
});

test("does not report ready when an install finds a CLI older than the minimum version", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  vi.mocked(detectCliSetup).mockResolvedValue(outdatedCliSetup());

  const result = runCliInstallation("install");

  await expect(result).rejects.toThrow("CLI is not ready to use");
  expect(installCliWithBrew).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledOnce();
  expect(showToast).toHaveBeenCalledWith(
    expect.objectContaining({
      style: Toast.Style.Failure,
      primaryAction: expect.objectContaining({ title: "Open pods-control CLI Setup" }),
    }),
  );
});

test("shares an in-flight operation across callers", async () => {
  using timers = fakeTimers();
  stubHomebrewInstall();
  const install = deferred<void>();
  vi.mocked(installCliWithBrew).mockReturnValue(install.promise);

  const first = runCliInstallation("install");
  const second = runCliInstallation("install");
  try {
    await vi.advanceTimersByTimeAsync(0);

    expect(installCliWithBrew).toHaveBeenCalledOnce();
    vi.mocked(detectCliSetup).mockResolvedValue(installedCliSetup());

    install.resolve();
    await Promise.all([first, second]);
  } finally {
    install.resolve();
    await Promise.allSettled([first, second]);
  }
});
