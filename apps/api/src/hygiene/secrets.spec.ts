import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Repository hygiene: no real secret can enter the repo unnoticed. Runs against git itself (tracked files and
 * ignore rules). Deliberate fakes used in tests must contain FAKE, EXAMPLE or PLACEHOLDER to be allowed.
 */
const root = resolve(__dirname, '../../../..');
const git = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
const inGitRepo = git('rev-parse', '--is-inside-work-tree').stdout?.trim() === 'true';
const d = inGitRepo ? describe : describe.skip;

const SECRET_PATTERNS: [string, RegExp][] = [
  ['Google API key', /AIza[0-9A-Za-z_-]{30,}/g],
  ['OpenAI-style key', /\bsk-[A-Za-z0-9]{20,}/g],
  ['Google OAuth token', /\bya29\.[0-9A-Za-z_-]{20,}/g],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/g],
];
const isDeliberateFake = (m: string) => /FAKE|EXAMPLE|PLACEHOLDER/i.test(m);

d('repository hygiene (secrets)', () => {
  const tracked = (): string[] => execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);

  it('.env and its variants are git-ignored, but .env.example is not', () => {
    for (const f of ['.env', '.env.local', '.env.production', 'apps/api/.env']) expect(git('check-ignore', '-q', f).status).toBe(0);
    expect(git('check-ignore', '-q', '.env.example').status).toBe(1);
  });

  it('the only tracked env file is .env.example', () => {
    expect(tracked().filter((f) => /(^|\/)\.env(\.|$)/.test(f))).toEqual(['.env.example']);
  });

  it('credential-like files are ignored', () => {
    for (const f of ['key.pem', 'server.key', 'service-account.json', 'credentials.json']) expect(git('check-ignore', '-q', f).status).toBe(0);
  });

  it('.env.example holds only placeholders: GEMINI_API_KEY is empty and nothing looks like a real secret', () => {
    const text = readFileSync(resolve(root, '.env.example'), 'utf8');
    expect(/^GEMINI_API_KEY=$/m.test(text)).toBe(true);
    for (const [, re] of SECRET_PATTERNS) expect(text.match(re) ?? []).toEqual([]);
    expect(text).not.toMatch(/JWT_SECRET=(?!change-me).+/);
  });

  it('no tracked file contains a real-looking secret', () => {
    const offenders: string[] = [];
    for (const file of tracked()) {
      if (/\.(png|jpg|jpeg|gif|ico|pdf|lock)$|package-lock\.json$/.test(file)) continue;
      let text: string;
      try {
        text = readFileSync(resolve(root, file), 'utf8');
      } catch {
        continue; // deleted in the working tree
      }
      for (const [name, re] of SECRET_PATTERNS) for (const m of text.matchAll(re)) if (!isDeliberateFake(m[0])) offenders.push(`${file}: ${name}`);
    }
    expect(offenders).toEqual([]);
  });

  it('the scanner itself catches a real-looking key (guards against a broken regex)', () => {
    const sample = `GEMINI_API_KEY=AIza${'x'.repeat(35)}`;
    expect(sample.match(SECRET_PATTERNS[0][1])).not.toBeNull();
    expect(isDeliberateFake(sample.match(SECRET_PATTERNS[0][1])![0])).toBe(false);
  });
});
