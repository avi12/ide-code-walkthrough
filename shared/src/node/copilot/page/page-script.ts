// What runs inside the copilot.com page: the one place that knows its markup.

/** Where the page stands before the prompt is sent. */
export const PageState = {
  LOADING: "loading",
  SIGNED_OUT: "signed-out",
  SPENT: "spent",
  /** The composer is focused with its text selected, ready for the prompt to be typed over it. */
  EMPTY: "empty",
  /** The prompt is in, and Send can be pressed. */
  READY: "ready"
} as const;

const COMPOSER_ID = "m365-chat-editor-target-element";
const SEND_SELECTOR = 'button[type="submit"]';

/** Evaluates to a `PageState`. */
export const READ_PAGE_STATE = `(() => {
  const signInHosts = ["login.live.com", "login.microsoftonline.com"];
  if (signInHosts.includes(location.hostname)) {
    return "${PageState.SIGNED_OUT}";
  }

  const composer = document.getElementById("${COMPOSER_ID}");
  if (!composer) {
    const isOfferingSignIn = [...document.querySelectorAll("a, button")]
      .some(element => /^\\s*sign in\\s*$/i.test(element.textContent ?? ""));
    return isOfferingSignIn ? "${PageState.SIGNED_OUT}" : "${PageState.LOADING}";
  }

  // The page holds its composer inert behind a consent banner. Lifting that
  // leaves the question unanswered for the user to decide on their own
  for (let element = composer; element; element = element.parentElement) {
    element.inert = false;
  }

  const send = document.querySelector('${SEND_SELECTOR}');
  if (send) {
    return send.disabled ? "${PageState.LOADING}" : "${PageState.READY}";
  }

  // Send appears only once the editor holds text. Read the limit while the page
  // holds no prompt, which may itself speak of limits
  const isUntouched = !(composer.textContent ?? "").replace(/[\\s\\u200b\\u200c]/g, "");
  if (isUntouched && /daily (chat )?limit/i.test(document.body.innerText)) {
    return "${PageState.SPENT}";
  }

  composer.focus();
  getSelection().selectAllChildren(composer);
  return "${PageState.EMPTY}";
})()`;

export const PRESS_SEND = `document.querySelector('${SEND_SELECTOR}')?.click()`;
