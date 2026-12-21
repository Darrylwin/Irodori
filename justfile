set windows-shell := ["pwsh.exe", "-NoLogo", "-NoProfile", "-Command"]

default:
    @just --list

# Installe les dépendances de l'API à partir du lockfile
install:
    npm --prefix apps/api ci

api-dev:
    npm --prefix apps/api run start:dev

api-build:
    npm --prefix apps/api run build

api-format:
    npm --prefix apps/api run format

api-format-check:
    npm --prefix apps/api run format:check

api-lint:
    npm --prefix apps/api run lint

api-typecheck:
    npm --prefix apps/api run typecheck

# Vérifie les frontières entre modules et l'absence de cycle
api-deps:
    npm --prefix apps/api run deps:check

api-test:
    npm --prefix apps/api run test

api-test-integration:
    npm --prefix apps/api run test:integration

api-test-e2e:
    npm --prefix apps/api run test:e2e

# Applique les migrations sur la base de DATABASE_URL
api-db-migrate:
    npm --prefix apps/api exec -- prisma migrate deploy

# Charge les puzzles de content/puzzles dans la base
api-db-seed:
    npm --prefix apps/api run db:seed

# Régénère contracts/openapi.json depuis les schémas zod
api-openapi:
    npm --prefix apps/api run openapi:generate

# Test de charge contre un serveur lancé (docker compose up --build), voir le README
api-load:
    npm --prefix apps/api run load

# Outil de fabrication de puzzles (tools/ingest-puzzle)
tools-install:
    npm --prefix tools/ingest-puzzle ci

tools-format:
    npm --prefix tools/ingest-puzzle run format

tools-check:
    npm --prefix tools/ingest-puzzle run format:check
    npm --prefix tools/ingest-puzzle run lint
    npm --prefix tools/ingest-puzzle run typecheck
    npm --prefix tools/ingest-puzzle run test

# Fabrique un puzzle depuis une image (chemin absolu), voir tools/ingest-puzzle/README.md
ingest-puzzle *args:
    npm --prefix tools/ingest-puzzle run ingest -- {{ args }}

# Tout ce que la CI exécutera côté API
check: api-format-check api-lint api-typecheck api-deps api-test api-test-e2e api-build
