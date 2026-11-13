// Path spelling rules shared with PADE (`util::comparable_path`, `util::encode_project`).

/** Claude Code cuts a project folder name this long and appends a hash of the path. */
const MAXIMUM_PROJECT_NAME = 200;
const BASE_36 = 36;
const SEPARATOR = "-";
const PADE_EXECUTABLE = /^(pade(-\d+(\.\d+)*)?|pade-pty-host-[0-9a-f]+)(\.exe)?$/;
const ASCII_LETTER_OR_DIGIT = /[a-zA-Z0-9]/;

/** Forward slashes, no trailing slash, lowercased when the file system ignores case. */
export function comparablePath({ path, isCaseInsensitive }: { path: string; isCaseInsensitive: boolean }) {
  const trimmed = path.replaceAll("\\", "/").replace(/\/+$/, "");
  return isCaseInsensitive ? trimmed.toLowerCase() : trimmed;
}

export function isSamePath({
  left,
  right,
  isCaseInsensitive
}: {
  left: string;
  right: string;
  isCaseInsensitive: boolean;
}) {
  return (
    comparablePath({
      path: left,
      isCaseInsensitive
    }) ===
    comparablePath({
      path: right,
      isCaseInsensitive
    })
  );
}

const JAVA_HASH_MULTIPLIER = 31;

function javaStringHash(text: string) {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (Math.imul(hash, JAVA_HASH_MULTIPLIER) + text.charCodeAt(index)) | 0;
  }
  return hash;
}

/**
 * The folder name Claude Code stores a project's transcripts under (`~/.claude/projects/<name>`): every UTF-16 unit
 * that is not an ASCII letter or digit becomes `-`, and a name past 200 characters is cut and suffixed with the
 * base-36 Java string hash of the path.
 */
export function claudeProjectName(path: string) {
  let encoded = "";
  for (let index = 0; index < path.length; index += 1) {
    const unit = path.charAt(index);
    encoded += ASCII_LETTER_OR_DIGIT.test(unit) ? unit : SEPARATOR;
  }

  if (encoded.length <= MAXIMUM_PROJECT_NAME) {
    return encoded;
  }

  const hash = Math.abs(javaStringHash(path)).toString(BASE_36);
  return `${encoded.slice(0, MAXIMUM_PROJECT_NAME)}${SEPARATOR}${hash}`;
}

/** `pade.exe` (installed or dev), the portable `PADE-<version>.exe`, or the PTY host's `pade-pty-host-<build>` copy. */
export function isPadeExecutable(fileName: string) {
  return PADE_EXECUTABLE.test(fileName.toLowerCase());
}

export function fileNameOf(command: string) {
  return command.slice(Math.max(command.lastIndexOf("\\"), command.lastIndexOf("/")) + 1);
}
