<div align="center">

<img src="./public/images/prowider-emblem.png" alt="Prowider 3D Emblem" width="110" />

# Prowider

**Enterprise Lead Generation, ACID Allocation & Real-Time Distribution Platform**

[![Next.js 15](https://img.shields.io/badge/Next.js_15-App_Router-0F172A?style=for-the-badge&logo=nextdotjs&logoColor=38BDF8)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-0F172A?style=for-the-badge&logo=typescript&logoColor=3B82F6)](https://www.typescriptlang.org/)
[![MongoDB Atlas](https://img.shields.io/badge/MongoDB_Atlas-ACID_Tx-0F172A?style=for-the-badge&logo=mongodb&logoColor=22C55E)](https://www.mongodb.com/atlas)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-Live_%2B_AutoSync-0F172A?style=for-the-badge&logo=socketdotio&logoColor=FFFFFF)](https://socket.io/)
[![Vercel](https://img.shields.io/badge/Vercel-Serverless_Ready-0F172A?style=for-the-badge&logo=vercel&logoColor=FFFFFF)](https://vercel.com/)

<br />

<img src="./docs/assets/prowider-hero-3d.svg" alt="Prowider 3D Animated Lead Distribution Architecture" width="100%" />

</div>

---

## Core Architecture Pillars

<table>
  <tr>
    <td align="center" width="25%">
      <img src="./docs/assets/icon-3d-engine.svg" width="52" alt="3-Provider Engine" /><br />
      <b>3-Provider Engine</b><br />
      <sub>Mandatory locks + persistent MongoDB round-robin rotation across eligible specialists.</sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/assets/icon-3d-acid.svg" width="52" alt="ACID Transactions" /><br />
      <b>ACID Transactions</b><br />
      <sub>Multi-document snapshot transactions with atomic quota reservation (max 10/month).</sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/assets/icon-3d-security.svg" width="52" alt="Security & Webhooks" /><br />
      <b>HMAC &amp; Auth Guard</b><br />
      <sub>Timing-safe SHA-256 webhook verification, idempotency keys &amp; HTTP-only admin JWTs.</sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/assets/icon-3d-realtime.svg" width="52" alt="Live Admin Sync" /><br />
      <b>Live Admin Sync</b><br />
      <sub>Authenticated Socket.IO on Node/local + automatic 15s Serverless Auto-Sync on Vercel.</sub>
    </td>
  </tr>
</table>

---

## ACID Distribution & Quota Flow

<div align="center">
  <img src="./docs/assets/transaction-flow-3d.svg" alt="Atomic MongoDB Transaction Pipeline" width="100%" />
</div>

| Service Rule | Mandatory | Rotating Pool | Output Guarantee |
| :--- | :--- | :--- | :--- |
| **Service 1** | `P1` | `P2`, `P3`, `P4` (pick 2) | **Exact 3 providers** (`P1+P2+P3` -> `P1+P3+P4` -> `P1+P4+P2`) |
| **Service 2** | `P5` | `P6`, `P7`, `P8` (pick 2) | **Exact 3 providers** (`P5+P6+P7` -> `P5+P7+P8` -> `P5+P8+P6`) |
| **Service 3** | `P1`, `P4` | `P2`, `P3`, `P5`–`P8` (pick 1) | **Exact 3 providers** (`P1+P4+P2` -> `P1+P4+P3` -> `P1+P4+P5`) |
| **Custom Services** | Configurable | Dynamic active pool | Fair deterministic rotation up to 3 providers |

> **Duplicate Guard:** Compound unique MongoDB index on `{ normalizedMobile, serviceId }` blocks duplicate submissions for the same service while allowing requests across different services.

---

## Quick Start

```bash
# 1. Install dependencies & configure .env.local
npm install
cp .env.example .env.local

# 2. Optional: start local MongoDB replica set (skip if using MongoDB Atlas URI)
npm run db:local-rs

# 3. Seed admin, 3 services, 8 providers, rules & rotation states (idempotent)
npm run seed

# 4. Launch Next.js + Socket.IO server
npm run dev
```

| Surface | Route | Purpose |
| :--- | :--- | :--- |
| **Public Portal** | `/` | Service showcase, allocation guarantees & routing overview |
| **Customer Enquiry** | `/request-service` | Registration-free enquiry form + expandable live request tracker |
| **Admin Console** | `/admin/login` | Protected dashboard, CRUD, allocations, webhooks & `/admin/test-tools` |
| **Health Endpoint** | `/api/health` | Verifies MongoDB Atlas connection, replica-set ACID mode & runtime |

---

## Deploy to Vercel + MongoDB Atlas

1. **MongoDB Atlas:** Allow **`0.0.0.0/0`** under **Security -> Network Access** and use your replica-set `MONGODB_URI`.
2. **Vercel Env Vars:** Add `MONGODB_URI`, `JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `ADMIN_SEED_NAME`, `AUTO_SEED_ON_EMPTY=true`, `ALLOW_STANDALONE_FALLBACK=false`, `ENABLE_TEST_TOOLS=true`. *(Vercel domain & `NEXT_PUBLIC_SOCKET_ENABLED=false` are auto-configured in `next.config.ts`.)*
3. **Verify:** Visit `https://<your-app>.vercel.app/api/health` (`replicaSetTransactions: true`).
4. **Full WebSockets Option:** Deploy `npm run build` + `npm start` (`server.ts`) on Render / Railway.

---

## Technical Reference

<details>
<summary><b>13 MongoDB Models &amp; Project Structure</b></summary>

- **Models (`src/models/`):** `Admin`, `Service`, `Provider`, `Lead`, `LeadAssignment`, `AllocationRule`, `RotationState`, `Subscription`, `Payment`, `PaymentEvent`, `Notification`, `AuditLog`, `SystemSetting`
- **Core Services (`src/services/`):** `allocation.service.ts`, `lead.service.ts`, `provider.service.ts`, `service.service.ts`, `payment.service.ts`, `notification.service.ts`, `dashboard.service.ts`, `seed.service.ts`, `audit.service.ts`
- **Infrastructure (`src/lib/`):** `mongodb.ts` (ACID transaction runner & Atlas pool cache), `jwt.ts` / `auth.ts` (HTTP-only cookies + Edge verification), `socket.ts`, `validators.ts`, `rate-limit.ts`

</details>

<details>
<summary><b>REST API Endpoints</b></summary>

- **Public:** `GET /api/services` • `POST /api/leads` • `GET /api/leads` • `GET /api/leads/:ref` • `GET /api/health`
- **Auth:** `POST /api/admin/login` • `POST /api/admin/logout` • `GET /api/admin/me`
- **Admin CRUD & Engine:** `/api/admin/services` • `/api/admin/providers` • `/api/admin/leads` • `POST /api/admin/leads/:id/allocate` • `POST /api/admin/leads/:id/retry-allocation` • `GET /api/admin/allocations` • `/api/admin/settings`
- **Telemetry, Billing & Recovery:** `/api/admin/dashboard/(stats|charts|recent-activity)` • `POST /api/subscribe` • `POST /api/webhook/payment-success` • `/api/admin/subscriptions` • `/api/admin/payments` • `/api/admin/notifications` • `/api/admin/test-tools/*`

</details>

<details>
<summary><b>Verification &amp; Concurrency Testing</b></summary>

```bash
npm run lint        # ESLint verification
npx tsc --noEmit    # Strict TypeScript check
npm test            # Vitest integration, 20x concurrency & HMAC webhook suites
```

</details>
