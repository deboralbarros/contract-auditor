import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('verifies the right password and rejects the wrong one', () => {
    const h = hashPassword('senha123');
    expect(verifyPassword('senha123', h)).toBe(true);
    expect(verifyPassword('outra', h)).toBe(false);
  });
  it('salts: same password hashes differently', () => expect(hashPassword('x')).not.toBe(hashPassword('x')));
  it('rejects malformed stored values', () => expect(verifyPassword('x', 'plain')).toBe(false));
});
