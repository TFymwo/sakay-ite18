# Sakay backend submission

Sakay is an ITE 18 motorcycle ride booking application. This folder contains the standalone NestJS API, PostgreSQL schema, migrations, Swagger interface, revised project document, and demonstration script.

- [Final project report (PDF)](docs/ITE18_Dagdag_Exaure_Backend_FINAL.pdf)
- [Swagger export (OpenAPI JSON)](docs/openapi.json)
- [Test evidence and reproduction](docs/VERIFICATION.md)
- [Deployment and backup instructions](DEPLOYMENT.md)
- [Revised backend project notes](docs/REVISED-BACKEND-DOCUMENTATION.md)
- [Prisma schema](prisma/schema.prisma)
- [Instructor demonstration script](docs/smoke.mjs)

## Run locally

Install Node.js 22 or newer and ensure Docker is running. In this folder:

```powershell
Copy-Item .env.example .env
```

Set a random JWT secret and a unique administrator password in .env. The local PostgreSQL connection is already configured to match Compose. Then run:

```powershell
docker compose up -d
npm ci
npm run db:migrate
npm run db:seed
npm run build
npm start
```

Open http://127.0.0.1:4000/api/docs to use Swagger. Start each frontend separately with npm install and npm run dev. In the workspace, the maintained clients are in sakay/sakay/mobile and sakay/sakay/website. For example, run the mobile app on port 3000 and the website with npm run dev -- --port 3001. Both use the same server proxy and default to http://127.0.0.1:4000/api. Set SAKAY_API_URL in a frontend's environment if the backend runs elsewhere. Browser location permission is needed to go online as a driver.

## Reviewer demonstration

1. Open the frontend and submit an application with three synthetic documents. Use PDF, JPEG or PNG, with at most 5 MB per file.
2. In Swagger, invoke POST /api/auth/login with identifier set to ADMIN_EMAIL, password set to ADMIN_PASSWORD, and role set to admin. Paste the token into Swagger's Authorize dialog.
3. List pending applications with GET /api/admin/applications. Use a document ID with GET /api/verification/documents/{id} to download the file.
4. Invoke POST /api/admin/applications/{id}/review with decision set to approved, or use rejected with reasonCode and details. The driver verification page refreshes its status.
5. For a separate demonstration account, run npm test. It creates synthetic records in the configured local database and checks the application review and ride workflows. The fare step requires the configured routing service.

Keep .env private. ADMIN_EMAIL and ADMIN_PASSWORD provision the account only on first startup. Changing those variables does not reset an existing account's password. Use synthetic credentials and documents for the demo.

