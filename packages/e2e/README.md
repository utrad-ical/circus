# CIRCUS end-to-end tests

Playwright opens CIRCUS pages in Chromium and checks for uncaught exceptions, console errors and failed API requests.

## Run the tests

Start a MongoDB replica set as described in the [development setup](../../README.md#development). The tests build the web UI and start their own API and web servers.

> **Warning:** Each run drops and recreates the test database. If you set `E2E_MONGO_URL`, use a dedicated test database. The default is `mongodb://localhost:27017/circus-e2e?directConnection=true`.

```bash
cd packages/e2e
pnpm exec playwright install chromium-headless-shell
pnpm e2e
```

Install the browser once. To run a subset of tests, use a Playwright filter such as `pnpm e2e -g case`.

[Setup](./setup.ts) imports a sample series, creates a case and adds a completed mock CAD job. The database remains available for inspection after the run. Use `E2E_API_PORT` and `E2E_WEB_PORT` to override ports 18080 and 18081.
