// Guard: `any` is banned in shipped source. Phase 4.6 removed every one; this test keeps it that way.
// It greps only type positions (`: any`, `as any`, `any[]`, `<any>`), so English prose like "click any roof" passes.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src', 'worker'];
const TYPE_ANY = /(:\s*any\b|as\s+any\b|\bany\[\]|<any>)/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe('no any in shipped source', () => {
  const files = ROOTS.flatMap(r => walk(r));
  it('finds source files to check', () => {
    expect(files.length).toBeGreaterThan(15);
  });
  it.each(files)('%s has no `any` type', file => {
    const lines = readFileSync(file, 'utf8').split('\n');
    const hits = lines
      .map((line, i) => ({ line, i: i + 1 }))
      .filter(({ line }) => TYPE_ANY.test(line) && !line.trimStart().startsWith('//') && !line.trimStart().startsWith('*'));
    expect(hits.map(h => `${h.i}: ${h.line.trim()}`)).toEqual([]);
  });
  it('has no @ts-ignore / @ts-nocheck escape hatches', () => {
    const hits = files.flatMap(f =>
      readFileSync(f, 'utf8').split('\n')
        .map((line, i) => ({ f, line, i: i + 1 }))
        .filter(({ line }) => /@ts-(ignore|nocheck|expect-error)/.test(line)));
    expect(hits.map(h => `${h.f}:${h.i}`)).toEqual([]);
  });
});
