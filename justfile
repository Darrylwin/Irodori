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

# Application mobile.

# Récupère les dépendances (génère aussi les localisations)
mobile-install:
    cd apps/mobile; flutter pub get

# Régénère les localisations et le code généré (freezed, json_serializable)
mobile-generate:
    cd apps/mobile; flutter gen-l10n
    cd apps/mobile; dart run build_runner build --delete-conflicting-outputs

# Lance l'application, arguments transmis à flutter run (ex. --dart-define=API_BASE_URL=...)
mobile-run *args:
    cd apps/mobile; flutter run {{ args }}

# Preuve manuelle du temps réel contre un serveur lancé
mobile-spike url="http://localhost:3000":
    cd apps/mobile; dart run tool/realtime_spike.dart {{ url }}

# Les dossiers sont listés pour exclure lib/l10n (code généré). Ajouter lib/features et lib/shared dès qu'ils existent.
mobile-format:
    cd apps/mobile; dart format lib/main.dart lib/bootstrap.dart lib/app lib/core lib/features test tool

mobile-format-check:
    cd apps/mobile; dart format --output=none --set-exit-if-changed lib/main.dart lib/bootstrap.dart lib/app lib/core lib/features test tool

mobile-analyze:
    cd apps/mobile; flutter analyze --fatal-infos

mobile-test:
    cd apps/mobile; flutter test

# Tout ce que la CI exécutera côté mobile
mobile-check: mobile-format-check mobile-analyze mobile-test
