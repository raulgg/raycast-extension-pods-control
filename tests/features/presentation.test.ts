import { expect, test } from "vitest";
import {
  conversationAwarenessHud,
  conversationAwarenessSubtitle,
  formatStatusSubtitle,
  listeningModeHud,
  listeningModeSubtitle,
} from "@/features/presentation";

test.each([
  ["off", "Off ○̸", "Set to Off ○̸"],
  ["transparency", "Transparency ○", "Set to Transparency ○"],
  ["adaptive", "Adaptive ◑", "Set to Adaptive ◑"],
  ["noise-cancellation", "Noise Cancellation ●", "Set to Noise Cancellation ●"],
] as const)("formats %s listening mode", (mode, subtitle, hud) => {
  const result = listeningModeSubtitle(mode);

  expect(result).toBe(subtitle);

  const result2 = listeningModeHud(mode);

  expect(result2).toBe(hud);
});

test.each([
  ["on", "On ●", "Conversation Awareness On ●"],
  ["off", "Off ○̸", "Conversation Awareness Off ○̸"],
] as const)("formats Conversation Awareness %s", (state, subtitle, hud) => {
  const result = conversationAwarenessSubtitle(state);

  expect(result).toBe(subtitle);

  const result2 = conversationAwarenessHud(state);

  expect(result2).toBe(hud);
});

test.each([
  [{ listeningMode: "noise-cancellation", conversationAwareness: "on" }, "Noise Cancellation ● · CA On ●"],
  [{ listeningMode: "transparency", conversationAwareness: "off" }, "Transparency ○ · CA Off ○̸"],
  [{ listeningMode: "adaptive", conversationAwareness: null }, "Adaptive ◑"],
  [{ listeningMode: null, conversationAwareness: "on" }, "CA On ●"],
  [{ listeningMode: null, conversationAwareness: "off" }, "CA Off ○̸"],
  [{ listeningMode: "off", conversationAwareness: null }, "Off ○̸"],
  [{ listeningMode: null, conversationAwareness: null }, null],
] as const)("formats a combined status subtitle %j", (status, expected) => {
  const result = formatStatusSubtitle(status);

  expect(result).toBe(expected);
});
