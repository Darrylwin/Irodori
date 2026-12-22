# Irodori

Application mobile de coloriage collaboratif par numéros, en temps réel. Jusqu'à 5 personnes
colorient ensemble, depuis leur téléphone, une même image en pixel art : une grille de cases
numérotées dont chaque numéro correspond à une couleur. Quand tout est juste, l'image apparaît.
Un bot reprend le travail d'un joueur déconnecté, et une partie terminée peut être rejouée en
timelapse.

Le projet est aussi une démonstration technique : synchronisation temps réel avec serveur
autoritaire, journal d'événements, reprise après coupure, tests sérieux, décisions d'architecture
documentées.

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

REST pour le requête/réponse (comptes, salles, invitations, puzzles, résultat, timelapse),
Socket.IO pour le temps réel d'une salle. JSON, enveloppes versionnées. Le client envoie des
commandes identifiées par un `opId`, le serveur les séquence par salle et diffuse des événements.
À la reconnexion, le client envoie `room.join { lastSeq, epoch }` et reçoit les événements
manquants ou l'état complet.

- Contrat complet : [docs/protocol.md](docs/protocol.md)
- Contrat REST généré : [contracts/openapi.json](contracts/openapi.json)
- Exemples partagés avec le client : [contracts/fixtures](contracts/fixtures)

## Lancer en local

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

Client Flutter dans `apps/mobile`.
Prérequis : Flutter 3.50.2 ou plus, un émulateur ou un appareil Android. iOS n'est pas testé sur le
poste de développement actuel.

```
docker compose up --build
just mobile-install
just mobile-run
```

L'URL du serveur se règle par `--dart-define`. Par défaut : `http://10.0.2.2:3000` (la machine hôte
vue depuis
l'émulateur Android). Sur un appareil physique, utiliser l'adresse de la machine sur le réseau
local :

```
just mobile-run --dart-define=API_BASE_URL=http://192.168.1.20:3000
```

ou `adb reverse tcp:3000 tcp:3000` avec `--dart-define=API_BASE_URL=http://localhost:3000`.

Les fichiers générés (`*.g.dart`, `*.freezed.dart`, localisations) ne sont pas commités :
`just mobile-install` génère
les localisations, `just mobile-generate` régénère tout. Le contrôle complet est `just mobile-check`
(format, analyse
sans aucun avertissement, tests, dont le test des règles de dépendance entre couches).

Pour vérifier le temps réel sans émulateur, contre le serveur lancé :

```
just mobile-spike
```

Le script crée deux invités et une salle, peint, coupe la connexion puis vérifie la reprise en
`delta`. C'est une preuve manuelle : la CI l'analyse et vérifie son format, mais ne l'exécute pas
(il faut un serveur lancé).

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
davantage. La CI (`.github/workflows/ci.yml`) exécute les mêmes contrôles.

Après toute modification d'une route ou d'un schéma de réponse : `just api-openapi`, puis commiter
`contracts/openapi.json` (un test échoue s'il est périmé).

## Catalogue de puzzles

Les puzzles sont des fichiers JSON de `apps/api/content/puzzles`, chargés dans la base par le seed
(`just api-db-seed`).
La palette appartient au puzzle : le client affiche les couleurs que l'API
renvoie pour le puzzle de la salle. Les licences sont consignées dans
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
`LOAD_DURATION_S`, `LOAD_BATCH_CELLS`, `LOAD_BASE_URL`). Le script mesure la latence des accusés,
le retard de flush et les événements perdus. Il sort en erreur si une vérification de correction
échoue, et si un
objectif de latence n'est pas tenu (sauf `LOAD_LATENCY_CHECKS=false`). La CI en lance une variante
courte, sans
objectifs de latence, qui ne dépend pas de la machine (ADR 025). Le serveur limite la création
d'invités à 10 par
minute et par adresse : attendre une minute entre deux exécutions.

Mesures publiées : [docs/load-test.md](docs/load-test.md).

## Déploiement

Un VPS Linux avec Docker Compose et Caddy (ADR 024) :

```
cd deploy
cp production.env.example production.env   # renseigner APP_DOMAIN et les secrets
docker compose --env-file production.env -f compose.prod.yml up -d --build
```

Caddy obtient le certificat TLS de `APP_DOMAIN` (le DNS doit déjà pointer vers la machine). Les
sauvegardes quotidiennes sont faites par `deploy/backup.sh` (cron, voir l'en-tête du script) et
doivent être copiées hors de la machine. L'API écrit une ligne de métriques par minute dans ses
journaux (`docker compose ... logs api`).

## Limites assumées

- Une seule instance du serveur : le multi-instance est préparé mais non activé.
- Redis en persistance AOF toutes les secondes : un crash peut perdre jusqu'à environ une
  seconde d'événements, gérée par l'`epoch` de la salle.
- Une seule machine : pas de haute disponibilité, sauvegardes locales tant qu'elles ne sont pas
  copiées ailleurs.
- Aucun mode hors-ligne.
- Aucune vérification d'e-mail ni réinitialisation de mot de passe : l'inscription révèle qu'une
  adresse est déjà utilisée.
- Pas de téléversement d'images par les utilisateurs.

## Contribuer et sécurité

- [Architecture](.github/ARCHITECTURE.md)
- [Guide de contribution](.github/CONTRIBUTING.md)
- [Code de conduite](.github/CODE_OF_CONDUCT.md)
- [Politique de sécurité](.github/SECURITY.md) : ne signalez pas une vulnérabilité dans une issue
  publique.

## Licence

Code sous licence [GNU AGPL v3](LICENSE). Toute version modifiée proposée à des utilisateurs à
travers un réseau doit mettre son code source à leur disposition. Les puzzles ont leurs propres
licences, consignées dans `apps/api/content/puzzles/LICENSES.md`.
