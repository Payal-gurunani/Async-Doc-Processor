# Async Document Processing Workflow System

A production-grade full-stack application that processes documents asynchronously using Celery workers, Redis Pub/Sub for real-time progress events, and WebSockets for live frontend updates.

---

## Architecture

```
┌────────────────────────────────────────────────────────────────────┐
│                         CLIENT (Browser)                           │
│                                                                    │
│   Next.js 14 (TypeScript)                                          │
│   ┌──────────────┐  ┌─────────────────┐  ┌──────────────────┐    │
│   │  Upload Page │  │  Dashboard Page │  │  Detail Page     │    │
│   │  (dropzone)  │  │  (table+stats)  │  │  (edit+finalize) │    │
│   └──────┬───────┘  └────────┬────────┘  └────────┬─────────┘    │
│          │                   │                     │              │
│          │  REST (axios)     │  REST + WebSocket   │  WebSocket   │
└──────────┼───────────────────┼─────────────────────┼─────────────-┘
           │                   │                     │
           ▼                   ▼                     ▼
┌──────────────────────────────────────────────────────────────────┐
│                     FastAPI Backend (:8000)                       │
│                                                                  │
│  routes/documents.py                                             │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │  POST /api/documents/upload                             │    │
│  │  GET  /api/documents                                    │    │
│  │  GET  /api/documents/{id}                               │    │
│  │  PUT  /api/documents/{id}                               │    │
│  │  POST /api/documents/{id}/finalize                      │    │
│  │  POST /api/documents/{id}/retry                         │    │
│  │  GET  /api/documents/export/json                        │    │
│  │  GET  /api/documents/export/csv                         │    │
│  │  WS   /api/documents/ws/progress/{doc_id}               │    │
│  │  WS   /api/documents/ws/progress                        │    │
│  └──────────────┬────────────────────┬───────────────────--┘    │
│                 │                    │                           │
│  services/      │        workers/    │  core/                   │
│  ┌────────────┐ │  ┌──────────────┐ │  ┌──────────────────┐   │
│  │ DocumentSvc│ │  │ celery_app   │ │  │ config.py        │   │
│  │ (CRUD/biz  │ │  │ document_    │ │  │ database.py      │   │
│  │  logic)    │ │  │ worker.py    │ │  │ redis_client.py  │   │
│  └────────────┘ │  └──────────────┘ │  └──────────────────┘   │
└─────────────────┼────────────────────┼───────────────────────---┘
                  │                    │
        ┌─────────▼──────┐   ┌────────▼────────┐
        │  PostgreSQL    │   │  Redis           │
        │  (documents    │   │                  │
        │   table)       │   │  DB 0: app cache │
        └────────────────┘   │  DB 1: broker    │
                             │  DB 2: results   │
                             │                  │
                             │  Pub/Sub Channel:│
                             │  doc_progress    │
                             └────────┬─────────┘
                                      │ publish
                                      │
                             ┌────────▼─────────┐
                             │  Celery Worker   │
                             │                  │
                             │  Stages:         │
                             │  1. job_queued   │
                             │  2. job_started  │
                             │  3. parsing_     │
                             │     started      │
                             │  4. parsing_     │
                             │     completed    │
                             │  5. extraction_  │
                             │     started      │
                             │  6. extraction_  │
                             │     completed    │
                             │  7. job_         │
                             │     completed    │
                             └──────────────────┘

Real-time data flow:
  Upload → FastAPI → Celery Task → Worker executes stages
       → Redis PUBLISH(doc_progress, {event})
       → FastAPI WS subscribes to Redis channel
       → pushes events to connected browser
       → React updates progress bar live
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14, TypeScript, Tailwind CSS |
| Backend | FastAPI, Python 3.12, SQLAlchemy (async) |
| Database | PostgreSQL 16 |
| Background Jobs | Celery 5 |
| Message Broker | Redis 7 (Pub/Sub + broker + result backend) |
| Real-time | WebSockets (FastAPI ↔ Browser via Redis Pub/Sub) |
| Monitoring | Celery Flower |
| Containerization | Docker + Docker Compose |

---

## Project Structure

```
async-doc-processor/
├── backend/
│   ├── app/
│   │   ├── core/
│   │   │   ├── config.py          # Pydantic settings
│   │   │   ├── database.py        # Async SQLAlchemy engine
│   │   │   └── redis_client.py    # Async/sync Redis clients
│   │   ├── models/
│   │   │   └── document.py        # SQLAlchemy ORM model
│   │   ├── schemas/
│   │   │   └── document.py        # Pydantic request/response schemas
│   │   ├── services/
│   │   │   └── document_service.py # Business logic layer
│   │   ├── routes/
│   │   │   └── documents.py       # FastAPI routes + WebSocket endpoints
│   │   ├── workers/
│   │   │   ├── celery_app.py      # Celery app configuration
│   │   │   └── document_worker.py # Processing task with pub/sub
│   │   └── main.py                # FastAPI app entrypoint
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env
│
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx         # Root layout
│   │   │   ├── page.tsx           # Redirect to dashboard
│   │   │   ├── upload/page.tsx    # Upload page
│   │   │   ├── dashboard/page.tsx # Dashboard with live updates
│   │   │   └── documents/[id]/    # Document detail page
│   │   ├── components/
│   │   │   ├── layout/Navbar.tsx
│   │   │   └── ui/
│   │   │       ├── Button.tsx
│   │   │       ├── Input.tsx
│   │   │       ├── StatusBadge.tsx
│   │   │       ├── ProgressBar.tsx
│   │   │       ├── UploadDropzone.tsx
│   │   │       ├── DocumentTable.tsx
│   │   │       └── LiveProgressTracker.tsx
│   │   ├── hooks/
│   │   │   ├── useDocuments.ts      # Data fetching hook
│   │   │   └── useProgressWebSocket.ts # WS connection hook
│   │   ├── lib/
│   │   │   ├── api.ts             # Axios API client
│   │   │   └── utils.ts           # Helpers + formatters
│   │   └── types/index.ts         # TypeScript types
│   ├── package.json
│   ├── Dockerfile
│   └── .env.local
│
├── docker-compose.yml
├── docker-compose.dev.yml
└── README.md
```

---

## Setup & Run Instructions

### Prerequisites

- Docker 24+ and Docker Compose v2
- (Optional for local dev) Node.js 20+, Python 3.12+

---

### Option 1: Docker Compose (Recommended — Production)

```bash
# 1. Clone and enter the project
git clone <repo-url>
cd async-doc-processor

