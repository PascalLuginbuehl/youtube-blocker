const CSS_VALUE_TOKEN =
  /url\(\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^)]*)\s*\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|(?<![\w-])--[\w-]+|(?<![\w.])(\d+\.?\d*|\.\d+)rem\b/gi;

export function replaceRemWithPx(value: string, rootFontSizePx = 16): string {
  if (!/rem/i.test(value)) return value;
  return value.replace(CSS_VALUE_TOKEN, (match, amount?: string) => {
    if (amount === undefined) return match;
    const px = Number((Number(amount) * rootFontSizePx).toFixed(4));
    return `${px}px`;
  });
}

// YouTube sets `html { font-size: 10px }`, which shrinks Shadow DOM `rem` units to 62.5%.
export function remToPxPlugin(rootFontSizePx = 16) {
  return {
    postcssPlugin: 'purposetube-rem-to-px',
    Declaration(decl: { value: string }) {
      decl.value = replaceRemWithPx(decl.value, rootFontSizePx);
    },
  };
}
