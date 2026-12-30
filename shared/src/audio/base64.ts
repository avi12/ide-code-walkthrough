export function base64ToBytes(text: string) {
  return Uint8Array.from(atob(text), character => character.charCodeAt(0));
}
