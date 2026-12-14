import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

/** The part of the web's `MediaQueryList` the host's `matchMedia` answers with that a watch uses. */
interface SchemeQuery {
  addEventListener(type: "change", listener: () => void): void;
  removeEventListener(type: "change", listener: () => void): void;
}

/** The host's `matchMedia`, absent where the IDE gives none. */
declare const matchMedia: unknown;

const isSchemeQueryFactory = createGuard(
  z.custom<(query: string) => SchemeQuery>(value => typeof value === "function")
);

/** Calls the listener when the IDE's theme turns dark or light (the host's `matchMedia`); returns the stop. */
export function watchTheme(listener: () => void) {
  const factory = typeof matchMedia === "undefined" ? undefined : matchMedia;
  if (!isSchemeQueryFactory(factory)) {
    return () => undefined;
  }

  const query = factory(DARK_SCHEME_QUERY);
  query.addEventListener("change", listener);
  return () => {
    query.removeEventListener("change", listener);
  };
}
