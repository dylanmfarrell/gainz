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
- `GET /api/program` — read the stored program.
- `POST|PUT /api/program` — replace the program from markdown source.
- `DELETE /api/program` — reset the stored program to the default.
- `GET /api/progress` — read saved progress.
- `POST|PUT|PATCH /api/progress` — save set/day/week progress.
- `DELETE /api/progress` — clear progress.
- `POST /api/import` — import a standardized markdown program.
