import { vi } from "vitest";

export function fakeTimers() {
  vi.useFakeTimers();
  return { [Symbol.dispose]: () => void vi.useRealTimers() };
}
