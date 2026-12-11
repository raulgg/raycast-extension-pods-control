import { writeFileSync } from "fs";
import { join } from "path";
import { expect, test } from "vitest";
import { createSupportDirectory } from "../fixtures/support-directory";
import { readConfirmedStateStore } from "@/confirmed-state/read";

const NOTHING_READ = { listeningMode: null, conversationAwareness: null };

const READ_LISTENING_MODE = {
  lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: 1_765_463_520_000 },
  latestReadOutcome: null,
  deviceName: "AirPods Pro",
  latestReadFinishedAtEpochMilliseconds: 1_765_463_520_000,
};

test("reads a store that holds a feature's last confirmed state", () => {
  // Given
  using support = createSupportDirectory();
  writeFileSync(
    join(support.path, "confirmed-state.json"),
    JSON.stringify({ formatVersion: 1, listeningMode: READ_LISTENING_MODE, conversationAwareness: null }),
  );
  // When
  const store = readConfirmedStateStore();
  // Then
  expect(store).toEqual({ listeningMode: READ_LISTENING_MODE, conversationAwareness: null });
});

test("reads a missing store as not read yet", () => {
  // Given
  using support = createSupportDirectory();
  // When
  const store = readConfirmedStateStore();
  // Then
  expect(store).toEqual(NOTHING_READ);
});

test.each([
  { name: "malformed JSON", contents: '{"formatVersion":1,' },
  { name: "JSON that is not an object", contents: "null" },
  {
    name: "an unknown format version",
    contents: JSON.stringify({ formatVersion: 2, listeningMode: READ_LISTENING_MODE, conversationAwareness: null }),
  },
  {
    name: "an unknown listening mode",
    contents: JSON.stringify({
      formatVersion: 1,
      listeningMode: {
        ...READ_LISTENING_MODE,
        lastConfirmed: { state: "future-mode", confirmedAtEpochMilliseconds: 1 },
      },
      conversationAwareness: null,
    }),
  },
  {
    name: "an unknown read outcome",
    contents: JSON.stringify({
      formatVersion: 1,
      listeningMode: { ...READ_LISTENING_MODE, latestReadOutcome: "future-outcome" },
      conversationAwareness: null,
    }),
  },
])("reads a store with $name as not read yet", ({ contents }) => {
  // Given
  using support = createSupportDirectory();
  writeFileSync(join(support.path, "confirmed-state.json"), contents);
  // When
  const store = readConfirmedStateStore();
  // Then
  expect(store).toEqual(NOTHING_READ);
});
