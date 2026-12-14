.PHONY: all check typecheck lint format-check smoke build run test-db-up test-db-down test coverage mutation load profile

TEST_DB_PORT ?= 5436
TEST_DB_URL ?= postgres://postgres:postgres_password@localhost:$(TEST_DB_PORT)/habit_tracker_test

all: check build

typecheck:
	npm run typecheck

lint:
	npm run lint

format-check:
	npm run format:check

smoke:
	npm run test:smoke

build:
	npm run build

check: format-check lint typecheck build smoke
	@echo "All engineering checks passed successfully."

test-db-up:
	TEST_DB_PORT=$(TEST_DB_PORT) docker compose -f docker-compose.test.yml up -d --wait

test-db-down:
	TEST_DB_PORT=$(TEST_DB_PORT) docker compose -f docker-compose.test.yml down -v

test: test-db-up
	TEST_DB_PORT=$(TEST_DB_PORT) TEST_DATABASE_URL=$(TEST_DB_URL) npx vitest run --fileParallelism=false

coverage: test-db-up
	TEST_DB_PORT=$(TEST_DB_PORT) TEST_DATABASE_URL=$(TEST_DB_URL) npm run test:coverage

mutation:
	npx stryker run

load: build test-db-up
	TEST_DATABASE_URL=$(TEST_DB_URL) node dist/scripts/load-test.js

profile: build test-db-up
	TEST_DATABASE_URL=$(TEST_DB_URL) node dist/scripts/profile.js

run: build
	GIT_SHA=$$(git rev-parse --short HEAD 2>/dev/null || echo "dev-local") node dist/src/index.js