# 2. Start all services
docker compose up --build

# 3. Services will be available at:
#    Frontend:  http://localhost:3000
#    Backend:   http://localhost:8000
#    API Docs:  http://localhost:8000/api/docs
#    Flower:    http://localhost:5555
```

Tear down:
```bash
docker compose down -v   # -v also removes volumes (clears DB + Redis)
```

---

### Option 2: Local Development (Hot Reload)

**Backend:**
```bash
cd backend

# Create virtualenv
python -m venv venv && source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start Postgres and Redis (via Docker)
docker run -d --name pg -e POSTGRES_DB=docprocessor -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16-alpine

docker run -d --name redis -p 6379:6379 redis:7-alpine

# Copy env and adjust if needed
cp .env.example .env
# Edit DATABASE_URL and REDIS_URL to use localhost instead of service names

# Start FastAPI
uvicorn app.main:app --reload --port 8000

# In a separate terminal, start Celery worker
celery -A app.workers.celery_app worker --loglevel=info --queues=documents
```

**Frontend:**
```bash
cd frontend
npm install

# Set env
cp .env.local.example .env.local

npm run dev
# → http://localhost:3000
```

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/documents/upload` | Upload 1+ documents (multipart) |
| `GET` | `/api/documents` | List with search, filter, sort, pagination |
| `GET` | `/api/documents/{id}` | Get single document |
| `PUT` | `/api/documents/{id}` | Update extracted data |
| `POST` | `/api/documents/{id}/finalize` | Finalize (lock) document |
| `POST` | `/api/documents/{id}/retry` | Retry failed job |
| `GET` | `/api/documents/export/json` | Export finalized as JSON |
| `GET` | `/api/documents/export/csv` | Export finalized as CSV |
| `WS` | `/api/documents/ws/progress/{id}` | Live progress for one doc |
| `WS` | `/api/documents/ws/progress` | Live progress for all docs |
| `GET` | `/api/health` | Health check |

---

## Processing Pipeline

Each document goes through these stages, each publishing a Redis Pub/Sub event:

```
Upload received
    │
    ▼
[queued] → job_queued (0%)
    │
    ▼
[processing] → job_started (5%)
    │
    ▼
[processing] → parsing_started (15% → 35%)
    │
    ▼
[processing] → parsing_completed (40%)
    │
    ▼
[processing] → extraction_started (45% → 85%)
    │
    ▼
[processing] → extraction_completed (90%)
    │
    ▼
[completed] → job_completed (100%)
    │
    ▼ (manual action)
[finalized] → immutable record
```

On failure: `[failed] → job_failed` — Retry available up to 3 times with exponential backoff.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql+asyncpg://...` | Async Postgres URL |
| `SYNC_DATABASE_URL` | `postgresql://...` | Sync Postgres URL (for Celery) |
| `REDIS_URL` | `redis://redis:6379/0` | Redis for app cache + pub/sub |
| `CELERY_BROKER_URL` | `redis://redis:6379/1` | Celery task broker |
| `CELERY_RESULT_BACKEND` | `redis://redis:6379/2` | Celery result store |
| `UPLOAD_DIR` | `/app/uploads` | File storage directory |
| `DEBUG` | `false` | Enable SQL logging |

### Frontend (`frontend/.env.local`)

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Backend API base URL |
| `NEXT_PUBLIC_WS_URL` | `ws://localhost:8000` | WebSocket base URL |

---

## Key Design Decisions

- **No sync processing in request cycle**: Upload handler saves the file, creates the DB record, and dispatches a Celery task — then immediately returns. All heavy work happens in the worker.
- **Redis dual-role**: Acts as Celery broker (DB 1), result backend (DB 2), and Pub/Sub message bus (DB 0) for real-time events.
- **WebSocket fan-out**: The FastAPI WS endpoint subscribes to the Redis channel and forwards matching events to the browser, so the worker never needs to know about HTTP clients.
- **Finalization immutability**: Once finalized, `PUT` and `retry` endpoints reject requests at the service layer — enforced in DB and API.
- **Async SQLAlchemy**: FastAPI uses `asyncpg` + async sessions. Celery workers use a separate sync engine since Celery's task execution is synchronous.
