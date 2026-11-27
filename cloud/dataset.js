export const maxUploadBytes = 4_000_000;
export const maxSamples = 750;
const base64Length = 5120;
const base64Characters = /^[A-Za-z0-9+/]+$/;

export function validateSamples(input) {
  if (input?.version !== 1 || input.width !== 80 || input.height !== 48 || !Array.isArray(input.samples)) {
    throw new Error("このアプリから書き出した手書きデータのJSONを選んでください。");
  }
  if (!input.samples.length || input.samples.length > maxSamples) {
    throw new Error(`学習データは1〜${maxSamples}件のファイルを選んでください。`);
  }
  const samples = input.samples.map((sample, index) => {
    const { label, pixels } = sample || {};
    if (!Number.isInteger(label) || label < 0 || label > 99
      || typeof pixels !== "string" || pixels.length !== base64Length || !base64Characters.test(pixels)
      || !Buffer.from(pixels, "base64").some((pixel) => pixel !== 0)) {
      throw new Error(`${index + 1}件目の数字または画像データが無効です。`);
    }
    return { label, pixels };
  });
  return { version: 1, width: 80, height: 48, samples };
}
