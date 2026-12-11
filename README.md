# Sakay

Sakay is a motorcycle ride-hailing application built for ITE 18. This repository contains the passenger and driver web clients, a second mobile-layout client, and a NestJS REST API backed by PostgreSQL and Prisma.

## Project structure

| Folder | Purpose |
| --- | --- |
| `backend/` | NestJS API, Prisma schema and migrations, Swagger documentation, reviewer account setup, and backend smoke test |
| `sakay/sakay/website/` | Main integrated Nuxt website for passengers and drivers |
| `sakay/sakay/mobile/` | Integrated Nuxt mobile-layout client for passengers and drivers |
| `backend/docs/` | Revised backend report, OpenAPI export, and verification notes |
| `deployment/` | Instructor demo support and verification scripts |

The outer `sakay/mobile/` directory is an earlier duplicate and is not the maintained mobile client. Use `sakay/sakay/mobile/`.

## Requirements

- Git
- Node.js 22 or newer (npm is included with Node.js)
- Docker Desktop, or PostgreSQL 16 available locally
- A modern browser; location permission is needed when a driver goes online
- Internet access for npm package installation, map/geocoding lookups, and route/fare estimates

The instructions below use PowerShell on Windows. The frontend and backend can also be run from a terminal on macOS or Linux with equivalent commands.

## First-time setup

Clone the repository and open its root folder:

```powershell
git clone https://github.com/TFymwo/sakay-ite18.git sakay
cd sakay
```

### 1. Configure the backend

Create a private local environment file and generate a strong JWT secret:

```powershell
Copy-Item backend/.env.example backend/.env
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

Edit `backend/.env`. Replace `JWT_SECRET` with the generated value and set a unique reviewer email and password (at least 12 characters). The example file uses a local development database at `localhost:55432`; do not reuse its sample password outside a local machine. The `.env` file is ignored by Git.

### 2. Start PostgreSQL

With Docker Desktop running:

```powershell
Set-Location backend
docker compose up -d
```

This starts PostgreSQL 16 on `127.0.0.1:55432` and stores its data in a Docker volume. The provided Compose credentials are for local development only. To use a separately installed PostgreSQL server, create a database and update `DATABASE_URL` in `backend/.env` instead.

### 3. Install, migrate, and start the backend

In the same `backend` terminal:

```powershell
npm ci
npm run db:migrate
npm run db:seed
npm run build
npm start
```

Leave this terminal running. The seed command inserts the motorcycle model lookup values and is safe to rerun. The backend creates the reviewer/admin account from `ADMIN_EMAIL` and `ADMIN_PASSWORD` on first startup; changing those values later does not reset an existing account password.

Check that `http://127.0.0.1:4000/api/health` returns `{"status":"ok"}`. Open `http://127.0.0.1:4000/api/docs` for Swagger. Admin driver-application review is performed through the documented admin API in Swagger; the current clients do not include a separate admin dashboard.

### 4. Install and run the clients

Open two more terminals from the repository root.

Main website:

```powershell
Set-Location sakay/sakay/website
npm ci
npm run dev -- --host 0.0.0.0 --port 3001
```

Mobile-layout client:

```powershell
Set-Location sakay/sakay/mobile
npm ci
npm run dev -- --host 0.0.0.0 --port 3000
```

Visit `http://localhost:3001` for the website or `http://localhost:3000` for the mobile-layout client. Both clients proxy API requests to `http://127.0.0.1:4000/api` by default. Use separate browser sessions or profiles to try passenger and driver accounts. Allow location access for driver availability. On one laptop these defaults require no frontend environment file.

## Core flows

- **Passenger:** register/sign in, choose pickup and destination, request a ride, follow its status, confirm payment, and submit feedback.
- **Driver:** register/sign in, submit vehicle details and the required license, motorcycle registration, and clearance files, wait for admin review, go online after approval, accept a request, and update the ride status.
- **Reviewer/admin:** sign in through `POST /api/auth/login` in Swagger with `role: "admin"`, the configured `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. Use the returned bearer token with Swagger's **Authorize** button, then review applications under `/api/admin/applications`.

See [`backend/README.md`](backend/README.md) for backend details, [`backend/docs/REVISED-BACKEND-DOCUMENTATION.md`](backend/docs/REVISED-BACKEND-DOCUMENTATION.md) for the instructor POIs, and [`backend/docs/VERIFICATION.md`](backend/docs/VERIFICATION.md) for verification instructions.

## Smoke test

`npm test` in `backend/` exercises the running API and creates synthetic user, vehicle, application, ride, and catalog records. It also deactivates one synthetic test account. Run it only against a local database reserved for testing, never against a shared, instructor, or production database. Start the API first; the test uses its configured API URL and requires the routing service to be reachable for fare estimates.

```powershell
Set-Location backend
npm test
```

For an isolated test database, point `DATABASE_URL` in a separate local env file or test shell at that database before starting the API and test. The optional scheduled-expiry scenario requires the database name to end in `_test` and `SMOKE_DATABASE_EXPIRY=1`. See the verification guide before enabling it.

## Useful commands

From `backend/`:

| Command | Purpose |
| --- | --- |
| `docker compose up -d` | Start the local PostgreSQL service |
| `docker compose down` | Stop PostgreSQL and keep its data volume |
| `npm run db:migrate` | Apply committed Prisma migrations |
| `npm run db:seed` | Seed motorcycle model lookup values |
| `npm run build` | Compile the API |
| `npm start` | Run the compiled API |
| `npm test` | Run API smoke checks (writes test data; see warning above) |

## Configuration reference

Backend settings are in the ignored `backend/.env` file. Start with the tracked [`backend/.env.example`](backend/.env.example).

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Private signing secret; use a random value of at least 32 characters |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First-start reviewer/admin account |
| `PORT` | API port (default `4000`) |
| `FRONTEND_ORIGINS` | Comma-separated allowed browser origins (defaults to ports 3000 and 3001) |
| `ROUTING_URL` | Routing service used for fare estimates |
| `REQUEST_TIMEOUT_SECONDS` | Ride request expiry duration |

If a frontend is opened from another device, `localhost` refers to that device. Configure its Nuxt server proxy `SAKAY_API_URL` to the backend's reachable address, bind the API to an appropriate network interface, and update `FRONTEND_ORIGINS` to the exact frontend origin. Only do this on a trusted network and do not expose the development database publicly.

## Security and data notes

- Never commit `.env` files, production credentials, real driver documents, database dumps, or uploaded files.
- Use invented accounts and synthetic documents for demonstrations.
- Driver evidence is private and access-controlled. Keep local database volumes and backups on trusted storage.
- `docker compose down` keeps local data. To permanently erase the local database and its records, use `docker compose down -v` from `backend/`.
- The temporary instructor preview is not a durable hosting service. Use a maintained host and managed database for a permanent deployment; see [`backend/DEPLOYMENT.md`](backend/DEPLOYMENT.md).
