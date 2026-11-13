import { isPluginOrigin, LiveState } from "./plugin-api.ts";
import { z } from "./zod.ts";

const sessionSchema = z.object({
  origin: z.string().refine(isPluginOrigin),
  token: z.string().min(1),
  run: z.string().min(1),
  title: z.string(),
  brief: z.string(),
  briefing: z.string(),
  restarts: z.array(z.number()),
  isBooted: z.boolean(),
  state: z.enum(LiveState),
  detail: z.string(),
  liveTab: z.number(),
  liveWindow: z.number()
});

/**
 * The one voice session, as the worker keeps it. `brief` is what is still to be typed into Gemini (emptied once
 * typed); `briefing` is the whole brief, typed again when the Gemini page reloads.
 */
export type Session = z.infer<typeof sessionSchema>;

export function parseSession(raw: unknown) {
  const parsed = sessionSchema.safeParse(raw);
  return (parsed.success ? parsed.data : null) satisfies Session | null;
}

export function freshSession({
  origin,
  token,
  run,
  title,
  brief,
  liveTab,
  liveWindow
}: {
  origin: string;
  token: string;
  run: string;
  title: string;
  brief: string;
  liveTab: number;
  liveWindow: number;
}) {
  return {
    origin,
    token,
    run,
    title,
    brief,
    briefing: brief,
    restarts: [],
    isBooted: false,
    state: LiveState.OPENING,
    detail: "",
    liveTab,
    liveWindow
  } satisfies Session;
}

export function isLiveTab({ session, tabId }: { session: Session | null; tabId: number | undefined }) {
  return !!session && tabId !== undefined && session.liveTab === tabId;
}
