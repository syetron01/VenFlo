# VenFlo — Deployment & Operations Guide

This document contains the complete production deployment architecture, live environment configurations, service credentials/URLs, and instructions for future updates, database migrations, and mobile releases for **VenFlo**.

---

## 🌐 Live System URLs & Directory

| Component | Platform | Deployment URL / Connection | Details |
|---|---|---|---|
| **Database** | **Supabase** | `aws-0-ap-northeast-1.pooler.supabase.com:6543` | PostgreSQL 15+ with **PostGIS** extension |
| **Backend API** | **Render** | `https://venflo-backend.onrender.com` | FastAPI (Python) Server & Swagger Docs (`/docs`) |
| **Frontend Web** | **Vercel** | `https://venflo-web.vercel.app` | React + Vite Single Page Application |
| **Frontend Mobile** | **Expo / EAS** | `npx eas update --branch preview` | React Native + Expo Go OTA updates |

---

## 🛠️ Service Configurations

### 1. Database Layer (Supabase)
* **Provider**: Supabase (Hosted PostgreSQL)
* **Region**: Tokyo (`ap-northeast-1`)
* **Project Reference**: `gxzwggvveoijqhbmqmnu`
* **Extensions Enabled**: `postgis`, `uuid-ossp`
* **Connection String Format (IPv4 Pooler)**:
  ```env
  DATABASE_URL=postgresql://postgres.gxzwggvveoijqhbmqmnu:[YOUR-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=require
  ```
* **Notes**: Always use **Port 6543** with the `postgres.PROJECT_REF` username format for IPv4 pooler connectivity across all networks.

---

### 2. Backend Layer (Render)
* **Provider**: Render (Web Service)
* **Repository**: `syetron01/VenFlo`
* **Root Directory**: `backend`
* **Runtime**: Python 3
* **Build Command**: `pip install -r requirements.txt`
* **Start Command**: `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT`
* **Configured Environment Variables**:
  * `DATABASE_URL`: *(Supabase Pooler URI)*
  * `ENV`: `development` *(Allows dev-token logins for QA testing)*
  * `DEBUG`: `true`
  * `JWT_SECRET`: `venflo-production-jwt-secret-2026`
  * `GEMINI_API_KEY`: *(Configured in Render settings)*
* **CORS Configuration**: Allowed origins include `http://localhost:5173`, `http://localhost:3000`, and regex `https://.*\.vercel\.app`.

---

### 3. Web Frontend Layer (Vercel)
* **Provider**: Vercel (Static SPA Deployment)
* **Repository**: `syetron01/VenFlo`
* **Root Directory**: `venflo-web`
* **Framework**: Vite
* **Build Command**: `npm run build`
* **Output Directory**: `dist`
* **Environment Variables**:
  * `VITE_API_URL`: `https://venflo-backend.onrender.com`
* **Routing**: Configured [`venflo-web/vercel.json`](file:///D:/Development/VenFlo/venflo-web/vercel.json) for HTML5 SPA History API routing (`index.html` fallback).
**Deployed Link**: `https://venflo.vercel.app/`

---

### 4. Mobile Frontend Layer (Expo / EAS)
* **Provider**: Expo Application Services (EAS)
* **Directory**: `venflo-mobile`
* **Environment File**: [`venflo-mobile/.env`](file:///D:/Development/VenFlo/venflo-mobile/.env)
  ```env
  EXPO_PUBLIC_API_URL=https://venflo-backend.onrender.com
  ```
* **Build Config**: [`venflo-mobile/eas.json`](file:///D:/Development/VenFlo/venflo-mobile/eas.json) (Supports OTA updates & APK generation).

---

## 🔄 Future Updates & Maintenance Procedures

### A. Updating Database Schema / Running Migrations

When you create new features requiring database table or column changes:

1. Create a new SQL file in `backend/migrations/` using the sequential numbering format:
   ```text
   backend/migrations/015_your_feature_name.sql
   ```
2. Write your standard DDL statements (`CREATE TABLE`, `ALTER TABLE`, `CREATE INDEX`).
3. Run the bootstrap migration script against Supabase from your terminal:
   ```powershell
   cd backend
   .venv\Scripts\activate
   python init_db.py
   ```
   *The script automatically detects unapplied SQL files, applies them to Supabase, and updates `schema_migrations`.*

---

### B. Updating Backend Code (`backend/`)

1. Make your code edits in `backend/`.
2. Test locally or run pytest:
   ```powershell
   cd backend
   .venv\Scripts\pytest
   ```
3. Commit and push your changes to GitHub:
   ```powershell
   git add backend/
   git commit -m "feat: description of backend changes"
   git push origin main
   ```
4. **Render** will automatically detect the push to GitHub, build, and re-deploy your backend in ~2 minutes with zero downtime.

---

### C. Updating Web Frontend Code (`venflo-web/`)

1. Make your UI edits in `venflo-web/`.
2. Verify the build locally:
   ```powershell
   cd venflo-web
   npm run build
   ```
3. Commit and push to GitHub:
   ```powershell
   git add venflo-web/
   git commit -m "feat: description of UI updates"
   git push origin main
   ```
4. **Vercel** will automatically trigger a new build and update `https://venflo-web.vercel.app` in ~30 seconds.

---

### D. Updating Mobile App Code (`venflo-mobile/`)

Whenever you modify code in `venflo-mobile/`:

1. Open your terminal inside `venflo-mobile`:
   ```powershell
   cd venflo-mobile
   ```
2. Publish an Over-The-Air (OTA) update to the `preview` branch:
   ```powershell
   npx eas update --branch preview --message "Description of mobile update"
   ```
3. All QA members using **Expo Go** will automatically receive the updated code next time they open the app!

#### Optional: Building a Standalone Android APK file
If QA needs an `.apk` file to install on real devices without Expo Go:
```powershell
cd venflo-mobile
npx eas build -p android --profile preview
```

---

## 👥 QA & Team Testing Accounts

Demonstration accounts pre-seeded in the Supabase database for functional testing:

| Email | Role | Features Available |
|---|---|---|
| `planner@venflo.com` | **Event Planner** | Floor plan creation, AI capture, RA 9514 auditor, simulations, BFP PDF export |
| `free@venflo.com` | **Free Tier Planner** | Max 2 projects, manual asset placement |
| `admin@venflo.com` | **System Admin** | Rule management, asset library management, system logs |

---

> **Document Created**: September 2026  
> **Maintained By**: VenFlo Engineering Team (Dariel, Bryce, Han Song, Marc)
