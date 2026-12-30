import { homedir } from "node:os";
import path from "node:path";

/** Where every IDE of this user keeps what they share: sign-ins, voice lists and the browser profiles signed in with. */
export function appFolder(home = homedir()) {
  return path.join(home, ".ide-code-walkthrough");
}
