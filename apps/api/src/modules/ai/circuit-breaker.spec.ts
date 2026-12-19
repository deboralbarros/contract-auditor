import { CircuitBreaker } from './circuit-breaker';

describe('CircuitBreaker', () => {
  let t = 0;
  const make = () => new CircuitBreaker({ failureThreshold: 3, cooldownMs: 1000, now: () => t });
  beforeEach(() => (t = 0));

  it('stays closed below the threshold and success resets the count', () => {
    const b = make();
    b.recordFailure();
    b.recordFailure();
    b.recordSuccess();
    b.recordFailure();
    b.recordFailure();
    expect(b.state).toBe('closed');
    expect(b.tryAcquire()).toBe(true);
  });

  it('opens after consecutive failures and fails fast', () => {
    const b = make();
    for (let i = 0; i < 3; i++) b.recordFailure();
    expect(b.state).toBe('open');
    expect(b.tryAcquire()).toBe(false);
  });

  it('half-open lets exactly one trial through; success closes, failure re-opens', () => {
    const b = make();
    for (let i = 0; i < 3; i++) b.recordFailure();
    t = 1000;
    expect(b.state).toBe('half-open');
    expect(b.tryAcquire()).toBe(true);
    expect(b.tryAcquire()).toBe(false); // others wait for the trial
    b.recordFailure();
    expect(b.state).toBe('open');
    t = 2500;
    expect(b.tryAcquire()).toBe(true);
    b.recordSuccess();
    expect(b.state).toBe('closed');
  });
});
