import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DraftPanel } from './DraftPanel';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

/** Minimal EventSource: records the URL and lets the test finish the stream with a `done` event. */
class FakeEventSource {
  static all: FakeEventSource[] = [];
  listeners: Record<string, ((e: Event) => void)[]> = {};
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(type: string, fn: (e: Event) => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  close() {}
  emit(type: string, data: object) {
    for (const fn of this.listeners[type] ?? []) fn({ data: JSON.stringify(data) } as MessageEvent);
  }
}

beforeEach(() => {
  FakeEventSource.all = [];
  vi.stubGlobal('EventSource', FakeEventSource);
});
afterEach(() => vi.unstubAllGlobals());

const done = (es: FakeEventSource) => act(() => es.emit('done', { draftId: 'd1', status: 'READY', content: 'Minuta de teste com texto suficiente.', generatedByAi: true }));

describe('DraftPanel "Gerar de novo"', () => {
  it('the first stream asks for the stored draft; "Gerar de novo" asks for a NEW one with ?force=true', async () => {
    render(<DraftPanel exceptionId="ex-1" canApprove />);
    expect(FakeEventSource.all[0].url).toBe('/api/bff/exceptions/ex-1/draft/stream'); // no force: the cache may answer
    await done(FakeEventSource.all[0]);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Gerar de novo' }));
    expect(FakeEventSource.all).toHaveLength(2);
    expect(FakeEventSource.all[1].url).toBe('/api/bff/exceptions/ex-1/draft/stream?force=true');
  });
});
