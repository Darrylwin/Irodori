# Irodori

Application mobile de coloriage collaboratif par numéros, en temps réel. Jusqu'à 5 personnes
colorient ensemble, depuis leur téléphone, une même image en pixel art : une grille de cases
numérotées dont chaque numéro correspond à une couleur. Quand tout est juste, l'image apparaît.
Un bot reprend le travail d'un joueur déconnecté, et une partie terminée peut être rejouée en
timelapse.

Le projet est aussi une démonstration technique : synchronisation temps réel avec serveur
autoritaire, journal d'événements, reprise après coupure, tests sérieux, décisions d'architecture
documentées.

## Aperçu

| Accueil | Choix du puzzle | Partie |
|---------|-----------------|--------|
| ![Accueil](docs/screenshots/accueil.png) | ![Choix du puzzle](docs/screenshots/puzzles.png) | ![Partie](docs/screenshots/partie.png) |

| Invitation | Administration de la salle | Résultat |
|------------|----------------------------|----------|
| ![Invitation](docs/screenshots/invitation.png) | ![Administration](docs/screenshots/salle.png) | ![Résultat](docs/screenshots/resultat.png) |

Captures prises sur l'émulateur Android.

## Architecture

```
 Flutter (mobile)  --HTTPS (REST/JSON)-->  Serveur Irodori : un seul processus
                   <--WSS (Socket.IO)---   Node.js + NestJS + TypeScript
                                                |                   |
                              état vivant, séquence, tampon         | identités, catalogue,
                              du journal                            | salles, journal, résultats
                                                v                   v
                                             Redis (AOF)       PostgreSQL
```

Principes :

1. Le serveur est la seule autorité sur l'ordre et la validité des changements.
2. Un événement enregistre un résultat, pas une intention : rejouer le journal redonne toujours
   le même état.
3. Ce qui est éphémère (curseurs, présence) ne touche jamais le journal.
4. Humain ou bot, tout participant passe par le même chemin de commande.
5. Chaque limite assumée est écrite.

Vue d'ensemble détaillée : [.github/ARCHITECTURE.md](.github/ARCHITECTURE.md).

## Protocole

REST pour le requête/réponse, Socket.IO pour le temps réel d'une salle. JSON, enveloppes
versionnées. Le client envoie des commandes identifiées par un `opId`, le serveur les séquence par
salle et diffuse des événements. À la reconnexion, le client envoie
`room.join { lastSeq, epoch }` et reçoit les événements manquants ou l'état complet.

- Contrat complet : [docs/protocol.md](docs/protocol.md)
- Contrat REST généré : [contracts/openapi.json](contracts/openapi.json)
- Exemples partagés avec le client : [contracts/fixtures](contracts/fixtures)

## Lancer le serveur

