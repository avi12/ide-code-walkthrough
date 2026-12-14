const FENCED_CODE = /```.*?```/gsu;
const TABLE_RULE = /^\s*\|?[\s:|-]+\|[\s:|-]*$/gmu;
const LINK_OR_IMAGE = /!?\[(?<label>[^\]]*)\]\([^)]*\)/gu;
const LINE_MARKER = /^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gmu;
const EMPHASIS = /[*_`~]+/gu;
const BLANKS = /\s+/gu;

/** What a voice should say for the markdown `markdown`: the prose, without code blocks, markers or link targets. */
export function spokenText(markdown: string) {
  return markdown
    .replace(FENCED_CODE, " ")
    .replace(TABLE_RULE, " ")
    .replace(LINK_OR_IMAGE, "$<label>")
    .replace(LINE_MARKER, "")
    .replaceAll("|", " ")
    .replace(EMPHASIS, "")
    .replace(BLANKS, " ")
    .trim();
}
