# Verification guide

The submission records observed results in [test-results.txt](test-results.txt). The live Swagger document is available at /api/docs and the exact exported specification is [openapi.json](openapi.json).

With a migrated database and the backend running, use npm test. The script creates synthetic rider and reviewer scenarios and calls the running API over HTTP. It covers authentication and role isolation, catalog, vehicles, applications, uploads, rides, payments, feedback, and the OpenAPI operation inventory. Review outcomes and file downloads are part of the test.

Set SMOKE_DIRECT_URL if using a port other than 4000. SMOKE_API_URL optionally points passenger and driver traffic through a Nuxt proxy. To exercise automatic expiry immediately, run the API and test against an isolated PostgreSQL database with a name ending in _test, and set SMOKE_DATABASE_EXPIRY=1 for the test process. The fixture ages one synthetic booking directly in that database and observes the background job through HTTP.

The evidence applies to the API and database. New management routes can be demonstrated in Swagger. No public deployment or browser interaction coverage is asserted by this suite.
