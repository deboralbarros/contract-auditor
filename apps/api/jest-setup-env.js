// Tests are hermetic: whatever the developer has in .env (e.g. GEMINI_MODE=real with a real key), unit and
// e2e tests always run against the deterministic mock and never reach the network or see a real key.
process.env.GEMINI_MODE = 'mock';
process.env.GEMINI_API_KEY = '';
process.env.GEMINI_MOCK_FAILURE = 'none';
process.env.GEMINI_MOCK_LATENCY_MS = '5500';
for (const k of ['AI_FIRST_CHUNK_TIMEOUT_MS', 'AI_TOTAL_TIMEOUT_MS', 'AI_MAX_ATTEMPTS', 'AI_BACKOFF_MS']) delete process.env[k];
