import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { parseCatalogPage } from "@/shared/src/narration/index.ts";

import { createEdgeEngine } from "./service.ts";
import type { OpenSocket, SpeechSocket } from "./socket.ts";
import { createVoiceDiscovery, ProbeVerdict, voiceDiscoveryFile, voiceDiscoveryFileSchema } from "./voice-discovery.ts";
import type { ProbeVerdict as Verdict } from "./voice-discovery.ts";

const CATALOG_PAGE = `
<tr><td>English (United Kingdom)</td><td>
<code>en-GB-HollieNeural</code> (Female)<br>
<code>en-GB-SoniaNeural</code><sup>4</sup> (Female)<br>
<code>en-GB-AbbiNeural</code> (Female)<br>
<code>en-GB-MaisieNeural</code> (Female, Child)<br>
<code>en-GB-Ada:DragonHDLatestNeural</code> (Female)<br>
<code>en-GB-RyanNeural</code> (Robot)<br>
<code>zh-CN-guangxi-YunqiNeural</code><sup>1</sup> (Male)<br>
<code>en-GB-SoniaNeural</code> (Female)
</td></tr>`;

const LISTED = '[{"ShortName":"en-GB-HollieNeural","Locale":"en-GB","Gender":"Female"}]';

const AUDIO_FRAME = (() => {
  const header = new TextEncoder().encode("Path:audio\r\n");
  const bytes = new Uint8Array(2 + header.length + 2);
  new DataView(bytes.buffer).setUint16(0, header.length);
  bytes.set(header, 2);
  bytes.set([7, 7], 2 + header.length);
  return bytes;
})();

/** A gateway that speaks in Sonia and Yunqi and closes with 1007 for any other voice. */
function fakeGateway() {
  const voices: string[] = [];
  function open({ handlers }: Parameters<OpenSocket>[0]) {
    const socket = {
      send(text: string) {
        const voice = /<voice name='([^']+)'>/.exec(text)?.[1];
        if (voice === undefined) {
          return;
        }

        voices.push(voice);
        setTimeout(() => {
          if (voice === "en-GB-SoniaNeural" || voice === "zh-CN-guangxi-YunqiNeural") {
            handlers.onBinary(AUDIO_FRAME);
            handlers.onText("Path:turn.end\r\n\r\n{}");
            return;
          }

          handlers.onClose(1007);
        }, 0);
      },
      close: () => undefined
    } satisfies SpeechSocket;
    setTimeout(() => handlers.onOpen(), 0);
    return socket;
  }
  return {
    voices,
    open
  };
}

function names(voices: readonly { shortName: string }[]) {
  return voices.map(voice => voice.shortName);
}

let folder = "";

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "voices-"));
});

afterEach(async () => {
  await rm(folder, {
    recursive: true,
    force: true
  });
});

describe("parseCatalogPage", () => {
  it("reads each voice once, with its locale and gender, and skips what only looks like one", () => {
    expect(parseCatalogPage(CATALOG_PAGE)).toEqual([
      {
        shortName: "en-GB-HollieNeural",
        locale: "en-GB",
        gender: "Female"
      },
      {
        shortName: "en-GB-SoniaNeural",
        locale: "en-GB",
        gender: "Female"
      },
      {
        shortName: "en-GB-AbbiNeural",
        locale: "en-GB",
        gender: "Female"
      },
      {
        shortName: "en-GB-MaisieNeural",
        locale: "en-GB",
        gender: "Female"
      },
      {
        shortName: "zh-CN-guangxi-YunqiNeural",
        locale: "zh-CN",
        gender: "Male"
      }
    ]);
  });
});

describe("voice discovery in the engine", () => {
  function engineWith({ gateway, page }: { gateway: ReturnType<typeof fakeGateway>; page: () => Promise<string> }) {
    return createEdgeEngine({
      openSocket: gateway.open,
      discoveryFile: voiceDiscoveryFile(folder),
      async fetchVoiceText({ url }) {
        return {
          status: 200,
          body: url.includes("learn.microsoft.com") ? await page() : LISTED
        };
      }
    });
  }

  it("offers the listed voices at once and the unlisted ones that speak after the pass", async () => {
    const gateway = fakeGateway();
    const engine = engineWith({
      gateway,
      page: () => Promise.resolve(CATALOG_PAGE)
    });
    const first = await engine.voiceList();
    expect(first.kind === "voices" && names(first.voices)).toEqual(["en-GB-HollieNeural"]);

    await engine.discovered();
    const second = await engine.voiceList();
    expect(second.kind === "voices" && names(second.voices)).toEqual([
      "en-GB-HollieNeural",
      "en-GB-SoniaNeural",
      "zh-CN-guangxi-YunqiNeural"
    ]);
    expect(gateway.voices.toSorted()).toEqual([
      "en-GB-AbbiNeural",
      "en-GB-MaisieNeural",
      "en-GB-SoniaNeural",
      "zh-CN-guangxi-YunqiNeural"
    ]);

    const kept = voiceDiscoveryFileSchema.parse(JSON.parse(await readFile(voiceDiscoveryFile(folder), "utf8")));
    expect(kept.verdicts["en-GB-AbbiNeural"]?.verdict).toBe("refused");
  });

  it("reads the kept verdicts in a new session without trying the voices again", async () => {
    const warm = engineWith({
      gateway: fakeGateway(),
      page: () => Promise.resolve(CATALOG_PAGE)
    });
    await warm.voiceList();
    await warm.discovered();

    const gateway = fakeGateway();
    const engine = engineWith({
      gateway,
      page: () => Promise.reject(new Error("offline"))
    });
    const result = await engine.voiceList();
    expect(result.kind === "voices" && names(result.voices)).toContain("en-GB-SoniaNeural");
    await engine.discovered();
    expect(gateway.voices).toEqual([]);
  });
});

describe("createVoiceDiscovery", () => {
  it("keeps no verdict for a voice it could not reach, and tries a week-old verdict again", async () => {
    const tried: string[] = [];
    const verdicts: Record<string, Verdict> = {
      "en-GB-SoniaNeural": ProbeVerdict.UNKNOWN,
      "en-GB-AbbiNeural": ProbeVerdict.REFUSED
    };
    let clock = 0;
    const discovery = createVoiceDiscovery({
      file: voiceDiscoveryFile(folder),
      fetchPage: () =>
        Promise.resolve({
          status: 200,
          body: CATALOG_PAGE
        }),
      probe(voice: VoiceName) {
        tried.push(voice);
        return Promise.resolve(verdicts[voice] ?? ProbeVerdict.SPEAKS);
      },
      now: () => clock
    });
    const listed = [
      {
        shortName: brand<VoiceName>("en-GB-HollieNeural"),
        locale: "en-GB",
        gender: "Female"
      }
    ];
    await discovery.refresh(listed);
    expect(tried.toSorted()).toEqual([
      "en-GB-AbbiNeural",
      "en-GB-MaisieNeural",
      "en-GB-SoniaNeural",
      "zh-CN-guangxi-YunqiNeural"
    ]);

    tried.length = 0;
    await discovery.refresh(listed);
    expect(tried).toEqual(["en-GB-SoniaNeural"]);

    tried.length = 0;
    clock = 8 * 86_400_000;
    await discovery.refresh(listed);
    expect(tried.toSorted()).toEqual([
      "en-GB-AbbiNeural",
      "en-GB-MaisieNeural",
      "en-GB-SoniaNeural",
      "zh-CN-guangxi-YunqiNeural"
    ]);
  });
});
