# Startup & Demo Guide — Zesto Review Insights

How to start the app and check that everything works, from scratch.

## 1. Prerequisites

- Docker with Compose (`docker compose version` works).
- A Gemini API key (`GEMINI_API_KEY`).
- `python3` on the host, only for `check_labels.py` if you want to score the output.

## 2. Start everything

Run from the project root:

```bash
# Only on a fresh clone: create .env and add your key (never commit .env)
cp .env.example .env
# edit .env -> GEMINI_API_KEY=your_key_here

docker compose up --build
```

Leave this terminal open to watch logs, or add `-d` to run in the background.

What starts (check with `docker compose ps`):

| Service | What it does | Where |
|---|---|---|
| `db` | PostgreSQL 16 (data persisted in the `pgdata` volume) | internal `db:5432` |
| `backend` | Django API; runs `migrate` automatically on start | http://localhost:${API_PORT:-8000} |
| `worker` | Background labeler (`python manage.py run_worker`); waits until tables exist | no port |
| `frontend` | React/Vite UI (Tailwind + shadcn/ui), proxies `/api` to the backend | http://localhost:${WEB_PORT:-3000} |

First build takes a couple of minutes; later starts are fast.

Confirm the API and database are ready:

```bash
curl http://localhost:8000/api/health
# {"status":"ok","llm_configured":true}
```

If `llm_configured` is `false`, the key in `.env` is missing/blank — see Troubleshooting.

## 3. See it working in the UI

1. Open **http://localhost:3000**.
2. On a fresh database you see the **setup state**: an "Import your Zesto reviews CSV" card with drag-and-drop, plus a warning banner if `GEMINI_API_KEY` is missing.
   - The **Filters** card is locked while the database is empty, and **Pipeline status** shows Idle / LLM key Missing.
3. Click **Upload CSV** (top-right) or **Choose CSV file** (setup card) and pick `data/reviews.csv` (300 reviews).
   - A success banner shows `Imported reviews.csv: 300 new.`
   - The progress banner ("Labeling X of 300 reviews…") updates every 3 seconds; the left rail shows Working and Pending; the header export button reads `Exporting (X/300)` until processing finishes.
   - After about **50–60 seconds** the progress banner disappears and the dashboard fills in.
4. Check the dashboard:
   - **Header**: **Export labels.csv** downloads the CSV once processing finishes; **Retry failed (N)** appears only when labeling failures exist; the sun/moon button switches theme (the choice is remembered; the UI follows the OS until changed).
   - **Stat tiles**: 300 reviews, 231 mentioning negative, 117 mentioning positive, 11 with no specific topic (NONE). Click the negative/positive tiles to inspect those reviews, or NONE to read the no-content ones.
   - **Filters** (left rail; stacked above the content on narrow screens): choose a city, platform or month — numbers and themes update; **Reset all** resets.
   - **Theme list**: sorted by negative reviews (worst on top). The first card starts expanded; use the chevron to expand/collapse sub-themes. Each card shows review count, a sentiment split bar with numbers, and sub-theme rows.
   - **Review drawer**: click **View reviews** or any sub-theme row to open the right-side drawer. Use the **All / Negative / Positive / Neutral** toggle and **Previous / Next** pagination; close with the X or **Esc**.
   - **What Changed tab**: compares the latest month with the previous one by share of negative reviews. Click a rise or fall to open that theme's negative reviews for the latest month (the Month filter is not changed).
   - Click the dashed **No specific topic (NONE)** card at the bottom to read the 11 no-content reviews.

## 4. Check from the command line

```bash
# Health
curl http://localhost:8000/api/health

# Import the provided CSV (returns 201 immediately; the worker labels in the background)
curl -F file=@data/reviews.csv http://localhost:8000/api/import

# Watch progress: pending goes to 0, processed to 300
curl http://localhost:8000/api/status

# Wait for the export (202 while working, then 200 with CSV)
for i in $(seq 1 100); do
  code=$(curl -s -o my_labels.csv -w '%{http_code}' http://localhost:8000/api/export/labels.csv)
  echo "export HTTP $code"
  [ "$code" = "200" ] && break
  sleep 3
done
head -4 my_labels.csv

# Score against the provided gold labels
python3 check_labels.py my_labels.csv
```

Expected result on `data/reviews.csv`:

```
theme precision 0.88  recall 0.85  F1 0.86
sentiment accuracy 0.99 on 376 shared (review, theme) pairs
```

Numbers move slightly between runs (roughly 0.85–0.90 theme F1, 0.99 sentiment).

