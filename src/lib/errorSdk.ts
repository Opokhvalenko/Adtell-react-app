// The only runtime import of the error SDK; `sentry.ts` loads this file after the page.
// Three named re-exports, not `import("@sentry/react")`: a namespace import keeps the whole
// package (replay, feedback, tracing) and makes this chunk five times bigger. The file name
// leaves out "sentry", which some ad blockers block in script URLs.
export { captureException, init, setTag } from "@sentry/react";
