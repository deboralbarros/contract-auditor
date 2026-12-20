import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXECUTION_STATUSES } from './contract-terms';

/** The web app cannot be imported from the API build, so its label map is read from the source file. */
function webStatusLabels(): Record<string, string> {
  const src = readFileSync(join(__dirname, '../../../../web/lib/format.ts'), 'utf8');
  const body = /export const EXECUTION_STATUS[^=]*=\s*\{([^}]*)\}/.exec(src)?.[1] ?? '';
  return Object.fromEntries([...body.matchAll(/(\w+):\s*'([^']*)'/g)].map((m) => [m[1], m[2]]));
}

describe('execution status labels', () => {
  const labels = webStatusLabels();
  it.each([...EXECUTION_STATUSES])('the web app has a pt-BR label for %s', (status) => {
    expect(labels[status]).toBeTruthy();
    expect(labels[status]).not.toMatch(/^[A-Z_]+$/); // not just the raw code
  });
  it('has no label for a status the API never returns (a stale entry hides a rename)', () => {
    expect(Object.keys(labels).sort()).toEqual([...EXECUTION_STATUSES].sort());
  });
});
