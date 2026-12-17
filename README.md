<div align="center">

![LedgerGuard Banner](docs/assets/banner.svg)

# LedgerGuard

### *"Smarter Transaction Monitoring. Faster Financial Investigations."*

[![Next.js](https://img.shields.io/badge/Next.js-15_App_Router-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![LightGBM](https://img.shields.io/badge/LightGBM_%2B_SHAP-Explainable_AI-2563EB?style=flat-square)](https://lightgbm.readthedocs.io/)
[![NetworkX](https://img.shields.io/badge/NetworkX_%2B_React_Flow-Graph_Intelligence-0EA5E9?style=flat-square)](https://networkx.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)

</div>

---

## Project Introduction

**LedgerGuard** is an enterprise-grade Anti-Money Laundering (AML) and fraud transaction monitoring platform designed for fintech companies, payment service providers, NBFCs, and cooperative banks.

Compliance operations teams frequently struggle with high alert volumes, fragmented customer-beneficiary visibility, opaque black-box risk scores, and manual evidence gathering. LedgerGuard unifies real-time transaction ingestion, deterministic maker-checker AML rules, explainable machine learning scoring, NetworkX entity relationship intelligence, and structured case management into one cohesive platform.

> **Synthetic Data Notice**: All customers, accounts, devices, counterparties, and transactions seeded or simulated in LedgerGuard are **100% synthetic demonstration data**. No real banking or personal financial data is used or stored.

---

## Problem Statement & Solution Overview

| Compliance Challenge | How LedgerGuard Solves It |
| --- | --- |
| **Alert Fatigue & Unranked Queues** | Combines LightGBM risk scoring (0–100) with rule severity boosts to rank alerts by priority and SLA urgency. |
| **Black-Box Risk Decisions** | Computes SHAP feature attributions and human-readable reason codes (`RC_STRUCTURING_BAND`, `RC_SHARED_DEVICE_RING`, etc.) for every transaction. |
| **Hidden Mule & Fraud Rings** | Builds an entity relationship graph across Customers, Accounts, Devices, Transactions, and Beneficiaries using NetworkX + React Flow. |
| **Slow Manual Case Reporting** | Automatically groups high-risk alerts into Cases, tracks SLA timers, generates fact-grounded draft narratives, and exports downloadable PDF Evidence Packs. |
| **Uncontrolled Rule Edits** | Implements versioned AML rules, synthetic backtesting before rollout, and a maker-checker approval queue. |

---

## Key Features

- **Executive Dashboard & Deep Analytics**: Live database-driven KPIs, date/risk filtering, and 6 interactive Recharts visualizations (volume & alert telemetry, risk breakdown, fraud pattern distribution, case resolution trends, analyst workload, rule performance).
- **Transaction Monitoring & Ingestion**: Searchable, sortable TanStack Table, transaction detail telemetry with SHAP bars, manual ingestion with idempotency keys, and validated CSV bulk upload with duplicate detection.
- **AML Rule Management Engine**: 8 prebuilt AML rules (High-Value, Short-Window Burst, Unusual Velocity, New Beneficiary Large Transfer, Geographic Anomaly, Structuring Pattern, Repeated Failed Attempts, Unusual Account Activity), version history, synthetic rule testing, and maker-checker approval workflow.
- **Explainable AI Risk Scoring & Capacity Tuning**: LightGBM + SHAP classifier (with Scikit-learn GradientBoosting & transparent rule-based fallbacks) trained on synthetic AML benchmarks, plus Precision, Recall, F1, Confusion Matrix, ROC-AUC, PR-AUC, and a configurable **Review-Budget Capacity Slider**.
- **Interactive Entity Relationship Graph**: NetworkX connected-component analysis & mule network detection rendered in React Flow with clickable entity detail inspection.
- **Case Management Workbench & Evidence Pack PDF**: Alert grouping, analyst assignment/reassignment, notes, evidence attachments, disposition/escalation workflow, SLA countdowns, strictly fact-grounded AI draft narrative, and downloadable ReportLab PDF Evidence Packs.
- **Synthetic Transaction Simulator**: One-click generation of 100 / 500 / 1,000 / custom synthetic transactions planting 6 distinct AML typologies, plus demo reset and monitoring sweep controls.
- **SLA Governance & Immutable Audit Trail**: Supervisor SLA dashboard, configurable SLA target/escalation policies, and append-only audit logs with RBAC enforcement (`Admin`, `Supervisor`, `Analyst`).
- **Real-Time Event Streaming**: Redis Streams (`XADD`) with automatic in-memory async fallback pushing live updates to connected dashboards via Server-Sent Events (SSE).

---

## System Architecture

![LedgerGuard System Architecture](docs/assets/architecture-diagram.svg)

### Real-Time Transaction Processing Pipeline

![LedgerGuard Processing Pipeline](docs/assets/workflow-diagram.svg)

---

## Application Screenshots

> Captured directly from the running LedgerGuard application (`uvicorn` + Next.js production build).

### Landing Page
![LedgerGuard Landing Page](docs/assets/landing-page.png)

### Executive AML Dashboard
![Executive AML Dashboard](docs/assets/executive-dashboard.png)

### Entity Relationship Intelligence (NetworkX + React Flow)
![Entity Relationship Graph](docs/assets/entity-graph.png)

### Case Management Workbench
![Case Workbench](docs/assets/case-workbench.png)

### AI/ML Model Performance & Review-Budget Tuning
![Model Performance](docs/assets/model-performance.png)

### Synthetic Transaction Simulator
![Synthetic Transaction Simulator](docs/assets/simulator.png)

---

## AI/ML & Entity Graph Methodology

### 1. Feature Engineering & Explainable Risk Scoring
For every ingested or simulated transaction, `backend/app/services/feature_service.py` extracts 16 behavioral, velocity, geographic, and graph features from persisted database records (with optional Redis caching):
- Monetary & baseline deviation (`amount`, `log_amount`, `amount_vs_avg_ratio`, `is_near_structuring_threshold`)
- Rolling time-window velocity (`txn_count_1h`, `txn_count_24h`, `amount_sum_24h`, `failed_txn_count_24h`)
- Customer & counterparty risk (`account_age_days`, `is_new_beneficiary`, `beneficiary_risk_rating`, `prior_suspicious_count`)
- Geographic & network exposure (`geo_country_mismatch`, `is_high_risk_country`, `shared_device_accounts`, `shared_beneficiary_customers`)

`ml/pipeline.py` trains a **LightGBM** binary classifier (with automatic Scikit-learn `GradientBoostingClassifier` and transparent rule-weighted fallbacks) exclusively on a synthetic labelled AML benchmark (`generate_synthetic_training_dataset`). **SHAP `TreeExplainer`** attributes each prediction into top contributing factors and reason codes, mapped onto 0–100 risk tiers:
- **Low**: `0–29`
- **Medium**: `30–59`
- **High**: `60–79`
- **Critical**: `80–100`

### 2. NetworkX Entity Graph & Mule Network Detection
`backend/app/services/entity_graph.py` persists `entity_links` (`Customer -> Account -> Device -> Transaction -> Counterparty`) and constructs an undirected NetworkX graph to compute:
- Connected components (`nx.connected_components`)
- Ego neighborhoods (`nx.ego_graph`) for case-scoped investigations
- Potential **mule account networks** where multiple customers/accounts share device fingerprints or high-risk beneficiaries alongside suspicious edges

---

## Database Architecture

LedgerGuard uses normalized SQLAlchemy 2.0 models (`backend/app/models/entities.py`) and Alembic migrations (`backend/alembic/`) targeting **PostgreSQL 16** (with portable SQLite fallback for zero-dependency local evaluation):

- **Identity & RBAC**: `roles`, `users`
- **Banking Entities**: `customers`, `accounts`, `counterparties`, `devices`, `transactions`
- **Rules & Governance**: `rules`, `rule_versions`, `rule_approvals`, `sla_policies`
- **Surveillance & Investigations**: `alerts`, `cases`, `case_alerts`, `case_events`, `dispositions`, `evidence`
- **Intelligence & Compliance**: `entity_links`, `feature_snapshots`, `model_versions`, `audit_logs`, `support_inquiries`

---

## API Overview

Interactive Swagger documentation is available at `http://localhost:8000/docs` when running the backend.

| Module | Base Path | Key Capabilities |
| --- | --- | --- |
| Auth | `/api/v1/auth` | Login, Register, Me, Logout, Forgot/Reset/Change Password (JWT) |
| Users | `/api/v1/users` | Admin user provisioning, role updates, investigator listing |
| Transactions | `/api/v1/transactions` | Paginated listing, search/sort/filter, manual ingest with idempotency, CSV bulk import |
| Customers | `/api/v1/customers` | Customer profile, linked accounts, transaction & case history |
| Rules | `/api/v1/rules` | Rule CRUD, enable/disable, version history, synthetic backtesting, maker-checker approvals |
| Alerts | `/api/v1/alerts` | Ranked alert queue, SLA countdown, assign/reassign, escalate, dispositions, notes |
| Cases | `/api/v1/cases` | Case workbench, notes, evidence, dispositions, AI draft narrative, PDF Evidence Pack download |
| Entities | `/api/v1/entities` | NetworkX + React Flow graph nodes/edges & mule network alerts |
| Analytics | `/api/v1/analytics` | Executive KPIs, 6 chart datasets, SLA supervisor dashboard, SLA policy edits |
| Simulator | `/api/v1/simulator` | Generate 100/500/1000/custom txns, run monitoring sweep, reset demo data, pattern summary |
| Models | `/api/v1/models` | Precision/Recall/F1/ROC-AUC/PR-AUC, confusion matrix, review-budget slider, retrain |
| Audit | `/api/v1/audit` | Append-only audit log query (Admin/Supervisor) |
| Support & Events | `/api/v1/support`, `/api/v1/events` | Public support inquiry form & SSE live event stream |

---

## Getting Started

### Option 1: Docker Compose (PostgreSQL + Redis + Backend + Frontend)

```bash
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend Swagger Docs: `http://localhost:8000/docs`

### Option 2: Local Development Setup

#### 1. Environment Files
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```
For PostgreSQL, set `DATABASE_URL=postgresql+psycopg://ledgerguard:ledgerguard_dev@localhost:5432/ledgerguard` in `backend/.env`. If omitted in local development, LedgerGuard uses a local SQLite database (`backend/ledgerguard.db`) automatically.

#### 2. Backend Setup (Python 3.12)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### 3. Frontend Setup (Node.js 20+)
```bash
cd frontend
npm install
npm run dev
```

---

## Demo Credentials & Roles

When `SEED_DEMO_DATA=true` (enabled by default in development), LedgerGuard seeds three synthetic demo accounts with one-click selectors on `/login`:

| Role | Email | Demo Password | Key Capabilities |
| --- | --- | --- | --- |
| **Admin** | `admin@ledgerguard.demo` | `Admin@LG2026!` | Full platform access, user management, rule config, ML retraining, audit logs, settings |
| **Supervisor** | `supervisor@ledgerguard.demo` | `Supervisor@LG2026!` | View all alerts/cases, assign/reassign investigators, approve rule changes, monitor SLAs |
| **Analyst** | `analyst@ledgerguard.demo` | `Analyst@LG2026!` | Investigate alerts & cases, add notes & evidence, update dispositions, export PDF packs |

> In production deployments, set `SEED_DEMO_DATA=false` and configure strong unique secrets via `JWT_SECRET_KEY`.

---

## Testing Instructions

### Backend Integration & Unit Tests (Pytest)
```bash
cd backend
pytest -v ../tests/backend
```

### Frontend Typecheck, Lint & Component Tests (Vitest)
```bash
cd frontend
npx tsc --noEmit
npm run lint
npm run test
npm run build
```

### End-to-End Tests (Playwright)
With backend (`127.0.0.1:8000`) and frontend (`127.0.0.1:3000`) running (or via `scripts/run_e2e_and_screenshots.ps1`):
```bash
cd frontend
npx playwright test
```

---

## Security & Vercel Deployment Architecture

- **Vercel-Ready Decoupling**: `frontend/` communicates exclusively with `NEXT_PUBLIC_API_URL` via a centralized API client (`frontend/src/lib/api.ts`). No localhost URLs are hardcoded in production application logic. See [DEPLOYMENT.md](docs/architecture/DEPLOYMENT.md).
- **RBAC & Audit Integrity**: Every protected endpoint enforces JWT validation and role checks (`Admin`, `Supervisor`, `Analyst`), and audit logs are strictly append-only with no update or delete routes.
- **No Committed Secrets**: `.env` files, database binaries, and build artifacts are excluded via `.gitignore`.

---

## Future Improvements

- External sanctions & PEP watchlist screening integration (OFAC / UN / EU feeds).
- Asynchronous Celery/Dramatiq worker pool for multi-million transaction batch backtesting.
- Graph Neural Network (GNN) embeddings alongside NetworkX heuristic mule detection.

---

## Developer Contact

**Designed & Developed by Prashant Kumar**

- **Email**: [developer.prashant.kumar@gmail.com](mailto:developer.prashant.kumar@gmail.com)
- **Mobile**: [+91 8102985206](tel:+918102985206)

---

## License

This project is licensed under the [MIT License](LICENSE).
