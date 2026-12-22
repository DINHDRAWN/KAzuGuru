/** "Byte  Pair encoding" and "byte pair Encoding" are the same term (SPEC, AI design › Summaries). */
export function sameTerm(a: string, b: string): boolean {
  const key = (text: string) => text.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  return key(a) === key(b);
}
