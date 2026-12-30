import type { SiteRequest, SiteSession } from "@/shared/src/node/narration/site/site-session.ts";

/** A signed-in session for tests: `answer` stands in for the site, and what it was asked is kept. */
export function fakeSession({
  answer,
  cookies = { token: "abc" }
}: {
  answer: (request: SiteRequest) => Response;
  cookies?: Readonly<Record<string, string>>;
}) {
  const asked: SiteRequest[] = [];
  let isSignedIn = true;
  const session: SiteSession = {
    origin: "https://site.example",
    isSignedIn: () => Promise.resolve(isSignedIn),
    adopt: ({ read }) => read(session),
    account: () => Promise.resolve(undefined),
    forget() {
      isSignedIn = false;
      return Promise.resolve();
    },
    cookie: name => Promise.resolve(cookies[name]),
    headers: () => Promise.resolve(isSignedIn ? { Cookie: "token=abc" } : undefined),
    request(request) {
      asked.push(request);
      return Promise.resolve(isSignedIn ? answer(request) : undefined);
    }
  };
  return {
    session,
    asked
  };
}
