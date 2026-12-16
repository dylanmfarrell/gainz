# Gainz Features

## Overview

Gainz is a Cloudflare Pages workout tracker for a structured, multi-week strength and conditioning program. The Pages frontend is separate from the Cloudflare Worker backend, which persists program data and workout progress in Cloudflare R2.

## Frontend capabilities

- Gainz-branded workout tracking interface.
- Current-day view showing the next incomplete workout day.
- Week and day program map with progress summaries.
- Set-level completion tracking.
- Weight displayed on each set checkbox, including programs where different sets use different weights.
- Mark an entire day complete, automatically checking its sets.
- Week completion rollup.
- Future-day preview modal for viewing exercises without changing progress.
- Settings menu containing program import and connection status.
- Program start date displayed in the header.
- Program import records the browser’s current date as the program start date.
- Responsive dark interface for desktop and mobile layouts.
- Metrics tab with an individual SVG line chart for each lift.
- Metrics charts use weeks on the x-axis and weight on the y-axis.
- Each week uses the heaviest planned working weight for the lift.
- Point labels show the applicable sets and reps, including variable-rep prescriptions.
- Solid chart segments represent completed weeks using planned weights; dotted segments represent projected future weeks.
- Next-program generation is available at any point. If the current block is incomplete, Gainz opens an in-modal prompt to either return and finish it or continue with the next block.
- The generator estimates input tokens before an OpenAI request, lets the user select a source program, remembers that choice in a cookie, previews the new block, and saves it separately without changing the active program or progress.

## Connection monitoring

- Header connection indicator shows the current state:
  - API and R2 connected.
  - API connected but R2 unavailable.
  - API unavailable.
- Health checks run when the app loads and every 30 seconds afterward.
- Browser console logs include API requests, response statuses, failed requests, and health-check results.

## Backend capabilities

- Cloudflare Worker owns the API and application logic.
- Cloudflare R2 stores:
  - `program.json` — parsed workout program and metadata.
  - `progress.json` — set, day, and week completion state.
  - `uploads/` — imported markdown program sources.
- Default program is seeded automatically when no program exists.
- Existing programs without a start date are migrated automatically.
- Markdown program parsing supports weeks, days, exercises, sets/reps, details, and weights.
- Input validation for program imports and progress payloads.
- Correlated request logging with request IDs.
- R2 operation logging for reads and writes.
- CORS policy controlled by the `CORS_ORIGINS` Worker environment variable.
- R2 bucket CORS policy supplied in `worker/r2-cors.json`.
- Production OpenAI access uses the Cloudflare Secrets Store binding `OPENAI_API_KEY_SECRET`; the Worker calls its asynchronous `.get()` method at request time.

## API routes

- `GET /api/health` — checks API availability and performs an R2 connectivity check.
- `GET /api/app` — returns the current program and progress together.
- `GET /api/programs` — returns the active and saved program library for the generator selector.
- `POST /api/programs` — saves a generated program as a separate program artifact without changing the active program or progress.
- `GET /api/program` — returns the stored program.
- `POST|PUT /api/program` — replaces the program from markdown source and resets progress.
- `DELETE /api/program` — removes the stored program and restores the default program.
- `GET /api/progress` — returns saved progress.
- `POST|PUT|PATCH /api/progress` — saves set, day, and week progress.
- `DELETE /api/progress` — clears all progress.
- `POST /api/import` — imports a markdown program, saves its source, records its start date, and resets progress.
- `POST /api/program/next/estimate` — counts generator input tokens and returns the token/cost estimate.
- `POST /api/program/next/preview` — generates and validates a new program using the current program and progress, whether or not the current block is complete.

## Cloudflare architecture

- `frontend/` is a static Cloudflare Pages project.
- `worker/` is a separate Cloudflare Worker project.
- The Worker uses the `blended_workout_tracker_data` R2 binding.
- Static Pages cannot use runtime Worker variables, so the backend URL is injected into the frontend at build time through `BACKEND_URL`.
- The backend Worker Wrangler configuration has observability logging enabled with invocation logs and persistence. Pages project Wrangler configuration does not support an `observability` block.

## Local development

Run the API Worker:

```bash
npm run dev:worker
```

Run the Pages frontend:

```bash
npm run dev:frontend
```

Local configuration files:

- `worker/.dev.vars` — local Worker CORS origins.
- `frontend/.env` — local frontend backend URL.

## Deployment

Deploy the Worker first, then build and deploy the Pages frontend with the deployed Worker URL:

```powershell
npm run deploy:worker
$env:BACKEND_URL = "https://gainz-api.<your-subdomain>.workers.dev"
npm run deploy:frontend
```
