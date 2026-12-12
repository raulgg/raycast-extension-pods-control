import { launchCommand, open, showToast } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { openCliSetup } from "@/setup/navigation";

test("offers installation instructions if the setup command is disabled, without retrying the launch", async () => {
  vi.mocked(launchCommand).mockRejectedValueOnce(new Error("command disabled"));

  await openCliSetup();

  expect(launchCommand).toHaveBeenCalledOnce();
  const toast = await vi.mocked(showToast).mock.results[0].value;

  await toast.primaryAction.onAction(toast);

  expect(open).toHaveBeenCalledWith("https://github.com/raulgg/pods-control/blob/HEAD/README.md#install");
});
