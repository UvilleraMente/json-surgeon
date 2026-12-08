/**
 * Finds the foldable blocks of formatted text: every `{` or `[` whose matching
 * closer sits on a later line. Brackets inside strings and `//` comments are
 * ignored, so it works for pretty-printed JSON and the generated models alike.
 *
 * Returns a map from a block's first line to its last line (both 0-based).
 * When one line opens several multi-line blocks, the widest one wins.
 */
export function findFoldRanges(text: string): Map<number, number> {
  const ranges = new Map<number, number>();
  const stack: { char: '{' | '['; line: number }[] = [];
  let line = 0;
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') {
      line++;
      quote = null; // strings never span lines in formatted output
      continue;
    }
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i);
      if (nl < 0) break;
      i = nl - 1;
    } else if (c === '{' || c === '[') {
      stack.push({ char: c, line });
    } else if (c === '}' || c === ']') {
      const open = stack.pop();
      if (!open || (open.char === '{') !== (c === '}')) continue;
      if (line > open.line && line > (ranges.get(open.line) ?? -1)) ranges.set(open.line, line);
    }
  }
  return ranges;
}
