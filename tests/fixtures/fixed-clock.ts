// 2025-12-11 14:32:00 UTC
export const NOW_EPOCH_MILLISECONDS = 1_765_463_520_000;

export function calculateEpochMillisecondsSecondsAgo(secondsAgo: number): number {
  return NOW_EPOCH_MILLISECONDS - secondsAgo * 1000;
}
