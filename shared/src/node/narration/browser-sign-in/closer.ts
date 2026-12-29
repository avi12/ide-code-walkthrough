// An extension of our own, loaded into the sign-in window alone: the browser tells it of an address the moment it is
// reached, where the history is written only every ten seconds. It sees the one site signed in to, and does nothing but
// close the window. Google Chrome no longer loads an extension this way; there the history says it, a little later.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { translate } from "@/shared/src/i18n/index.ts";

const SCRIPT_FILE = "background.js";

function closerScript({ signedInUrl, site }: { signedInUrl: string; site: string }) {
  return `
async function closeOnceSignedIn(url) {
  if (!url?.startsWith(${JSON.stringify(signedInUrl)})) {
    return;
  }

  for (const { id } of await chrome.windows.getAll()) {
    await chrome.windows.remove(id);
  }
}

// A finished sign-in may only pass through the address, on its way to another page
chrome.webRequest.onBeforeRedirect.addListener(({ url }) => { closeOnceSignedIn(url); }, {
  urls: [${JSON.stringify(site)}],
  types: ["main_frame"]
});
chrome.tabs.onUpdated.addListener((id, { url }) => { closeOnceSignedIn(url); });
// The page may be there before this script is
chrome.tabs.query({}).then(tabs => tabs.forEach(({ url }) => closeOnceSignedIn(url)));
`;
}

/**
 * Writes the extension that closes the window on an address that starts with `signedInUrl`, and answers how a browser is
 * told to load it. Its folder is named by its content: a browser knows an extension by its folder, and would run the
 * script it remembers from another address or an older version.
 */
export async function closerArgs({ folder, signedInUrl }: { folder: string; signedInUrl: string }) {
  const { protocol, hostname } = new URL(signedInUrl);
  const site = `${protocol}//${hostname}/*`;
  const script = closerScript({
    signedInUrl,
    site
  });
  const manifest = JSON.stringify({
    manifest_version: 3,
    name: translate("manifest_display_name"),
    version: "1",
    permissions: ["webRequest"],
    host_permissions: [site],
    background: {
      service_worker: SCRIPT_FILE
    }
  });
  const digest = createHash("sha256").update(manifest).update(script).digest("hex");
  const extension = path.join(folder, digest);
  await mkdir(extension, { recursive: true });
  await Promise.all([
    writeFile(path.join(extension, "manifest.json"), manifest),
    writeFile(path.join(extension, SCRIPT_FILE), script)
  ]);
  return [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`];
}
