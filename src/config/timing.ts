/**
 * After this long a pending request is treated as "slow": the free backend is probably waking
 * up (a cold start takes 25-60 s), so the UI explains the wait instead of a bare spinner.
 */
export const SLOW_REQUEST_MS = 4000;
