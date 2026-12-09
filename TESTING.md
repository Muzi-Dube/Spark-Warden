# Testing

## Run locally

```bash
npm test
npm run test:coverage
npm run lint
npm run format:check
```

The test suite is CI-friendly: it does not require `GEMINI_API_KEY` and makes no live API requests.

## Latest coverage

The Vitest v8 coverage run reports **95.7% statements, 96.91% lines, 91.09% branches, and 100% functions** across the covered backend modules. The deterministic rule engine reports **99.15% statements, 100% lines, 96.56% branches, and 100% functions**. The suite currently contains 95 tests across five test files; the global minimums are enforced in `vitest.config.js`.

## Coverage scope

- `rules.js`: normalization, each safety finding and boundary, malformed/missing values, verdict priority, and checklist variations.
- `gemini.js`: prompt and image request construction, JSON parsing, retry behavior, timeout/abort, missing API key, and stable errors. The Gemini SDK is injected/mocked.
- `app.js`: `/analyze` and `/evaluate` validation and response contracts, mocked extraction-to-verdict flow, cache behavior, error middleware, static headers, and rate limiting. No external API or network service is used.
- `validation.js` and `responseCache.js`: input, size/type, malformed payload, TTL, and key behavior.

## Build and smoke check

`npm run build` builds the Vite client into `public/`. Endpoint integration tests exercise the assessment pipeline using an injected extractor, so they can be run without credentials or network access.
