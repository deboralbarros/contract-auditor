import { appConfig } from './config';

describe('appConfig', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });

  it('defaults to the mock provider, with no key', () => {
    delete process.env.GEMINI_MODE;
    delete process.env.GEMINI_API_KEY;
    expect(appConfig()).toMatchObject({ geminiMode: 'mock', geminiApiKey: undefined, mockFailure: 'none' });
  });
  it('treats an empty GEMINI_API_KEY (as in .env.example) as "no key"', () => {
    process.env.GEMINI_API_KEY = '';
    expect(appConfig().geminiApiKey).toBeUndefined();
  });
  it('fails fast on invalid GEMINI_MODE or GEMINI_MOCK_FAILURE instead of silently picking one', () => {
    process.env.GEMINI_MODE = 'banana';
    expect(() => appConfig()).toThrow(/GEMINI_MODE/);
    process.env.GEMINI_MODE = 'real';
    process.env.GEMINI_MOCK_FAILURE = 'explode';
    expect(() => appConfig()).toThrow(/GEMINI_MOCK_FAILURE/);
  });
  it('refuses to run in production with a missing or placeholder JWT secret', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    expect(() => appConfig()).toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = 'change-me-in-your-local-env';
    expect(() => appConfig()).toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = 'a-real-long-random-secret-value';
    expect(() => appConfig()).not.toThrow();
  });
  it('an empty AUDIT_TODAY (as in .env.example) falls back to the current date', () => {
    process.env.AUDIT_TODAY = '';
    expect(appConfig().today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
