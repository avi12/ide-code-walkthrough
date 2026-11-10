import * as z from "zod";

// No generated code: the bridge runs under Gemini's CSP, which forbids eval
z.config({ jitless: true });

export { z };
