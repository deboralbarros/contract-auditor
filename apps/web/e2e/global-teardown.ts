import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export default function globalTeardown() {
  execFileSync('node', [resolve(__dirname, 'db.cjs'), 'drop'], { stdio: 'inherit' });
}
