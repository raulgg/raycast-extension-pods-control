export const NOW_EPOCH_MILLISECONDS = Date.parse("2025-12-11T14:32:00Z");

export function calculateEpochMillisecondsSecondsAgo(secondsAgo: number): number {
  return NOW_EPOCH_MILLISECONDS - secondsAgo * 1000;
}
