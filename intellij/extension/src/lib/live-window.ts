import { browser } from "wxt/browser";

const LIVE_WINDOW_SIZE = {
  width: 420,
  height: 720
};
const WINDOW_MARGIN = 16;
const WINDOW_TOP_OFFSET = 80;

export function closeWindow(windowId: number) {
  return browser.windows.remove(windowId).catch(() => {});
}

export function focusWindow(windowId: number) {
  return browser.windows.update(windowId, { focused: true }).catch(() => {});
}

async function besideWindow(windowId: number | undefined) {
  const anchor = windowId === undefined ? null : await browser.windows.get(windowId).catch(() => null);
  const { left, top, width } = anchor ?? {};
  if (left === undefined || top === undefined || width === undefined) {
    return {};
  }

  return {
    left: Math.max(left, left + width - LIVE_WINDOW_SIZE.width - WINDOW_MARGIN),
    top: top + WINDOW_TOP_OFFSET
  };
}

/** A small popup window on `url`, at the top right of `anchorWindowId` when Chrome allows it there. */
export async function openLiveWindow({ url, anchorWindowId }: { url: string; anchorWindowId: number | undefined }) {
  const options = {
    url,
    type: "popup",
    ...LIVE_WINDOW_SIZE,
    focused: true
  } as const;
  const positioned = await browser.windows
    .create({
      ...options,
      ...(await besideWindow(anchorWindowId))
    })
    .catch(() => null);
  const window = positioned ?? (await browser.windows.create(options).catch(() => null));
  const tabId = window?.tabs?.[0]?.id;
  if (window?.id === undefined || tabId === undefined) {
    return null;
  }

  return {
    windowId: window.id,
    tabId
  };
}
