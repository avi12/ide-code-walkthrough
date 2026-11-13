/*
 * The extension's half of the subscription engine, in a real browser with the built extension:
 *
 *   pnpm test:chain      (builds, launches Chrome for Testing, runs this)
 *
 * The plugin is played by a fake endpoint served here, and gemini.google.com is answered by
 * this script with glic.test.html, a stand-in for Gemini's client. So this covers every hop
 * that is ours and none that is Google's:
 *
 *   the pairing page -> the code traded for the token -> a Gemini window -> relay -> bridge ->
 *   the client adopts our host -> the brief typed with TRUSTED keys -> Live -> the plugin's
 *   picture and page content -> a new view shared under a new tab id -> a spoken nudge fetched
 *   -> captions reported, growing then final -> Live breaks and the page is reloaded and briefed
 *   again -> the plugin stops the session -> the user closes the window -> a refused code ->
 *   Gemini unavailable.
 *
 * Nothing here reaches Google, and no sound is played (the browser is muted, the mic is fake).
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

import { oneLine } from "@/lib/text.ts";
import { zod } from "@/lib/zod.ts";

import { type Cdp, connect, debugEndpoint, listTargets } from "./cdp.ts";

const [, , debugPort = ""] = process.argv;
if (!debugPort) {
  console.log("usage: node test/livechain.ts <debug-port>");
  process.exit(2);
}

const EXTENSION_NAME = "Code Walkthrough: Gemini Live";
const GEMINI = "https://gemini.google.com/";
const STAND_IN = readFileSync(new URL("./glic.test.html", import.meta.url), "utf8");
const UNAVAILABLE_PAGE = "<!doctype html><title>glic</title><p>Gemini isn't available right now</p>";
const TOKEN = randomBytes(24).toString("base64url");
const BRIEF =
  'You are the voice of Code Walkthrough. Say "Showing the next step" to move on. Reply to this message with only the word Ready.';
const COLOR_TOLERANCE = 70;
const MAGENTA = [255, 0, 255];
const BROKEN_WAIT_MS = 40_000;

// ---- the fake plugin ----

interface Report {
  run: string;
  kind: string;
  state?: string;
  detail?: string;
  line?: string;
  speaker?: string;
  text?: string;
  isFinal?: boolean;
}

interface PluginState {
  code: string;
  run: string;
  isWanted: boolean;
  viewId: string;
  blocks: {
    kind: string;
    text: string;
  }[];
  announcement: {
    id: number;
    event: string;
  } | null;
  frame: Buffer;
  frameSize: {
    width: number;
    height: number;
  };
  pairs: string[];
  reports: Report[];
  clips: string[];
  unauthorized: number;
  wrongHost: number;
  otherPaths: string[];
}

const plugin: PluginState = {
  code: "",
  run: "",
  isWanted: true,
  viewId: "v1",
  blocks: [
    {
      kind: "heading",
      text: "Code Walkthrough, in the user's IDE"
    },
    {
      kind: "paragraph",
      text: "Step one explains the entry point."
    }
  ],
  announcement: null,
  frame: Buffer.alloc(0),
  frameSize: {
    width: 0,
    height: 0
  },
  pairs: [],
  reports: [],
  clips: [],
  unauthorized: 0,
  wrongHost: 0,
  otherPaths: []
};

function portOf(server: Server) {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The server is not listening on a port");
  }

  return address.port;
}

const WAV_HEADER_BYTES = 44;
const RIFF_PREAMBLE_BYTES = 8;
const PCM_FORMAT_CHUNK_BYTES = 16;
const WAV_BITS_PER_SAMPLE = 16;
const WAV_OFFSET = {
  CHUNK_SIZE: 4,
  FORMAT: 8,
  FORMAT_CHUNK_SIZE: 16,
  AUDIO_FORMAT: 20,
  CHANNELS: 22,
  SAMPLE_RATE: 24,
  BYTE_RATE: 28,
  BLOCK_ALIGN: 32,
  BITS_PER_SAMPLE: 34,
  DATA_TAG: 36,
  DATA_SIZE: 40
} as const;

function silentWav() {
  const sampleRate = 16_000;
  const samples = sampleRate / 4;
  const data = samples * 2;
  const wav = Buffer.alloc(WAV_HEADER_BYTES + data);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(WAV_HEADER_BYTES - RIFF_PREAMBLE_BYTES + data, WAV_OFFSET.CHUNK_SIZE);
  wav.write("WAVEfmt ", WAV_OFFSET.FORMAT);
  wav.writeUInt32LE(PCM_FORMAT_CHUNK_BYTES, WAV_OFFSET.FORMAT_CHUNK_SIZE);
  wav.writeUInt16LE(1, WAV_OFFSET.AUDIO_FORMAT);
  wav.writeUInt16LE(1, WAV_OFFSET.CHANNELS);
  wav.writeUInt32LE(sampleRate, WAV_OFFSET.SAMPLE_RATE);
  wav.writeUInt32LE(sampleRate * 2, WAV_OFFSET.BYTE_RATE);
  wav.writeUInt16LE(2, WAV_OFFSET.BLOCK_ALIGN);
  wav.writeUInt16LE(WAV_BITS_PER_SAMPLE, WAV_OFFSET.BITS_PER_SAMPLE);
  wav.write("data", WAV_OFFSET.DATA_TAG);
  wav.writeUInt32LE(data, WAV_OFFSET.DATA_SIZE);
  return wav;
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function send({
  response,
  status,
  type = "application/json",
  body = "",
  headers = {}
}: {
  response: ServerResponse;
  status: number;
  type?: string;
  body?: string | Buffer;
  headers?: Record<string, string>;
}) {
  response.writeHead(status, {
    "content-type": type,
    ...headers
  });
  response.end(body);
}

const PAIR_PAGE = `<!doctype html><html><body><p id="extension-status">waiting</p></body></html>`;

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const expectedHost = `127.0.0.1:${portOf(server)}`;
  if (request.headers.host !== expectedHost) {
    plugin.wrongHost++;
    return send({
      response,
      status: 403
    });
  }

  if (url.pathname === "/code-walkthrough/pair") {
    return send({
      response,
      status: 200,
      type: "text/html",
      body: PAIR_PAGE
    });
  }

  if (url.pathname === "/code-walkthrough/api/pair") {
    const { code }: { code: string } = JSON.parse(await readBody(request));
    plugin.pairs.push(code);
    const isKnown = code === plugin.code;
    plugin.code = "";
    return isKnown
      ? send({
          response,
          status: 200,
          body: JSON.stringify({
            token: TOKEN,
            run: plugin.run,
            title: "Code Walkthrough: Startup",
            brief: BRIEF
          })
        })
      : send({
          response,
          status: 403
        });
  }

  const isApi = url.pathname.startsWith("/code-walkthrough/api/");
  if (!isApi) {
    plugin.otherPaths.push(url.pathname);
    return send({
      response,
      status: 404
    });
  }

  if (request.headers.authorization !== `Bearer ${TOKEN}`) {
    plugin.unauthorized++;
    return send({
      response,
      status: 401
    });
  }

  switch (url.pathname) {
    case "/code-walkthrough/api/session": {
      const isWanted = plugin.isWanted && url.searchParams.get("run") === plugin.run;
      return send({
        response,
        status: 200,
        body: JSON.stringify({
          isWanted,
          viewId: plugin.viewId,
          title: "Code Walkthrough: Startup",
          announcement: plugin.announcement
        })
      });
    }
    case "/code-walkthrough/api/view":
      return send({
        response,
        status: 200,
        body: JSON.stringify({
          viewId: plugin.viewId,
          title: "Code Walkthrough: Startup",
          blocks: plugin.blocks
        })
      });
    case "/code-walkthrough/api/frame":
      return send({
        response,
        status: 200,
        type: "image/jpeg",
        body: plugin.frame,
        headers: {
          "x-image-width": String(plugin.frameSize.width),
          "x-image-height": String(plugin.frameSize.height)
        }
      });
    case "/code-walkthrough/api/clip":
      plugin.clips.push(url.searchParams.get("event") ?? "");
      return send({
        response,
        status: 200,
        type: "audio/wav",
        body: silentWav()
      });
    case "/code-walkthrough/api/report":
      const report: Report = JSON.parse(await readBody(request));
      plugin.reports.push(report);
      return send({
        response,
        status: 204
      });
    default:
      return send({
        response,
        status: 404
      });
  }
});
await new Promise<void>(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const ORIGIN = `http://127.0.0.1:${portOf(server)}`;

// ---- checks ----

let failures = 0;
function check({ name, isOk, detail = "" }: { name: string; isOk: boolean; detail?: string }) {
  if (!isOk) {
    failures++;
  }

  console.log(`${isOk ? "ok  " : "FAIL"}  ${name.padEnd(CHECK_NAME_WIDTH)} ${detail}`.trimEnd());
}

const CHECK_NAME_WIDTH = 64;
const DEFAULT_WAIT_TIMEOUT_MS = 30_000;
const DEFAULT_POLL_INTERVAL_MS = 300;
const LONG_WAIT_TIMEOUT_MS = 60_000;
const SETTLE_DELAY_MS = 700;
const HTTP_OK = 200;
const FRAME_SIZE = {
  WIDTH: 480,
  HEIGHT: 300
} as const;
const RUN_ID_BYTES = 4;
const PAIRING_CODE_BYTES = 18;

async function until<T>({
  get,
  timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
  every = DEFAULT_POLL_INTERVAL_MS
}: {
  get: () => Promise<T> | T;
  timeoutMs?: number;
  every?: number;
}) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await get();
    const isDoneOrOverdue = value || Date.now() > end;
    if (isDoneOrOverdue) {
      return value;
    }

    await wait(every);
  }
}

function isNear({ color, expected }: { color: number[]; expected: number[] }) {
  return expected.every(
    (channel, index) => Math.abs(channel - (color[index] ?? Number.NEGATIVE_INFINITY)) < COLOR_TOLERANCE
  );
}

async function targetByUrl(prefix: string) {
  return (await listTargets(debugPort)).find(target => target.type === "page" && target.url.startsWith(prefix));
}

async function read<T>({
  cdp,
  expression,
  schema,
  fallback
}: {
  cdp: Cdp;
  expression: string;
  schema: zod.ZodType<T>;
  fallback: T;
}) {
  const raw = await cdp.evaluate(`JSON.stringify(${expression})`).catch(() => null);
  const isEvaluationFailure = typeof raw !== "string" || raw.startsWith("EXC");
  if (isEvaluationFailure) {
    return fallback;
  }

  const parsed = schema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : fallback;
}

function reportsOf(kind: string) {
  return plugin.reports.filter(report => report.kind === kind && report.run === plugin.run);
}

function hasState(state: string) {
  return reportsOf("state").some(report => report.state === state);
}

// ---- every gemini.google.com request is ours to answer ----
const version = zod
  .object({ webSocketDebuggerUrl: zod.string() })
  .parse(await (await fetch(`${debugEndpoint(debugPort)}/json/version`)).json());
const browserCdp = await connect(version.webSocketDebuggerUrl);
await browserCdp.send({
  method: "Fetch.enable",
  params: {
    patterns: [{ urlPattern: `${GEMINI}*` }]
  }
});
let geminiPage = STAND_IN;
browserCdp.on(({ method, params }) => {
  if (method !== "Fetch.requestPaused") {
    return;
  }

  void browserCdp.send({
    method: "Fetch.fulfillRequest",
    params: {
      requestId: params.requestId,
      responseCode: HTTP_OK,
      responseHeaders: [
        {
          name: "content-type",
          value: "text/html; charset=utf-8"
        }
      ],
      body: Buffer.from(geminiPage, "utf8").toString("base64")
    }
  });
});

// ---- a magenta JPEG for the editor picture, made by the browser itself ----
const blank = (await listTargets(debugPort)).find(target => target.type === "page" && target.url === "about:blank");
if (!blank) {
  console.log("no about:blank page target, start the browser as run-chain.ts does");
  process.exit(1);
}

const scratch = await connect(blank.webSocketDebuggerUrl);
await scratch.send({ method: "Runtime.enable" });
const dataUrl = String(
  await scratch.evaluate(
    `(() => {
  const canvas = document.createElement("canvas");
  canvas.width = 480; canvas.height = 300;
  const context = canvas.getContext("2d");
  context.fillStyle = "#ff00ff"; context.fillRect(0, 0, 480, 300);
  return canvas.toDataURL("image/jpeg");
})()`
  )
);
plugin.frame = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
plugin.frameSize = {
  width: FRAME_SIZE.WIDTH,
  height: FRAME_SIZE.HEIGHT
};

// ---- the extension ----
async function isOurWorker({ url, wsUrl }: { url: string; wsUrl: string }) {
  if (!url.startsWith("chrome-extension://")) {
    return false;
  }

  const worker = await connect(wsUrl);
  const name = await worker.evaluate("chrome.runtime.getManifest().name").catch(() => null);
  worker.close();
  return name === EXTENSION_NAME;
}

const workerTarget = await until({
  async get() {
    for (const target of await listTargets(debugPort)) {
      const isOurServiceWorker =
        target.type === "service_worker" &&
        (await isOurWorker({
          url: target.url,
          wsUrl: target.webSocketDebuggerUrl
        }));
      if (isOurServiceWorker) {
        return target;
      }
    }
    return null;
  }
});
check({
  name: "the extension is loaded",
  isOk: !!workerTarget,
  detail: workerTarget?.url ?? "none"
});

if (!workerTarget) {
  process.exit(1);
}

const worker = await connect(workerTarget.webSocketDebuggerUrl);
await worker.send({ method: "Runtime.enable" });
worker.on(({ method, params }) => {
  if (method === "Runtime.exceptionThrown") {
    console.log("  worker threw:", JSON.stringify(params.exceptionDetails));
  }
});

async function openPairPage(code: string) {
  plugin.run = `run-${randomBytes(RUN_ID_BYTES).toString("hex")}`;
  plugin.code = code;
  plugin.isWanted = true;
  const url = `${ORIGIN}/code-walkthrough/pair?code=${code}`;
  await browserCdp.send({
    method: "Target.createTarget",
    params: {
      url,
      newWindow: true
    }
  });
  return url;
}

async function glicPage() {
  const target = await until({ get: () => targetByUrl(`${GEMINI}glic`) });
  if (!target) {
    return null;
  }

  const page = await connect(target.webSocketDebuggerUrl);
  await page.send({ method: "Runtime.enable" });
  return {
    target,
    page
  };
}

// 1. pairing
const firstCode = randomBytes(PAIRING_CODE_BYTES).toString("base64url");
await openPairPage(firstCode);
const pairPage = await until({ get: () => targetByUrl(`${ORIGIN}/code-walkthrough/pair`) });
check({
  name: "the pairing page opens",
  isOk: !!pairPage
});

if (pairPage) {
  const pairCdp = await connect(pairPage.webSocketDebuggerUrl);
  await pairCdp.send({ method: "Runtime.enable" });
  const marker = await until({
    get: () => pairCdp.evaluate("document.documentElement.getAttribute('data-code-walkthrough-extension')")
  });
  check({
    name: "the extension marks the pairing page (install steps hide)",
    isOk: typeof marker === "string" && marker.length > 0,
    detail: String(marker)
  });
  const address = String(await pairCdp.evaluate("location.href").catch(() => ""));
  check({
    name: "the one-time code leaves the address bar",
    isOk: !address.includes(firstCode),
    detail: address
  });
  pairCdp.close();
}

check({
  name: "the extension trades the code with the plugin",
  isOk: !!(await until({ get: () => plugin.pairs.includes(firstCode) }))
});
const live = await glicPage();
check({
  name: "the Gemini window opens",
  isOk: !!live,
  detail: live?.target.url ?? "none"
});

if (!live) {
  process.exit(1);
}

check({
  name: "the pairing tab closes by itself",
  isOk: !!(await until({ get: async () => !(await targetByUrl(`${ORIGIN}/code-walkthrough/pair`)) }))
});
check({
  name: "the worker reports opening",
  isOk: !!(await until({ get: () => hasState("opening") }))
});

// 2. the brief, typed with trusted keys
const prompts = await until({
  get: () =>
    read({
      cdp: live.page,
      expression: "window.__prompts",
      schema: zod.array(zod.string()),
      fallback: []
    }).then(list => (list.length ? list : null)),
  timeoutMs: LONG_WAIT_TIMEOUT_MS
});
check({
  name: "the brief is typed with trusted keys and submitted",
  isOk: prompts?.[0] === oneLine(BRIEF),
  detail: `${prompts?.[0]?.length ?? 0} chars`
});
check({
  name: "the worker reports briefing",
  isOk: hasState("briefing")
});

// 3. Live, pictures and page content
check({
  name: "Live starts and the worker reports live",
  isOk: !!(await until({ get: () => hasState("live") }))
});
const probes = await until({
  get: () =>
    read({
      cdp: live.page,
      expression: "window.__probes",
      schema: zod.array(
        zod.object({
          topLeft: zod.array(zod.number()),
          bottomRight: zod.array(zod.number())
        })
      ),
      fallback: []
    }).then(list => (list.length ? list : null))
});
const lastProbe = probes?.at(-1);
check({
  name: "Gemini gets the plugin's picture",
  isOk:
    !!lastProbe &&
    isNear({
      color: lastProbe.topLeft,
      expected: MAGENTA
    }) &&
    isNear({
      color: lastProbe.bottomRight,
      expected: MAGENTA
    }),
  detail: JSON.stringify(lastProbe)
});
const content = await until({
  get: () =>
    live.page.evaluate("window.__content").then(text => (String(text).includes("Step one") ? String(text) : null))
});
check({
  name: "Gemini gets the plugin's view as page content",
  isOk: !!content
});
const tab = zod.object({
  tabId: zod.string(),
  title: zod.string()
});
const firstTab = await read({
  cdp: live.page,
  expression: "window.__tab",
  schema: tab,
  fallback: {
    tabId: "",
    title: ""
  }
});
check({
  name: "the shared tab carries the plugin's title",
  isOk: firstTab.title === "Code Walkthrough: Startup",
  detail: firstTab.title
});
check({
  name: "the microphone opens",
  isOk: !!(await until({ get: () => live.page.evaluate("window.__micOpened") }))
});

// 4. a new view is shared under a new tab id, and its nudge is fetched
plugin.viewId = "v2";
plugin.blocks = [
  {
    kind: "paragraph",
    text: "Step two explains the router."
  }
];
plugin.announcement = {
  id: 1,
  event: "walkthrough"
};
const secondTab = await until({
  get: () =>
    read({
      cdp: live.page,
      expression: "window.__tab",
      schema: tab,
      fallback: firstTab
    }).then(next => (next.tabId !== firstTab.tabId ? next : null))
});
check({
  name: "a changed view is shared under a new tab id",
  isOk: !!secondTab,
  detail: `${firstTab.tabId} -> ${secondTab?.tabId}`
});
check({
  name: "the new view reaches Gemini",
  isOk: !!(await until({
    get: () => live.page.evaluate("window.__content").then(text => String(text).includes("Step two"))
  }))
});
check({
  name: "the spoken nudge for the walkthrough is fetched",
  isOk: !!(await until({ get: () => plugin.clips.includes("walkthrough") })),
  detail: plugin.clips.join(",")
});

// 5. captions
await live.page.evaluate(`window.__caption("You", "how does login work", "u1")`);
await live.page.evaluate(`window.__caption("Gemini", "Starting a", "g1")`);
await wait(SETTLE_DELAY_MS);
await live.page.evaluate(`window.__caption("Gemini", "Starting a walkthrough: How does login work?", "g1")`);
const userFinal = await until({
  get: () => reportsOf("caption").find(report => report.speaker === "user" && report.isFinal)
});
check({
  name: "the user's caption is reported, final once Gemini answers",
  isOk: userFinal?.text === "how does login work",
  detail: userFinal?.text ?? "none"
});
const geminiGrowing = reportsOf("caption").filter(report => report.speaker === "gemini" && !report.isFinal);
check({
  name: "Gemini's growing caption is reported as it grows",
  isOk: geminiGrowing.some(report => report.text === "Starting a"),
  detail: geminiGrowing.map(report => report.text).join(" | ")
});
const geminiFinal = await until({
  get: () => reportsOf("caption").find(report => report.speaker === "gemini" && report.isFinal)
});
check({
  name: "Gemini's caption turns final once quiet, whole",
  isOk: geminiFinal?.text === "Starting a walkthrough: How does login work?",
  detail: geminiFinal?.text ?? "none"
});
check({
  name: "caption lines are numbered per page",
  isOk: !!geminiFinal?.line && geminiFinal.line !== userFinal?.line,
  detail: `${userFinal?.line} ${geminiFinal?.line}`
});

// 6. Live breaks: the page is reloaded and briefed again
await live.page.evaluate("window.__break()");
check({
  name: "Live breaking is retried, then the page reloads",
  isOk: !!(await until({
    get: () => hasState("reconnecting"),
    timeoutMs: BROKEN_WAIT_MS
  }))
});
const reloaded = await until({
  async get() {
    const target = await targetByUrl(`${GEMINI}glic`);
    if (!target) {
      return null;
    }

    const page = await connect(target.webSocketDebuggerUrl).catch(() => null);
    const typed = page
      ? await read({
          cdp: page,
          expression: "window.__prompts",
          schema: zod.array(zod.string()),
          fallback: []
        })
      : [];
    page?.close();
    return typed.length ? typed : null;
  },
  timeoutMs: 60_000
});
check({
  name: "the reloaded page is briefed again",
  isOk: reloaded?.[0] === oneLine(BRIEF)
});
check({
  name: "and goes live again",
  isOk: !!(await until({ get: () => reportsOf("state").filter(report => report.state === "live").length >= 2 }))
});

// 7. the plugin stops the session
plugin.isWanted = false;
check({
  name: "the plugin's stop closes the Gemini window",
  isOk: !!(await until({ get: async () => !(await targetByUrl(`${GEMINI}glic`)) }))
});

// 8. the user closes the window
await openPairPage(randomBytes(PAIRING_CODE_BYTES).toString("base64url"));
const second = await glicPage();
check({
  name: "a second start opens a new Gemini window",
  isOk: !!second
});

if (second) {
  await until({
    get: () => hasState("live"),
    timeoutMs: LONG_WAIT_TIMEOUT_MS
  });
  await browserCdp.send({
    method: "Target.closeTarget",
    params: {
      targetId: second.target.id
    }
  });
  check({
    name: "closing the Gemini window tells the plugin",
    isOk: !!(await until({ get: () => reportsOf("closed").length > 0 }))
  });
}

// 9. a refused code opens nothing
plugin.run = "run-refused";
plugin.code = "a-different-code-than-the-page-has";
await browserCdp.send({
  method: "Target.createTarget",
  params: {
    url: `${ORIGIN}/code-walkthrough/pair?code=${randomBytes(PAIRING_CODE_BYTES).toString("base64url")}`,
    newWindow: true
  }
});
const refusedPage = await until({ get: () => targetByUrl(`${ORIGIN}/code-walkthrough/pair`) });
if (refusedPage) {
  const refusedCdp = await connect(refusedPage.webSocketDebuggerUrl);
  await refusedCdp.send({ method: "Runtime.enable" });
  const result = await until({
    get: () => refusedCdp.evaluate("document.documentElement.getAttribute('data-pair-result')")
  });
  check({
    name: "a code the plugin refuses says so and opens no window",
    isOk: result === "refused" && !(await targetByUrl(`${GEMINI}glic`)),
    detail: String(result)
  });
  await browserCdp.send({
    method: "Target.closeTarget",
    params: {
      targetId: refusedPage.id
    }
  });
}

// 10. Gemini unavailable (signed out, region)
geminiPage = UNAVAILABLE_PAGE;
await openPairPage(randomBytes(PAIRING_CODE_BYTES).toString("base64url"));
const failed = await until({
  get: () => reportsOf("state").find(report => report.state === "failed"),
  timeoutMs: 30_000
});
check({
  name: "an unavailable Gemini is reported as failed, with the reason",
  isOk: !!failed?.detail?.includes("Sign in"),
  detail: failed?.detail ?? "none"
});

check({
  name: "every API call carried the token",
  isOk: plugin.unauthorized === 0,
  detail: String(plugin.unauthorized)
});
const strayPaths = plugin.otherPaths.filter(path => path !== "/favicon.ico");
check({
  name: "nothing else was asked for but the browser's favicon",
  isOk: strayPaths.length === 0,
  detail: strayPaths.join(", ")
});
check({
  name: "every call went to 127.0.0.1 on the plugin's port",
  isOk: plugin.wrongHost === 0,
  detail: String(plugin.wrongHost)
});

server.close();
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
