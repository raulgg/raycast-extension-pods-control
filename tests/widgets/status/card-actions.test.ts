import { open } from "@raycast/api";
import { expect, test, vi } from "vitest";
import { runCardAction } from "@/widgets/status/card-actions";

test("Open Bluetooth Settings opens the Bluetooth pane of System Settings", async () => {
  // Given
  vi.mocked(open).mockResolvedValue();

  // When
  await runCardAction("open-bluetooth-settings");

  // Then
  expect(vi.mocked(open).mock.calls).toEqual([["x-apple.systempreferences:com.apple.BluetoothSettings"]]);
});
