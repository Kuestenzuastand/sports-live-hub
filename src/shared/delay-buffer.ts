export interface TimestampedSnapshot<T> {
  receivedAt: number;
  data: T;
}

/**
 * Reine Hilfsfunktion für den TV-Delay-Spoiler-Schutz (unit-testbar):
 * Gibt den jüngsten Snapshot zurück, dessen Empfangszeit mindestens `delaySec` zurückliegt.
 */
export function selectDelayedSnapshot<T>(
  buffer: TimestampedSnapshot<T>[],
  nowMs: number,
  delaySec: number,
): { data: T | null; ready: boolean; pendingCount: number } {
  if (buffer.length === 0) {
    return { data: null, ready: false, pendingCount: 0 };
  }
  if (delaySec <= 0) {
    return { data: buffer[buffer.length - 1].data, ready: true, pendingCount: 0 };
  }
  const cutoff = nowMs - delaySec * 1000;
  let chosenIdx = -1;
  for (let i = buffer.length - 1; i >= 0; i--) {
    if (buffer[i].receivedAt <= cutoff) {
      chosenIdx = i;
      break;
    }
  }
  if (chosenIdx >= 0) {
    return {
      data: buffer[chosenIdx].data,
      ready: true,
      pendingCount: buffer.length - 1 - chosenIdx,
    };
  }
  // Noch kein Snapshot alt genug → ältesten Snapshot halten, damit nichts gespoilert wird
  return {
    data: buffer[0].data,
    ready: false,
    pendingCount: Math.max(0, buffer.length - 1),
  };
}
