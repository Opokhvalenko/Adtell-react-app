import { z } from "zod";

/**
 * Zod 4 probes `new Function` when an object schema is BUILT (not parsed), to decide whether
 * it can compile a fast parser. The site CSP has no 'unsafe-eval', so the probe is blocked and
 * reported as a `securitypolicyviolation`, although Zod falls back quietly. `jitless` skips the
 * probe. Schemas are built at module load, so this module must be the FIRST import in
 * `main.tsx` (ESM runs imports before the importing module's body).
 */
z.config({ jitless: true });
