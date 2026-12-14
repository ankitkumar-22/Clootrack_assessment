# Zesto Review Insights

A React + Django + PostgreSQL app for Zesto's product manager to see what customers are saying in app-store reviews.

Upload a CSV of reviews. A background worker uses Gemini to discover themes and sub-themes (no hard-coded theme list) and labels each review with one or more (theme, sub-theme, sentiment). The dashboard shows themes with positive/negative counts, filters, the reviews behind every number, and a **What changed this month** view.

## Run

Requirements: Docker and Docker Compose.

```bash
cp .env.example .env          # put your GEMINI_API_KEY in .env
docker compose up --build
```

- UI: http://localhost:3000
- API: http://localhost:8000/api/health

The app starts without a key, but reviews stay pending and the UI shows a "no LLM key" message. Ports can be changed with `API_PORT` and `WEB_PORT` in `.env`. Reset everything with `docker compose down -v`.

Import the sample data and check the output:

```bash
curl -F file=@data/reviews.csv http://localhost:8000/api/import
curl -sf http://localhost:8000/api/export/labels.csv -o my_labels.csv   # repeat until 200
python3 check_labels.py my_labels.csv
```

After importing, the worker labels reviews in the background (up to ~1 minute for 300 reviews). Run the backend tests with:

```bash
docker compose exec backend python manage.py test reviews
```

## API

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/health` | `200` when the app and database are ready |
| POST | `/api/import` | Import CSV (`file` field; up to 1,000 rows). Labels start asynchronously |
| GET | `/api/export/labels.csv` | `202` while labeling, then `200` CSV; `503` on error or missing key |
| GET | `/api/status` | Progress counts, `llm_configured`, and current error message |
| GET | `/api/summary?city=&platform=&month=` | Totals, themes, sub-themes, and filter options |
| GET | `/api/reviews?theme=&sub_theme=&sentiment=&city=&platform=&month=&page=` | Paginated reviews for a theme (use `theme=NONE` for no-content reviews) |
| GET | `/api/changes?city=&platform=` | Theme negative-share changes between the latest two months |
| POST | `/api/retry` | Requeue failed reviews |

`month` is `YYYY-MM`. Export CSV columns: `review_id,theme,sub_theme,sentiment`.

## Chosen feature

**What changed this month** compares the latest month in the data with the month before, using the share of reviews complaining about each theme (percentage points rather than raw counts, so a busy month doesn't look worse just for having more reviews). It tells Priya which problem is getting worse and should be fixed first.

## Configuration

All variables are in `.env.example`:

- `GEMINI_API_KEY` — required for labeling
- `LLM_MODEL` — default `gemini-3.5-flash-lite`
- `LABEL_BATCH_SIZE` — optional, default `30`
- `API_PORT`, `WEB_PORT` — host ports, default `8000`, `3000`

## Credits

- Theme discovery and sentiment labeling by the Gemini API (`google-genai`).
- Stack: React (Vite, Tailwind CSS, shadcn/ui), Django REST Framework, PostgreSQL.
- AI assistance: DeepSeek drafted the initial plan; Claude Code implemented the backend, worker, dashboard, tests, and debugging.
