# Backend deployment and recovery

## Build and release

The standalone backend runs locally with PostgreSQL 16 and Node.js 22 or newer. For a container release, build the image from this folder. Set DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, FRONTEND_ORIGINS and ROUTING_URL in the hosting provider's secret settings. Set HOST to 0.0.0.0 and choose the provider's port. Set TRUST_PROXY_HOPS only to the verified number of trusted reverse proxies. Prevent direct public access to the API container if trusting an ingress.

Run the database migrations once per release before switching traffic. Seed the model lookup once. Use an ingress that terminates HTTPS and a PostgreSQL service with encrypted transport, storage and verified backups. Require certificate verification on the database connection consistent with the provider's certificate configuration. Start the container and check /api/health. Configure the Nuxt server's SAKAY_API_URL to point to the deployed API prefix. Restrict administrator access and Swagger exposure according to the course demonstration setup.

    docker build -t sakay-backend .
    docker run --rm --env-file .env sakay-backend npm run db:migrate
    docker run --rm --env-file .env sakay-backend npm run db:seed

Use a database address reachable from inside the container for those commands. The local loopback address from .env.example works for npm commands running directly on the host.

## Local backup and restore rehearsal

Use a disposable course database with synthetic data. An archive from pg_dump is sensitive and is not encrypted by the dump format. For real evidence, use a provider backup with encryption enabled and an approved retention policy.

From the backend directory:

    docker compose exec -T postgres pg_dump -U sakay -Fc -f /tmp/sakay.dump sakay
    docker compose cp postgres:/tmp/sakay.dump ./sakay.dump
    docker compose exec -T postgres createdb -U sakay sakay_restore_test
    docker compose exec -T postgres pg_restore -U sakay -d sakay_restore_test --exit-on-error /tmp/sakay.dump

Set DATABASE_URL to the restored database in a new process and verify the API or compare record counts. Use a new empty target database for each rehearsal. Keep dump files out of source control and the submission.

## Release evidence

For a public course release, record the hosted HTTPS health URL, database encryption settings, one backup and restore result, and the GitHub release commit. The submission includes local verification and reproducible deployment instructions. A public deployment requires a provisioned host and a database.

