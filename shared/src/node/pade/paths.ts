// Path spelling rules shared with PADE (`util::comparable_path`, `util::encode_project`).

/** Claude Code cuts a project folder name this long and appends a hash of the path. */
const MAXIMUM_PROJECT_NAME = 200;
const BASE_36 = 36;
const SEPARATOR = "-";
const PADE_EXECUTABLE = /^(pade(-\d+(\.\d+)*)?|pade-pty-host-[0-9a-f]+)(\.exe)?$/;
const ASCII_LETTER_OR_DIGIT = /[a-zA-Z0-9]/;

/** Forward slashes, no trailing slash, lowercased when the file system ignores case. */
export const comparablePath = (path: string, isCaseInsensitive: boolean): string => {
  const trimmed = path.replaceAll("\\", "/").replace(/\/+$/, "");
  return isCaseInsensitive ? trimmed.toLowerCase() : trimmed;
};

export const isSamePath = (left: string, right: string, isCaseInsensitive: boolean): boolean =>
  comparablePath(left, isCaseInsensitive) === comparablePath(right, isCaseInsensitive);

const javaStringHash = (text: string): number => {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (Math.imul(hash, 31) + text.charCodeAt(index)) | 0;
  }
  return hash;
};

/**
 * The folder name Claude Code stores a project's transcripts under (`~/.claude/projects/<name>`): every UTF-16 unit
 * that is not an ASCII letter or digit becomes `-`, and a name past 200 characters is cut and suffixed with the
 * base-36 Java string hash of the path.
 */
export const claudeProjectName = (path: string): string => {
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
};

/** `pade.exe` (installed or dev), the portable `PADE-<version>.exe`, or the PTY host's `pade-pty-host-<build>` copy. */
export const isPadeExecutable = (fileName: string): boolean => PADE_EXECUTABLE.test(fileName.toLowerCase());

export const fileNameOf = (command: string): string =>
  command.slice(Math.max(command.lastIndexOf("\\"), command.lastIndexOf("/")) + 1);