Other endpoints to inspect:

```bash
curl -s http://localhost:8000/api/summary | python3 -m json.tool | head -40
curl -s 'http://localhost:8000/api/summary?city=Delhi&month=2026-08' | python3 -m json.tool | head -20
curl -s --get http://localhost:8000/api/reviews \
  --data-urlencode 'theme=Food Quality' --data-urlencode 'sentiment=negative' | python3 -m json.tool | head -30
curl -s http://localhost:8000/api/changes | python3 -m json.tool
curl -s -X POST http://localhost:8000/api/retry
```

On an empty database, `GET /api/export/labels.csv` returns 200 with the header row only.

## 5. Special checks

### New topics are found (no hard-coded theme list)

Create `/tmp/invented.csv`:

```csv
review_id,date,city,platform,rating,review_text
NEW-00001,2026-10-05,Pune,android,1,"Found a hair in the curry and the kitchen looked dirty. Hygiene is terrible."
NEW-00002,2026-10-06,Delhi,ios,1,"The delivery rider drove rashly without a helmet and the food packet had no safety seal."
NEW-00003,2026-10-07,Mumbai,android,2,"Restaurant kitchen hygiene was poor, I got food poisoning after eating."
NEW-00004,2026-10-08,Chennai,android,5,"The food had a proper tamper-proof safety seal, and the restaurant looked clean and hygienic."
```

```bash
curl -F file=@/tmp/invented.csv http://localhost:8000/api/import
```

Wait a few seconds, refresh the UI (or `curl http://localhost:8000/api/summary`): two new themes, **Food Hygiene** and **Delivery Safety**, appear with sub-themes.

### Starts with no LLM key

```bash
# 1. Make GEMINI_API_KEY blank in .env:  GEMINI_API_KEY=
# 2. Recreate backend and worker so they read the new .env
docker compose up -d --force-recreate backend worker
```

- `/api/health` returns `"llm_configured":false`.
- Import still works (201); reviews stay `pending`.
- The UI shows the yellow banner: "No LLM key: set `GEMINI_API_KEY` in `.env` and restart."
- `GET /api/export/labels.csv` returns 503 JSON with that message.

Restore your key in `.env`, then run `docker compose up -d --force-recreate backend worker` again.

### Empty / error states in the UI

- Empty database: reset with `docker compose down -v && docker compose up -d --build`, then open the UI.
- API unreachable: stop the backend (`docker compose stop backend`) and refresh the UI — it shows an error card/banner with a **Retry** button. Start it again with `docker compose start backend`.

## 6. Run the tests

```bash
docker compose exec -T backend python manage.py test reviews
```

21 tests cover import, export, labeling validation and the insights APIs (the LLM is mocked; no API calls are made).

## 7. Logs and common commands

```bash
docker compose ps                       # service status
docker compose logs -f worker           # labeling progress / LLM errors
docker compose logs -f backend          # API requests and Django errors
docker compose logs -f frontend          # Vite output
docker compose restart worker           # REQUIRED after editing worker code
# backend and frontend hot-reload automatically (code folders are mounted)

docker compose stop                     # stop containers, KEEP database
docker compose down                     # remove containers, KEEP database volume
docker compose down -v                  # remove containers AND wipe the database
```

After editing models:

```bash
docker compose exec -T backend python manage.py makemigrations
docker compose exec -T backend python manage.py migrate
```

After editing `.env` (key or model):

```bash
docker compose up -d --force-recreate backend worker
```

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| UI shows "No LLM key…" | Set `GEMINI_API_KEY` in `.env`, then `docker compose up -d --force-recreate backend worker` |
| Progress banner never finishes | `docker compose logs worker` — check for API errors; make sure `LLM_MODEL` is valid for your key (`gemini-3.5-flash-lite` is the tested default) |
| Export returns 503 with a message | Read the message / `GET /api/status`; fix the key or set `LLM_MODEL`, then recreate backend + worker |
| Export stays 202 | Worker is still labeling or not running: `docker compose ps`, `docker compose logs worker` |
| Port already in use | Set `API_PORT` / `WEB_PORT` in `.env` and run `docker compose up -d` |
| Want a clean slate | `docker compose down -v && docker compose up -d --build` |
| Frontend proxy 500 / ECONNREFUSED right after start | Backend is still starting/running migrations; wait a few seconds and refresh |

If you change `API_PORT` or `WEB_PORT`, use the new ports in the URLs and curl commands above (the UI itself always calls `/api` on its own origin, so it needs no change).
