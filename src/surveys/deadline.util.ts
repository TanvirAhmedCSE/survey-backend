export type DeadlineState = {
  state: 'open' | 'late' | 'closed';
  lateMinutes: number; // minutes after the deadline (rounded up), 0 when on time
  lateSeconds: number; // exact seconds after the deadline (rounded up), 0 when on time
};

/**
 * open   : no deadline, or now <= deadline
 * late   : deadline passed but still inside the extra (grace) minutes
 * closed : deadline + graceMinutes has passed
 */
export function deadlineState(
  deadline: Date | null | undefined,
  graceMinutes = 0,
  now = Date.now(),
): DeadlineState {
  if (!deadline) return { state: 'open', lateMinutes: 0, lateSeconds: 0 };
  const d = deadline.getTime();
  if (now <= d) return { state: 'open', lateMinutes: 0, lateSeconds: 0 };
  if (now <= d + graceMinutes * 60000) {
    return {
      state: 'late',
      lateMinutes: Math.ceil((now - d) / 60000),
      lateSeconds: Math.ceil((now - d) / 1000),
    };
  }
  return { state: 'closed', lateMinutes: 0, lateSeconds: 0 };
}