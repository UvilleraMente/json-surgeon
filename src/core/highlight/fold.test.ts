import { describe, expect, it } from 'vitest';
import { findFoldRanges } from './fold';

describe('findFoldRanges', () => {
  it('maps each multi-line object and array to its closing line', () => {
    const text = ['{', '  "a": [', '    1,', '    2', '  ],', '  "b": {}', '}'].join('\n');
    expect([...findFoldRanges(text)]).toEqual([
      [1, 4],
      [0, 6],
    ]);
  });

  it('ignores brackets inside strings and comments', () => {
    const text = ['{', '  "k": "{[\\"]",', '  // { not a block', '  "x": 1', '}'].join('\n');
    expect([...findFoldRanges(text)]).toEqual([[0, 4]]);
  });

  it('keeps the widest block when one line opens several', () => {
    const text = ['[{', '  "a": 1', '}]'].join('\n');
    expect(findFoldRanges(text).get(0)).toBe(2);
  });

  it('returns nothing for single-line text', () => {
    expect(findFoldRanges('{"a":[1,2]}').size).toBe(0);
  });

  it('folds generated code blocks', () => {
    const text = ['export interface Root {', '  id: number;', '}'].join('\n');
    expect([...findFoldRanges(text)]).toEqual([[0, 2]]);
  });
});
