// The round picture beside an account's name, as SVG: its initials, or its own picture once that is here
import { getLocale } from "@/shared/src/i18n/index.ts";
import { escapeXml } from "@/shared/src/narration/text/ssml.ts";
import { download } from "@/shared/src/node/download.ts";

import type { SiteAccount } from "./site-account.ts";

const AVATAR_SIZE = 24;
const CENTER = AVATAR_SIZE / 2;
/** White letters on it read well in a light theme and in a dark one. */
const BADGE_COLOR = "#3369d6";
const LETTER_SIZE = 10;
/** From the middle of a capital letter down to the line it stands on, as a share of the letters' size. */
const HALF_CAPITAL = 0.36;
const MAX_PICTURE_BYTES = 524_288;
/** How a file of each kind both editors draw starts. */
const PICTURE_STARTS = {
  "image/png": "\u0089PNG",
  "image/jpeg": "\u00ff\u00d8\u00ff"
} as const;

/** The pictures loaded in this process; one goes with the account it is of. */
const pictures = new WeakMap<SiteAccount, Promise<string | undefined>>();

function avatarSvg(body: string) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" ` +
    `viewBox="0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}">${body}</svg>`
  );
}

function circle(attributes = "") {
  return `<circle cx="${CENTER}" cy="${CENTER}" r="${CENTER}"${attributes}/>`;
}

/** "AV" for "Ada Vale", and "A" for a name of one word or an address. */
function initialsOf({ name, email = "" }: SiteAccount) {
  const words = (name ?? email).split(/\s+/u);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : words;
  return ends
    .map(word => /[\p{L}\p{N}]/u.exec(word ?? "")?.[0] ?? "")
    .join("")
    .toLocaleUpperCase(getLocale());
}

/** The account's initials on a badge, which nothing has to be loaded for. */
export function initialsAvatar(account: SiteAccount) {
  return avatarSvg(
    circle(` fill="${BADGE_COLOR}"`) +
      `<text x="${CENTER}" y="${CENTER + LETTER_SIZE * HALF_CAPITAL}" fill="#fff" font-family="sans-serif" ` +
      `font-size="${LETTER_SIZE}" font-weight="600" text-anchor="middle">${escapeXml(initialsOf(account))}</text>`
  );
}

async function loadPicture({ picture }: SiteAccount) {
  if (picture === undefined) {
    return undefined;
  }

  try {
    const bytes = await download({
      url: picture,
      limit: MAX_PICTURE_BYTES
    });
    const start = bytes.toString("latin1");
    const kind = Object.entries(PICTURE_STARTS).find(([, first]) => start.startsWith(first))?.[0];
    return kind === undefined
      ? undefined
      : avatarSvg(
          `<defs><clipPath id="round">${circle()}</clipPath></defs>` +
            `<image clip-path="url(#round)" width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" ` +
            `preserveAspectRatio="xMidYMid slice" href="data:${kind};base64,${bytes.toString("base64")}"/>`
        );
  } catch {
    // The initials stay. The reason would name the picture's address, which is the account's own
    return undefined;
  }
}

/**
 * The account's own picture, asked of the server that keeps it, once in this process, with nothing of the sign-in;
 * undefined when there is none to draw.
 */
export function pictureAvatar(account: SiteAccount) {
  const loading = pictures.get(account) ?? loadPicture(account);
  pictures.set(account, loading);
  return loading;
}
