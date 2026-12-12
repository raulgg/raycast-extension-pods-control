import { updateCommandMetadata } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { expectConsoleError } from "../console";
import { createSupportDirectory } from "../fixtures/support-directory";
import { publishCommandSubtitle, resetCommandSubtitle } from "@/subtitles/coordination";

const mockUpdateCommandMetadata = vi.mocked(updateCommandMetadata);

test.skipIf(process.platform !== "darwin")(
  "publishes a dynamic subtitle and then restores the manifest subtitle",
  async () => {
    using supportDirectory = createSupportDirectory();
    const options = { channel: "listening-mode" as const };

    await publishCommandSubtitle("◑ Adaptive", options);

    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "◑ Adaptive" });

    await resetCommandSubtitle(options);

    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "Pods Control" });
  },
);

test.skipIf(process.platform !== "darwin")("restores the manifest subtitle when publication fails", async () => {
  using supportDirectory = createSupportDirectory();
  const options = { channel: "listening-mode" as const };
  const error = new Error("metadata failed");
  expectConsoleError("Failed to update the command subtitle", error);
  mockUpdateCommandMetadata.mockRejectedValueOnce(error);

  await publishCommandSubtitle("◑ Adaptive", options);

  expect(mockUpdateCommandMetadata).toHaveBeenNthCalledWith(1, { subtitle: "◑ Adaptive" });
  expect(mockUpdateCommandMetadata).toHaveBeenNthCalledWith(2, { subtitle: "Pods Control" });
});

test.skipIf(process.platform !== "darwin")("does not surface reset failures", async () => {
  using supportDirectory = createSupportDirectory();
  const options = { channel: "listening-mode" as const };
  const error = new Error("metadata failed");
  expectConsoleError("Failed to restore the command subtitle", error);
  mockUpdateCommandMetadata.mockRejectedValueOnce(error);

  const result = resetCommandSubtitle(options);

  await expect(result).resolves.toBeUndefined();
});
