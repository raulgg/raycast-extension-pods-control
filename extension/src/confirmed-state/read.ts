import { readFileSync } from "fs";
import { confirmedStateFilePath, parseStatusRecord, type StatusRecord } from "./format";

/** Null means nothing has been read yet. */
export function readStatusRecord(): StatusRecord | null {
  try {
    return parseStatusRecord(readFileSync(confirmedStateFilePath(), "utf8"));
  } catch {
    return null;
  }
}
