/**
 * After this long a pending request is treated as a cold start: the free backend is probably
 * waking up (it takes 25-60 s), so the UI explains the wait instead of a bare skeleton.
 * A slow answer of a server that is awake (a few seconds) must not be called a wake-up.
 */
export const COLD_START_HINT_MS = 8000;
