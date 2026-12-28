export function isKeyboardLayoutMismatch(letter: string, language: string): boolean {
  const expectedScript = new Intl.Locale(language).maximize().script;
  const typedLetter = letter.normalize("NFC");
  const isLatin = /\p{Script=Latin}/u.test(typedLetter);
  const isCyrillic = /\p{Script=Cyrillic}/u.test(typedLetter);

  return (expectedScript === "Latn" && isCyrillic)
    || (expectedScript === "Cyrl" && isLatin);
}
