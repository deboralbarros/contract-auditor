import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORY_LABEL } from './labels';

/** The web app cannot be imported from the API build, so its map is read from the source file. */
function webCategories(): Record<string, string> {
  const src = readFileSync(join(__dirname, '../../../../web/lib/format.ts'), 'utf8');
  const body = /export const CATEGORY[^=]*=\s*\{([^}]*)\}/.exec(src)?.[1] ?? '';
  return Object.fromEntries([...body.matchAll(/(\w+):\s*'([^']*)'/g)].map((m) => [m[1], m[2]]));
}

describe('category labels', () => {
  it('the web app and the API show exactly the same label for every category', () => {
    expect(Object.keys(webCategories()).length).toBeGreaterThan(0);
    expect(webCategories()).toEqual(CATEGORY_LABEL);
  });
});