Prérequis : Node 24 (voir `.nvmrc`), Docker, [just](https://github.com/casey/just).

Tout démarrer dans Docker (PostgreSQL, Redis, migrations, seed, API) :

```
docker compose up --build
curl http://localhost:3000/health/ready
```

Développer l'API sur la machine, avec PostgreSQL et Redis dans Docker :

```
just install
docker compose up -d postgres redis
Copy-Item apps/api/.env.example apps/api/.env
just api-db-migrate
just api-db-seed
just api-dev
```

(Sous Git Bash ou Linux, remplacer `Copy-Item` par `cp`.) Remplacer `JWT_SECRET` dans
`apps/api/.env` par une valeur d'au moins 32 caractères.

## Application mobile

Client Flutter dans `apps/mobile`, version figée par `.fvmrc`. iOS n'est pas testé.

```
Copy-Item apps/mobile/.env.example apps/mobile/.env
just mobile-install
just mobile-generate
just mobile-run
```

L'adresse du serveur (`API_BASE_URL`) est obligatoire et compilée dans l'application. Appareil
physique, logo, release signée et rapports de crash :
[docs/mobile-development.md](docs/mobile-development.md).

## Tests et qualité

```
just api-format-check
just api-lint
just api-typecheck
just api-deps
just api-test
docker compose up -d redis
just api-test-integration
just api-test-e2e
just tools-check
just mobile-check
```

Les tests d'intégration et de bout en bout utilisent un vrai Redis (base logique 15) et des
conteneurs PostgreSQL jetables sur lesquels les vraies migrations sont appliquées. Les propriétés
du moteur (`fast-check`) ont une graine fixe : `PROP_SEED` et `PROP_RUNS` permettent d'explorer
davantage. La CI (`.github/workflows/ci.yml`) vérifie aussi, après fusion, que l'APK de release se
construit.

Après toute modification d'une route ou d'un schéma de réponse : `just api-openapi`, puis commiter
`contracts/openapi.json` (un test échoue s'il est périmé).

## Catalogue de puzzles

Les puzzles sont des fichiers JSON de `apps/api/content/puzzles`, chargés dans la base par le seed
(`just api-db-seed`). La palette appartient au puzzle. Les licences sont consignées dans
[`apps/api/content/puzzles/LICENSES.md`](apps/api/content/puzzles/LICENSES.md).

Pour fabriquer un puzzle depuis une image : [tools/ingest-puzzle](tools/ingest-puzzle/README.md)
(`just tools-install`, puis `just ingest-puzzle <image absolue> --slug ...`). Décisions : ADR 026.

## Test de charge

Contre la pile complète lancée par `docker compose up --build` :

```
$env:DATABASE_URL = "postgresql://irodori:irodori@localhost:5432/irodori"
just api-load
```

Sous Git Bash : `DATABASE_URL=postgresql://irodori:irodori@localhost:5432/irodori just api-load`.

Cinq clients, 20 lots par seconde chacun, 5 minutes par défaut (`LOAD_CLIENTS`, `LOAD_RATE`,
`LOAD_DURATION_S`, `LOAD_BATCH_CELLS`, `LOAD_BASE_URL`). Le script sort en erreur si une
vérification de correction échoue, ou si un objectif de latence n'est pas tenu (sauf
`LOAD_LATENCY_CHECKS=false`). La CI en lance une variante courte, sans objectifs de latence (ADR
025). Le serveur limite la création d'invités à 10 par minute et par adresse.

Mesures publiées : [docs/load-test.md](docs/load-test.md).

## Versions et déploiement

L'application et le serveur sont publiés séparément, par les tags `mobile-vX.Y.Z` et `api-vX.Y.Z`
([ADR 031](docs/decisions/031-strategie-de-release.md)).

Publier le serveur, depuis `main` à jour, après avoir fusionné la nouvelle version
(`npm --prefix apps/api version X.Y.Z --no-git-tag-version`) :

```
git tag api-vX.Y.Z
git push origin api-vX.Y.Z
```

Déployer sur un VPS Linux avec Docker Compose et Caddy (ADR 024) :

```
cd deploy
cp production.env.example production.env   # la première fois : remplir toutes les valeurs
docker compose --env-file production.env -f compose.prod.yml pull
docker compose --env-file production.env -f compose.prod.yml up -d
```

Pour une nouvelle version, changer `API_VERSION` dans `production.env`, puis relancer les deux
dernières commandes. Revenir à une version précédente n'annule pas les migrations.

Caddy obtient le certificat TLS de `APP_DOMAIN` (le DNS doit déjà pointer vers la machine). Les
sauvegardes quotidiennes sont faites par `deploy/backup.sh` et doivent être copiées hors de la
machine. L'API écrit une ligne de métriques par minute dans ses journaux.

## Limites assumées

- Une seule instance du serveur : le multi-instance est préparé mais non activé.
- Redis en persistance AOF toutes les secondes : un crash peut perdre jusqu'à environ une
  seconde d'événements, gérée par l'`epoch` de la salle.
- Une seule machine : pas de haute disponibilité.
- Aucun mode hors-ligne.
- Aucune vérification d'e-mail ni réinitialisation de mot de passe.
- Pas de téléversement d'images par les utilisateurs.
- Les rapports de crash de l'application passent par un service tiers (ADR 030).

## Contribuer et sécurité

- [Architecture](.github/ARCHITECTURE.md)
- [Guide de contribution](.github/CONTRIBUTING.md)
- [Code de conduite](.github/CODE_OF_CONDUCT.md)
- [Politique de sécurité](.github/SECURITY.md) : ne signalez pas une vulnérabilité dans une issue
  publique.

## Licence

Code sous licence [GNU AGPL v3](LICENSE). Toute version modifiée proposée à des utilisateurs à
travers un réseau doit mettre son code source à leur disposition. Les puzzles ont leurs propres
licences.
