# Gainz

A Cloudflare Pages workout tracker backed by a separate Cloudflare Worker and R2 bucket.

Wrangler `4.171.0` requires Node.js `22.12.0` or newer.

## Project layout

- `frontend/` — Pages site source, its Wrangler config, and frontend environment files.
- `worker/` — API Worker, R2 binding, CORS policy, and Worker environment files.
- `docs/` — workout programs, guidance, and source workbook.
- `scripts/build.mjs` — builds `frontend/dist/` and `worker/dist/`, and injects the frontend backend URL.

## Configure the environments

Copy the example files before local development:

```bash
copy worker/.dev.vars.example worker/.dev.vars
copy frontend/.env.example frontend/.env
```

Set `BACKEND_URL` in `frontend/.env` to the public URL of the API Worker. For local development, use `http://localhost:8787`.

Set `CORS_ORIGINS` in `worker/.dev.vars` to the Pages origin that will call the API. Multiple origins can be comma-separated.

The generator keeps the OpenAI key server-side. Production uses a Cloudflare Secrets Store binding named `OPENAI_API_KEY_SECRET`, which calls `.get()` at request time. Set `OPENAI_API_KEY` in `worker/.dev.vars` for local development because production Secrets Store values are not available to local Workers.

Before deploying, replace `REPLACE_WITH_SECRETS_STORE_ID` in `worker/wrangler.toml` with the Secrets Store ID that contains the `OPENAI_API_KEY` secret. The secret must include the `workers` scope, and the deploy token must have permission to bind Secrets Store secrets.

Optional `OPENAI_INPUT_USD_PER_1M` and `OPENAI_OUTPUT_USD_PER_1M` values enable dollar estimates. Without them, the UI still displays token counts.

## R2

`worker/wrangler.toml` declares the `blended_workout_tracker_data` R2 binding and the `blended-workout-tracker-data` bucket. Create it once if needed:

```bash
npx wrangler r2 bucket create blended-workout-tracker-data
```

Apply the R2 bucket CORS policy after replacing the example Pages origin in `worker/r2-cors.json`:

```bash
npx wrangler r2 bucket cors set blended-workout-tracker-data --file worker/r2-cors.json
```

The Worker also returns API CORS headers based on `CORS_ORIGINS`.

## Local development

Run the API Worker in one terminal:

```bash
npm run dev:worker
```

Run the Pages frontend in another:

```bash
npm run dev:frontend
```

Run the keyless generator development tests:

```bash
npm run test:generator
```

These tests do not call OpenAI or require an API key. They verify the performance summary, structured generator request, token-cost calculation, mocked token-count endpoint handling, and generated-program normalization. Use the real generator through the frontend after configuring `OPENAI_API_KEY` in the Worker.

Run the opt-in OpenAI integration test with the model configured for the test process. It will use `worker/.dev.vars` automatically when that file exists, or environment variables when supplied:

```powershell
$env:OPENAI_API_KEY = "your-api-key"
$env:OPENAI_MODEL = "gpt-6-luna"
$env:OPENAI_MAX_INPUT_TOKENS = "20000"
npm run test:generator:integration
```

The integration test calls the input-token counting endpoint first, refuses to generate if the request exceeds the configured limit, then calls the Responses API and validates the returned program. It uses a small fixture program to keep the request and cost low. If `OPENAI_API_KEY` is not set, the test is skipped.

The API account must have available credits for the generation request; token counting may succeed even when generation is later rejected for billing or quota reasons.

The frontend build reads `frontend/.env` and injects `BACKEND_URL` into the browser bundle. Because this is a static-only Pages app, `BACKEND_URL` must be supplied at build time rather than configured as a runtime Wrangler variable.

For a Cloudflare deployment, set `BACKEND_URL` in the Pages build environment or in the shell that runs the deployment:

```powershell
$env:BACKEND_URL = "https://gainz-api.<your-subdomain>.workers.dev"
npm run deploy:frontend
```

## Deploy

Deploy the Worker first, then set the resulting Worker URL in `frontend/.env` and deploy Pages:

```bash
npm run deploy:worker
npm run deploy:frontend
```

## API

- `GET /api/app` — load the program and saved progress.
- `GET /api/programs` — list the active and saved programs available to the generator.
- `POST /api/programs` — save a generated program separately without replacing the active program or progress.
- `GET /api/program` — read the stored program.
- `POST|PUT /api/program` — replace the program from markdown source.
- `DELETE /api/program` — reset the stored program to the default.
- `GET /api/progress` — read saved progress.
- `POST|PUT|PATCH /api/progress` — save set/day/week progress.
- `DELETE /api/progress` — clear progress.
- `POST /api/import` — import a standardized markdown program.
