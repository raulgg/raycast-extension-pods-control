import { writeFileSync } from "fs";
import { join } from "path";
import { expect, test } from "vitest";
import { createSupportDirectory } from "../fixtures/support-directory";
import { readStatusRecord } from "@/confirmed-state/read";

const STATUS_RECORD = {
  deviceName: "AirPods Pro",
  connectionOutcome: null,
  latestReadFinishedAtEpochMilliseconds: 1_765_463_520_000,
  listeningMode: {
    lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: 1_765_463_520_000 },
    latestReadOutcome: "confirmed",
  },
  conversationAwareness: { lastConfirmed: null, latestReadOutcome: "not-supported" },
};

test("reads a saved status record", () => {
  using support = createSupportDirectory();
  writeFileSync(join(support.path, "confirmed-state.json"), JSON.stringify({ formatVersion: 2, ...STATUS_RECORD }));

  const statusRecord = readStatusRecord();

  expect(statusRecord).toEqual(STATUS_RECORD);
});

test("reads a missing file as not read yet", () => {
  using support = createSupportDirectory();

  const statusRecord = readStatusRecord();

  expect(statusRecord).toBeNull();
});

test.each([
  { name: "malformed JSON", contents: '{"formatVersion":2,' },
  { name: "JSON that is not an object", contents: "null" },
  {
    name: "format version 1",
    contents: JSON.stringify({
      formatVersion: 1,
      listeningMode: {
        lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: 1_765_463_520_000 },
        latestReadOutcome: null,
        deviceName: "AirPods Pro",
        latestReadFinishedAtEpochMilliseconds: 1_765_463_520_000,
      },
      conversationAwareness: null,
    }),
  },
  { name: "an unknown format version", contents: JSON.stringify({ formatVersion: 3, ...STATUS_RECORD }) },
  {
    name: "a device name that is not text",
    contents: JSON.stringify({ formatVersion: 2, ...STATUS_RECORD, deviceName: 1 }),
  },
  {
    name: "an unknown connection outcome",
    contents: JSON.stringify({ formatVersion: 2, ...STATUS_RECORD, connectionOutcome: "future-outcome" }),
  },
  {
    name: "no read time",
    contents: JSON.stringify({
      formatVersion: 2,
      ...STATUS_RECORD,
      latestReadFinishedAtEpochMilliseconds: undefined,
    }),
  },
  {
    name: "a missing feature",
    contents: JSON.stringify({ formatVersion: 2, ...STATUS_RECORD, conversationAwareness: undefined }),
  },
  {
    name: "an unknown listening mode",
    contents: JSON.stringify({
      formatVersion: 2,
      ...STATUS_RECORD,
      listeningMode: {
        lastConfirmed: { state: "future-mode", confirmedAtEpochMilliseconds: 1 },
        latestReadOutcome: "confirmed",
      },
    }),
  },
  {
    name: "an unknown feature read outcome",
    contents: JSON.stringify({
      formatVersion: 2,
      ...STATUS_RECORD,
      listeningMode: { ...STATUS_RECORD.listeningMode, latestReadOutcome: "future-outcome" },
    }),
  },
])("reads a file with $name as not read yet", ({ contents }) => {
  using support = createSupportDirectory();
  writeFileSync(join(support.path, "confirmed-state.json"), contents);

  const statusRecord = readStatusRecord();

  expect(statusRecord).toBeNull();
});
