import { mkdirSync, readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { expect, test } from "vitest";
import { createSupportDirectory } from "../fixtures/support-directory";
import { writeFileAtomically } from "@/files/write-file-atomically";

test("replaces a file's contents, readable only by the user, and leaves no temporary file", () => {
  // Given
  using support = createSupportDirectory();
  const path = join(support.path, "state.json");
  writeFileAtomically(path, "first");

  // When
  writeFileAtomically(path, "second");

  // Then
  expect(readFileSync(path, "utf8")).toBe("second");
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(readdirSync(support.path)).toEqual(["state.json"]);
});

test("removes the temporary file and throws when the rename fails", () => {
  // Given
  using support = createSupportDirectory();
  const path = join(support.path, "state.json");
  mkdirSync(path);

  // When
  const write = () => writeFileAtomically(path, "contents");

  // Then
  expect(write).toThrow(expect.objectContaining({ code: "EISDIR", syscall: "rename" }));
  expect(readdirSync(support.path)).toEqual(["state.json"]);
});
