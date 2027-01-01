export function maskUnknownWord(text: string, word: string): [string, string, string] | null {
  const trimmedWord = word.trim();
  if (!trimmedWord) return null;

  const escapedWord = trimmedWord.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const match = new RegExp(
    `(^|[^\\p{L}\\p{N}])(${escapedWord})(?=$|[^\\p{L}\\p{N}])`,
    "iu",
  ).exec(text);
  if (!match) return null;

  const wordStart = match.index + match[1].length;
  return [
    text.slice(0, wordStart),
    "______",
    text.slice(wordStart + match[2].length),
  ];
}
