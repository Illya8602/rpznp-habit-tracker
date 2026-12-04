#!/bin/sh
set -e

if [ "$USE_POSTGRES" = "true" ]; then
  echo "Running startup schema migrations..."
  node dist/src/db/migrate-schema.js
fi

exec node dist/src/index.js
