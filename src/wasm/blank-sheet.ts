// The sprite sheet with no sprite that stands in where the engine needs one (an unreadable sheet, a probe load).
export async function defaultFetchBlankSffBytes(): Promise<Uint8Array> {
  const response = await fetch("./wizard/blank-character.sff");
  if (!response.ok) {
    throw new Error(
      `failed to fetch the blank sprite sheet: ${response.status}`,
    );
  }
  return new Uint8Array(await response.arrayBuffer());
}
