import { type WasmBridgeOptions, emptySff } from "./bridge.ts";

// The sprite sheet with no sprite that stands in where the engine needs one (a
// new character, an unreadable or missing sheet, a probe load): the library's
// own empty sheet, so no picture of anyone's ships with the app.
export async function defaultFetchBlankSffBytes(
  options: WasmBridgeOptions = {},
): Promise<Uint8Array> {
  const sheet = await emptySff(1, options);
  if (!sheet.ok) {
    throw new Error(`the empty sprite sheet could not be made: ${sheet.error}`);
  }
  return sheet.bytes;
}
