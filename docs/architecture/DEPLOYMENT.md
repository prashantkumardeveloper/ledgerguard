# LedgerGuard Deployment & Vercel Architecture Guide

## Architecture Separation

LedgerGuard separates its frontend and backend so each tier scales independently without code changes:

- **Frontend (`frontend/`)**: Next.js 15 (App Router, TypeScript, Tailwind CSS) configured with `output: "standalone"` and environment-driven API routing via `NEXT_PUBLIC_API_URL`.
- **Backend (`backend/`)**: Python FastAPI + SQLAlchemy 2.0 + Alembic + LightGBM/SHAP + NetworkX + ReportLab PDF generation, configured via `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET_KEY`, and `CORS_ORIGINS`.

## Deploying Frontend to Vercel

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `frontend`.
3. Configure Environment Variables:
   - `NEXT_PUBLIC_API_URL=https://your-backend-host.example.com/api/v1`
   - `NEXT_PUBLIC_APP_NAME=LedgerGuard`
   - `NEXT_PUBLIC_APP_TAGLINE=Smarter Transaction Monitoring. Faster Financial Investigations.`
4. Build Command: `npm run build` (auto-detected).

## Deploying Backend + PostgreSQL + Redis

1. Provision managed **PostgreSQL 16** (Neon, Supabase, RDS, or Render Postgres) and **Redis 7** (Upstash or managed Redis).
2. Set Backend Environment Variables:
   - `APP_ENV=production`
   - `DEBUG=false`
   - `DATABASE_URL=postgresql+psycopg://<user>:<password>@<host>:5432/<dbname>`
   - `REDIS_URL=redis://<host>:6379/0`
   - `JWT_SECRET_KEY=<64-char-cryptographic-random-secret>`
   - `CORS_ORIGINS=https://your-vercel-app.vercel.app`
   - `SEED_DEMO_DATA=false` (or `true` for staging/demo environments)
3. Run migrations:
   ```bash
   cd backend
   alembic upgrade head
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

## Local Full-Stack Docker Compose

```bash
docker compose up --build
```
- Frontend: http://localhost:3000
- Backend API & Swagger: http://localhost:8000/docs

---
Designed & Developed by Prashant Kumar | developer.prashant.kumar@gmail.com | +91 8102985206
