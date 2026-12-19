import { subject } from '@casl/ability';
import { AbilityFactory } from './abilities';
import { AuthUser } from './auth.types';

const user = (role: string, regional: string | null): AuthUser => ({ id: 'u', email: 'e', name: 'n', role: role as AuthUser['role'], regional });
const factory = new AbilityFactory();

describe('AbilityFactory', () => {
  it('denies everything by default to a role it does not know', () => {
    const a = factory.build(user('GUEST', 'SUL'));
    for (const action of ['read', 'approve', 'reject', 'ask', 'approveDraft'] as const) expect(a.can(action as never, 'Exception' as never)).toBe(false);
  });
  it('a regional role only reaches objects of its own regional', () => {
    const a = factory.build(user('REGIONAL_MANAGER', 'SUL'));
    expect(a.can('read', subject('Exception', { regional: 'SUL' }) as never)).toBe(true);
    expect(a.can('read', subject('Exception', { regional: 'NORDESTE' }) as never)).toBe(false);
  });
});
