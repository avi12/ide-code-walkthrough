const CHUNK = 0x8000;

export const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  return btoa(binary);
};

export const base64ToBytes = (text: string) => Uint8Array.from(atob(text), character => character.charCodeAt(0));
