# Irodori

Application mobile de coloriage collaboratif par numéros, en temps réel. Jusqu'à 5 personnes
colorient ensemble, depuis leur téléphone, une même image en pixel art : une grille de cases
numérotées dont chaque numéro correspond à une couleur. Quand tout est juste, l'image apparaît.
Un bot peut reprendre le travail d'un joueur déconnecté, et une partie terminée peut être rejouée
en timelapse.

Le projet est aussi une démonstration technique : synchronisation temps réel avec serveur
autoritaire, journal d'événements, reprise après coupure réseau, tests sérieux, décisions
d'architecture documentées.

**État : en cours de construction.** Le back-end a son socle, l'authentification, les puzzles et
le moteur de salle. Les routes de salles, le journal vers PostgreSQL, la gateway temps réel, le
bot et l'application Flutter restent à faire.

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

## Protocole

REST pour le requête/réponse (comptes, salles, invitations, puzzles), Socket.IO pour le temps
réel d'une salle. JSON, enveloppes versionnées. Le client envoie des commandes identifiées par un
`opId`, le serveur les séquence par salle et diffuse des événements. À la reconnexion, le client
envoie `room.join { lastSeq, epoch }` et reçoit les événements manquants ou l'état complet.
Détail : [docs/protocol.md](docs/protocol.md).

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

(Sous Git Bash ou Linux, remplacer `Copy-Item` par `cp`.) Pensez à remplacer `JWT_SECRET` dans
`apps/api/.env` par une valeur d'au moins 32 caractères.

## Tests et qualité

```
just api-format-check
just api-lint
just api-typecheck
just api-deps
just api-test
docker compose up -d redis
just api-test-integration
```

Les tests d'intégration utilisent un vrai Redis (base logique 15) et des conteneurs PostgreSQL
jetables sur lesquels les vraies migrations sont appliquées. Les propriétés du moteur (`fast-check`) ont une graine
fixe : `PROP_SEED` et `PROP_RUNS` permettent d'explorer davantage.
La CI (`.github/workflows/ci.yml`) exécute les mêmes contrôles.

## Décisions d'architecture

| ADR                                                             | Décision                                                     |
|-----------------------------------------------------------------|--------------------------------------------------------------|
| [001](docs/decisions/001-serveur-autoritaire-et-sequencage.md)  | Serveur autoritaire avec séquençage par salle                |
| [002](docs/decisions/002-stack-technique.md)                    | Stack : Flutter, NestJS, PostgreSQL + Prisma                 |
| [003](docs/decisions/003-protocole-rest-et-socket-io.md)        | Protocole : REST + Socket.IO, JSON versionné                 |
| [004](docs/decisions/004-redis-etat-vivant-instance-unique.md)  | Redis pour l'état vivant, instance unique                    |
| [005](docs/decisions/005-journal-append-only.md)                | Journal en ajout seul, Redis Streams vers PostgreSQL         |
| [006](docs/decisions/006-coloriage-par-numeros-sur-grille.md)   | Coloriage par numéros sur grille                             |
| [007](docs/decisions/007-annulation-par-utilisateur.md)         | Annulation par utilisateur                                   |
| [008](docs/decisions/008-diffusion-pendant-le-geste.md)         | Diffusion pendant le geste, présence éphémère                |
| [009](docs/decisions/009-identite-invitations-salles.md)        | Identité, invitations, salles                                |
| [010](docs/decisions/010-bot-participant-cote-serveur.md)       | Bot participant côté serveur                                 |
| [011](docs/decisions/011-hebergement.md)                        | Hébergement (ouverte)                                        |
| [012](docs/decisions/012-chaine-d-annulation.md)                | Chaîne d'annulation                                          |
| [013](docs/decisions/013-authentification.md)                   | Authentification : jetons, sessions, argon2id                |
| [014](docs/decisions/014-durcissement-de-l-authentification.md) | Durcissement : liste de refus, rejeu, limites, `TRUST_PROXY` |
| [015](docs/decisions/015-deduplication-des-commandes.md)        | Déduplication des commandes dans les scripts Lua             |
| [016](docs/decisions/016-garde-de-redemarrage-redis.md)         | Garde de redémarrage Redis et epoch                          |
| [017](docs/decisions/017-boucle-de-flush-unique.md)             | Boucle de flush unique, sans BLOCK                           |
| [018](docs/decisions/018-alertes-audit-prisma-6.md)             | Alertes d'audit acceptées liées à Prisma 6                   |
| [019](docs/decisions/019-dependances-du-module-rooms.md)        | Dépendances du module rooms                                  |
| [020](docs/decisions/020-reprise-et-arret-du-journal.md)        | Reprise et arrêt du journal (proposée)                       |

## Limites assumées

- Une seule instance du serveur : le multi-instance est préparé mais non activé.
- Redis en persistance AOF toutes les secondes : un crash peut perdre jusqu'à environ une
  seconde d'événements, gérée par l'`epoch` de la salle.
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
