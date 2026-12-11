#!/bin/sh
set -eu
cd /app/backend
./node_modules/.bin/prisma migrate deploy
node prisma/seed.mjs
cd /app
exec node deployment/serve.mjs
