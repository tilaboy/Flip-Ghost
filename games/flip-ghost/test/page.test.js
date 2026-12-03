// The page must start the frame loop: mount() alone wires the game but draws nothing
// (seen live: a blank canvas until index.html called .start()).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('index.html', () => {
  it('mounts the game and starts its frame loop', () => {
    const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/mount\(document,\s*window\)\.start\(\)/);
  });
});
