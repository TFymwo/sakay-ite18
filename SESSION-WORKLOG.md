# Sakay Session Work Log

This document records the project work completed in this session for the ITE 18 motorcycle ride-hailing application. It is intended as a handoff for the team and instructors. Never place private credentials, real driver documents, or authentication tokens in this file.

## Project review and scope

- Reviewed the existing Sakay folder and identified the maintained Nuxt clients, the legacy duplicate mobile folder, and the separate NestJS backend submission.
- Compared the project documentation with the instructor's points of improvement and the supplied ITE 18 backend brief.
- Identified the frontend needs that require API support, including account registration, passenger ride requests, driver onboarding, evidence uploads, driver availability and location, dispatch, trip progress, payment state, and feedback.
- Planned integration around a shared REST API and PostgreSQL data model.
- Explained that administrator review could be performed through backend authorization and Swagger without adding an admin screen to the existing frontend.

## Backend application and documentation

- Built and maintained a separate NestJS backend under `backend/`, using PostgreSQL and Prisma.
- Added authentication, account roles, motorcycle and motorcycle-model catalog handling, driver applications and document evidence, administrator application review, ride requests and status history, payment state, feedback, health checks, and Swagger/OpenAPI documentation.
- Implemented administrator provisioning through backend environment settings and application approval/rejection through protected admin API routes. The rejection workflow records a reason code and details.
- Added protected document retrieval and checks for file type, size, ownership, and role authorization.
- Added committed Prisma schema and migrations, a model seed script, Docker Compose configuration for local PostgreSQL, and backend build and run instructions.
- Revised the backend report to address the instructor points on driver eligibility, approval actors and mechanisms, rejection reasons, security implementation, administrator relationships in the ERD, motorcycle model normalization, REST architecture, and AI integration. The report states that review is human and that the course build has no AI document approval integration.
- Added Swagger documentation and an OpenAPI JSON export. Added a smoke-test script and recorded API verification evidence.
- Packaged the backend submission separately as `sakay-backend-submission.zip`.

## Frontend and live demo fixes

- Kept the existing passenger and driver clients as the frontend. No admin user interface was added.
- Fixed the driver profile's Documents count. The API now returns the submitted document records associated with the driver's selected/latest vehicle application, which allows the profile to show the three existing uploads without re-uploading them.
- Fixed driver availability handling for cases where browser geolocation is denied, unavailable, or times out. Errors are surfaced near the availability control, and the driver can select a location manually when the device cannot provide one.
- Positioned availability and ride-request error text below the related button or control across both maintained Nuxt clients.
- Built both frontend clients after the changes.
- Restarted the preview gateway and checked that the public dashboard, driver requests page, and API health endpoint returned successfully.
- Recorded earlier live demo flow evidence covering passenger booking, dispatch, ride progress, cash confirmation, feedback, driver document review, rejection and resubmission, approval, and Swagger admin access.

The live preview uses a temporary Cloudflare Quick Tunnel. Its URL can change when the tunnel restarts, and the preview depends on the host computer and its running services. It is not permanent hosting.

## Git repository and teammate setup

- Initialized a Git repository in the Sakay workspace and added a root `.gitignore` for environment files, dependencies, build output, local databases, uploads, and the older duplicate mobile project.
- Wrote the root README with required software, local database setup, environment configuration, migration and seed steps, backend and frontend run commands, role workflows, configuration details, and smoke-test precautions.
- Created a private GitHub repository at `https://github.com/TFymwo/sakay-ite18` and pushed the application source and documentation to its `main` branch.
- Verified the remote tree includes the README, backend source, website client, mobile-layout client, and package lock files. Verified `backend/.env` is excluded.
- Teammates need to be invited as collaborators to access the private repository. After invitation, they can clone it and follow the README.

## Revised PDF presentation

- Restyled `backend/docs/ITE18_Dagdag_Exaure_Backend_FINAL.pdf` to resemble the supplied midterm report.
- Matched the letter-size page, university letterhead image, centered cover layout, Times New Roman body text, Arial headings, compact table styling, and page footer treatment.
- Retained the revised technical content and labeled the cover as the final project documentation.
- Updated `backend/docs/build-report.py` and its letterhead asset so the PDF can be regenerated. Updated the PDF inside `sakay-backend-submission.zip` as well.
- Rendered and visually reviewed the revised 16-page PDF. Confirmed text extraction and that the updated PDF in the ZIP matches the standalone report.

## Local setup summary

The root README is the source of truth for teammate setup instructions. At a high level, a teammate should install Git, Node.js 22 or newer, and Docker Desktop (or PostgreSQL 16); clone the repository; copy `backend/.env.example` to `backend/.env`; set a local JWT secret and reviewer credentials; start PostgreSQL; run backend migrations and seed data; then start the website and mobile-layout client from their maintained folders.

## Important boundaries

- Use synthetic accounts and documents for class demonstrations.
- The smoke test writes synthetic records to the configured database. Run it only against a dedicated local test database.
- The admin review workflow is in Swagger, documented at `/api/docs` when the API is running.
- The temporary instructor preview and the permanent private GitHub source repository serve different purposes. The preview is transient. The repository is the source handoff for teammates.
