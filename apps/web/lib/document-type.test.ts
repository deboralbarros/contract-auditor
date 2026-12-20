import { describe, expect, it } from 'vitest';
import { DOCUMENT_TYPE, documentTypeLabel } from './format';

describe('documentTypeLabel', () => {
  it.each(Object.entries(DOCUMENT_TYPE))('%s → %s', (code, label) => {
    expect(documentTypeLabel(code)).toBe(label);
    expect(label).not.toContain('_');
  });
  it('shows the one from the reported bug in pt-BR', () => expect(documentTypeLabel('ORDEM_SUSPENSAO')).toBe('Ordem de suspensão'));
  it('humanizes an unknown type instead of showing the raw code', () => expect(documentTypeLabel('NOTA_TECNICA')).toBe('Nota tecnica'));
});
