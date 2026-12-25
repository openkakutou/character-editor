// A sound file with nothing in it, for a character that has none (backlog item
// 038): the `snd` library adds a sound to a file and has no call that makes a
// new one, so the header it starts from is written here, and nothing else.
const SIGNATURE = "ElecbyteSnd\0";
const HEADER_SIZE = 24;

/** The signature, version 1.0.1.0, no sound, and where the first would be: after this header. */
function emptySnd(): Uint8Array {
  const bytes = new Uint8Array(HEADER_SIZE);
  bytes.set(new TextEncoder().encode(SIGNATURE), 0);
  bytes.set([1, 0, 1, 0], 12);
  new DataView(bytes.buffer).setUint32(20, HEADER_SIZE, true);
  return bytes;
}

export const EMPTY_SND = emptySnd();
