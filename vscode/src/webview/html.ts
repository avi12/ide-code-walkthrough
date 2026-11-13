export interface WebviewHtmlParts {
  readonly nonce: string;
  readonly cspSource: string;
  readonly scriptUri: string;
  readonly styleUri: string;
  readonly title: string;
}

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, character => ESCAPES[character] ?? character);
}

const NONCE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const NONCE_LENGTH = 32;

export function newNonce(randomByte: () => number) {
  return Array.from({ length: NONCE_LENGTH }, () => NONCE_ALPHABET.charAt(randomByte() % NONCE_ALPHABET.length)).join(
    ""
  );
}

/** The page shell: script and style only from the extension's own folder, inline script only with the nonce. */
export function contentSecurityPolicy({ cspSource, nonce }: { cspSource: string; nonce: string }) {
  return [
    "default-src 'none'",
    `style-src ${cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}' ${cspSource}`,
    `img-src ${cspSource} data:`,
    `font-src ${cspSource}`,
    `media-src ${cspSource} data: blob:`,
    "connect-src 'none'"
  ].join("; ");
}

export function webviewHtml(parts: WebviewHtmlParts) {
  const style = `<link rel="stylesheet" href="${parts.styleUri}">`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy({
    cspSource: parts.cspSource,
    nonce: parts.nonce
  })}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(parts.title)}</title>
${style}
</head>
<body>
<div id="app"></div>
<script nonce="${parts.nonce}" src="${parts.scriptUri}"></script>
</body>
</html>
`;
}
