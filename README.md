# Prowider — Enterprise Lead Generation, Management & Automatic Distribution Platform

Prowider is a full-stack enterprise SaaS platform built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Socket.IO**, and **MongoDB (Mongoose ODM)** that captures customer service enquiries and automatically distributes every valid lead to **exactly three verified service providers** using deterministic round-robin fairness, ACID multi-document transactions, and atomic monthly quota enforcement.

---

## Table of Contents

1. [Technology Stack](#technology-stack)
2. [Key Features](#key-features)
3. [System Architecture](#system-architecture)
4. [MongoDB Setup & Replica Set Requirement](#mongodb-setup--replica-set-requirement)
5. [Environment Variables](#environment-variables)
6. [Installation & Local Development](#installation--local-development)
7. [Seeding Initial Data](#seeding-initial-data)
8. [Lead Distribution Algorithm](#lead-distribution-algorithm)
9. [Concurrency & Transaction Safety](#concurrency-handling--transaction-safety)
10. [Payment Webhook Security](#payment-webhook-security)
11. [Database Schema](#database-schema)
12. [REST API Reference](#rest-api-reference)
13. [Testing](#testing)
14. [Deployment (Vercel + Render + MongoDB Atlas)](#deployment)

---

## Technology Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Framer Motion, Lucide React
- **Backend:** Next.js Route Handlers + Custom Node.js HTTP & Socket.IO Server (`server.ts`), Zod Validation, `jose` JWT + `bcryptjs`
- **Database:** MongoDB Atlas / MongoDB 8.x Replica Set via Mongoose ODM (single source of truth; no SQL/JSON/in-memory stores)
- **Real-Time:** Authenticated Socket.IO WebSockets (`lead:created`, `lead:allocated`, `lead:pending`, `provider:quota-updated`, `notification:sent`, `notification:failed`, `payment:successful`, `payment:failed`)
- **Testing:** Vitest integration & concurrency suites against a real MongoDB replica set

---

## Key Features

### Public Customer Application
- **Landing Showcase (`/`):** Dynamically displays active services from MongoDB without hardcoded business lists.
- **Customer Enquiry Form (`/request-service`):** Registration-free enquiry submission with live active service dropdown, mobile validation, and database-enforced duplicate checking (blocks same mobile + same service; permits same mobile across different services).
- **Enquiry Receipt (`/request-success`):** Displays reference ID, service requested, and current matching status.

### Protected Admin Panel (`/admin/*`)
- **Authentication (`/admin/login`):** HTTP-only cookie JWT authentication with `bcryptjs` password hashing and Edge + API middleware protection.
- **Operational Dashboard (`/admin/dashboard`):** Live KPI summary cards, date-range filtering, time-series and distribution charts, quota utilization meters, system health indicators, and real-time Socket.IO updates.
- **Service Management (`/admin/services`):** Create, edit, activate/deactivate, inspect providers/leads, and safely archive services with historical leads.
- **Provider Management (`/admin/providers`, `/admin/providers/[id]`):** Manage partners, offered services, monthly quota bars, subscription status, and per-provider assignment/subscription history.
- **Lead Management (`/admin/leads`, `/admin/leads/[id]`):** Search, filter, manually create leads, view step-by-step allocation timelines, retry pending allocations, or perform rule-checked manual 3-provider assignments/reassignments.
- **Allocations & Rotation (`/admin/allocations`):** Inspect persistent `RotationState` cursors, assignment types (`mandatory`, `rotating`, `manual`), and pending queue recovery.
- **Subscriptions & Payments (`/admin/subscriptions`, `/admin/payments`):** Initiate pending subscription renewals and inspect HMAC-verified webhook events.
- **Notifications (`/admin/notifications`):** Outbox-pattern notification tracking with safe retry (never creates duplicate lead assignments).
- **Testing Tools (`/admin/test-tools`):** Execute 1/10/20 simultaneous lead bursts, duplicate checks, inactive/quota-full edge cases, signed/tampered/duplicate webhooks, and recovery operations against live MongoDB records.
- **Configuration (`/admin/settings`):** Configure per-service `AllocationRule` strategies and global `SystemSetting` options.

---

## System Architecture

```text
src/
  app/
    page.tsx                     # Public landing page
    request-service/             # Public enquiry form
    request-success/             # Enquiry confirmation screen
    admin/
      login/                     # Admin login page
      (protected)/               # Auth-gated Admin Panel routes
        dashboard/ services/ providers/ leads/ allocations/
        subscriptions/ payments/ notifications/ test-tools/ settings/
    api/                         # REST API route handlers
  components/
    ui/                          # Reusable enterprise UI primitives
    layout/                      # Public headers & icon helpers
    admin/                       # AdminShell (sidebar, breadcrumbs, Socket.IO)
    charts/                      # Dashboard SVG/CSS analytics
    forms/                       # PublicEnquiryForm
  lib/
    mongodb.ts                   # Connection cache, topology check, ACID transaction runner
    auth.ts / jwt.ts             # Password hashing, HTTP-only cookie, Edge JWT verify
    socket.ts                    # Authenticated Socket.IO emitter
    validators.ts                # Zod schemas
    rate-limit.ts                # Sliding-window request rate limiter
  models/                        # 13 Mongoose schemas with strict compound unique indexes
  repositories/                  # Query abstraction for Services, Providers, Leads
  services/                      # Business logic (allocation, payment webhook, notifications, seed)
  middleware/                    # API auth guard & standardized error handling
  middleware.ts                  # Edge protection for /admin/* & /api/admin/*
server.ts                        # Unified Next.js + authenticated Socket.IO HTTP entrypoint
```

---

## MongoDB Setup & Replica Set Requirement

Prowider uses **MongoDB multi-document ACID transactions** (`snapshot` read concern, `majority` write concern) for lead allocation, quota reservation, rotation updates, and payment webhook settlements.

- **Production / Staging:** Use **MongoDB Atlas** (`mongodb+srv://...`), which provides replica-set transactions out of the box.
- **Local Development:** Standalone `mongod` does not support multi-document transactions. Use the included local single-node replica-set helper (`rs0` on port `27018`):

```bash
npm run db:local-rs
```

Keep that terminal running and configure `.env.local` with:
```env
MONGODB_URI=mongodb://127.0.0.1:27018/prowider?replicaSet=rs0
```

> **Note:** If you connect to a standalone MongoDB instance without `ALLOW_STANDALONE_FALLBACK=true`, Prowider explicitly raises `TRANSACTIONS_UNSUPPORTED` (`503`) rather than pretending writes are atomic.

---

## Environment Variables

Copy `.env.example` to `.env.local` and supply secure values:

| Variable | Description |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas or local replica set URI |
| `JWT_SECRET` | Secret (>= 16 chars; 64-char hex recommended) for admin JWTs |
| `PAYMENT_WEBHOOK_SECRET` | HMAC-SHA256 shared secret (>= 16 chars) for payment webhooks |
| `ADMIN_SEED_EMAIL` | Initial admin account email |
| `ADMIN_SEED_PASSWORD` | Initial admin account password |
| `ADMIN_SEED_NAME` | Initial admin display name |
| `NEXT_PUBLIC_APP_URL` | Base URL (e.g. `http://localhost:3000`) |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed origins for CORS & Socket.IO |
| `NEXT_PUBLIC_SOCKET_URL` | Optional external Socket.IO server URL for split Vercel + Render deployments |
| `ALLOW_STANDALONE_FALLBACK` | Keep `false` in production; `true` only for non-transactional local dev |
| `ENABLE_TEST_TOOLS` | `true` to enable `/api/admin/test-tools/*` endpoints |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional Nodemailer SMTP settings |

---

## Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start local MongoDB replica set (if not using MongoDB Atlas)
npm run db:local-rs

# 3. Seed initial admin, 3 services, 8 providers, allocation rules & rotation states
npm run seed

# 4. Start Next.js + Socket.IO server
npm run dev
```

Visit:
- Public Portal: `http://localhost:3000`
- Public Enquiry Form: `http://localhost:3000/request-service`
- Admin Login: `http://localhost:3000/admin/login`

---

## Seeding Initial Data

`npm run seed` executes `src/services/seed.service.ts` idempotently:
- Creates initial administrator from `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` if absent.
- Seeds `Service 1`, `Service 2`, `Service 3` (never overwrites admin edits on subsequent runs).
- Seeds `P1`–`P8` with monthly lead quota `10` and active initial subscriptions:
  - `P1`–`P4`: Service 1, Service 3
  - `P5`–`P8`: Service 2, Service 3
- Seeds initial `AllocationRule` and `RotationState` records per service.

---

## Lead Distribution Algorithm

Every valid enquiry must be allocated to **exactly 3 providers** (`REQUIRED_PROVIDERS_PER_LEAD = 3`):

- **Service 1 (`allocateService1Lead`):** Mandatory `[P1]` + **2** rotating from `[P2, P3, P4]` -> `(P1,P2,P3)`, `(P1,P3,P4)`, `(P1,P4,P2)`...
- **Service 2 (`allocateService2Lead`):** Mandatory `[P5]` + **2** rotating from `[P6, P7, P8]` -> `(P5,P6,P7)`, `(P5,P7,P8)`, `(P5,P8,P6)`...
- **Service 3 (`allocateService3Lead`):** Mandatory `[P1, P4]` + **1** rotating from `[P2, P3, P5, P6, P7, P8]` -> `(P1,P4,P2)`, `(P1,P4,P3)`, `(P1,P4,P5)`...
- **Custom Services (`allocateCustomServiceLead`):** Any admin-created Service 4+ dynamically selects up to 3 eligible providers via persistent round-robin rotation.

### Eligibility & Mandatory Failure Rules
Before assignment, `checkProviderEligibility` verifies:
1. Provider exists and is not archived/deleted.
2. Provider `isActive === true`.
3. Provider offers the requested service.
4. Provider subscription is `active` (and unexpired) when `requireActiveSubscription` is enabled.
5. `leadsReceivedThisMonth < monthlyLeadQuota`.
6. Provider is not already assigned to the lead.

If a **mandatory provider** is inactive, unsubscribed, or quota-exhausted (or fewer than 3 eligible providers exist):
- **No partial allocation is created.**
- **No mandatory provider is silently substituted.**
- The lead is saved as `Pending Allocation` with an explicit `pendingReason` for retry recovery.

---

## Concurrency & Transaction Safety

1. **Duplicate Enquiry Prevention:** Enforced at MongoDB level via unique compound index `{ normalizedMobile: 1, serviceId: 1 }` on `Lead`.
2. **Duplicate Assignment Prevention:** Enforced at MongoDB level via unique compound index `{ leadId: 1, providerId: 1 }` on `LeadAssignment`.
3. **ACID Multi-Document Transactions:** Quota increments, `LeadAssignment` creation, `RotationState` cursor/version advancement, `Lead` status transition, `Notification` outbox creation, and `AuditLog` persistence commit inside a single `session.withTransaction(...)` block.
4. **Atomic Quota Reservation:** Each provider update uses:
   ```ts
   Provider.findOneAndUpdate(
     { _id, isActive: true, isDeleted: false, $expr: { $lt: ["$leadsReceivedThisMonth", "$monthlyLeadQuota"] } },
     { $inc: { leadsReceivedThisMonth: 1 } }
   )
   ```
   guaranteeing a provider can never exceed their monthly quota of `10` even under simultaneous burst load.

---

## Payment Webhook Security

- **Signature Verification:** `POST /api/webhook/payment-success` verifies `x-prowider-signature` (`sha256=<hmac>`) against raw request body bytes using `crypto.timingSafeEqual`.
- **Idempotency:** `PaymentEvent.eventId` carries a unique index, and settled payments (`payment.status === "succeeded"`) reject subsequent replays with HTTP `409` so quotas are never reset more than once.
- **Audit Trail:** Invalid signatures (`401`), failed payments (`200`), amount mismatches (`422`), and duplicate events (`409`) are persisted in `PaymentEvent` and `AuditLog`.

---

## Database Schema

13 Mongoose models in `src/models/`:
`Admin`, `Service`, `Provider`, `Lead`, `LeadAssignment`, `AllocationRule`, `RotationState`, `Subscription`, `Payment`, `PaymentEvent`, `Notification`, `AuditLog`, `SystemSetting`.

---

## REST API Reference

### Authentication
- `POST /api/admin/login` — Authenticate admin and set HTTP-only JWT cookie
- `POST /api/admin/logout` — Clear session cookie
- `GET /api/admin/me` — Current authenticated admin profile

### Public Endpoints
- `GET /api/services` — List active services
- `POST /api/leads` — Submit enquiry and execute automatic distribution
- `GET /api/leads/:ref` — Fetch safe non-sensitive status by `leadCode`

### Protected Admin Endpoints
- `GET/POST /api/admin/services`, `GET/PATCH/DELETE /api/admin/services/:id`
- `GET/POST /api/admin/providers`, `GET/PATCH/DELETE /api/admin/providers/:id`
- `GET/POST /api/admin/leads`, `GET/PATCH /api/admin/leads/:id`
- `POST /api/admin/leads/:id/allocate` (rule-enforced manual assignment/reassignment)
- `POST /api/admin/leads/:id/retry-allocation`
- `GET /api/admin/allocations`
- `GET/PATCH /api/admin/settings`
- `GET /api/admin/dashboard/stats`, `/charts`, `/recent-activity`
- `POST /api/subscribe`, `GET /api/admin/subscriptions`, `GET /api/admin/payments`
- `POST /api/webhook/payment-success` (HMAC-verified webhook endpoint)
- `GET /api/admin/notifications`, `POST /api/admin/notifications/:id/retry`
- `POST /api/admin/test-tools/generate-lead`, `/generate-bulk-leads`, `/simulate-payment`, `/simulate-webhook`, `/toggle-provider`, `/retry-all`, `GET /api/admin/test-tools/provider-quotas`

---

## Testing

Run automated Vitest integration, concurrency, and webhook security suites (automatically spins up an ephemeral local MongoDB 8.x replica set unless `MONGODB_TEST_URI` is provided):

```bash
npm test
```

Interactive testing is also available in the UI at `/admin/test-tools`.

---

## Deployment

### Vercel Serverless + MongoDB Atlas (Recommended Quick Cloud Deploy)
1. Provision a **MongoDB Atlas** cluster (M0+ replica set for ACID transactions) and obtain `MONGODB_URI`.
2. Import the repository into **Vercel** (Next.js App Router auto-detected, `npm run build`).
3. Configure Environment Variables in Vercel:
   - `MONGODB_URI` (MongoDB Atlas connection string)
   - `JWT_SECRET` (strong 32+ char secret)
   - `PAYMENT_WEBHOOK_SECRET` (strong 32+ char secret)
   - `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `ADMIN_SEED_NAME`
   - `AUTO_SEED_ON_EMPTY=true` (seeds an empty database automatically on first request, or run `npm run seed` once locally against Atlas)
   - `NEXT_PUBLIC_APP_URL` and `CORS_ALLOWED_ORIGINS` (`https://your-project.vercel.app`)
   - `ALLOW_STANDALONE_FALLBACK=false`
   - `ENABLE_TEST_TOOLS=true` (if keeping `/admin/test-tools` active in production)
4. On Vercel builds without `NEXT_PUBLIC_SOCKET_URL`, Socket.IO client attempts are automatically disabled (zero `/socket.io` 404 console errors) and the Admin Dashboard runs in **Serverless Auto-Sync (15s)** polling mode.
5. Verify deployment health at `GET /api/health`.

### Unified Node.js Deployment (Render / Railway / Fly.io — Full WebSockets)
1. Provision a **MongoDB Atlas** cluster and obtain `MONGODB_URI`.
2. Deploy this repository as a Node.js web service with:
   - Build command: `npm install && npm run build`
   - Start command: `npm start` (runs `server.ts` hosting Next.js + APIs + Socket.IO on `PORT`)
3. Set all environment variables from `.env.example` and run `npm run seed` once (or set `AUTO_SEED_ON_EMPTY=true`).
