# Architecture

Vue d'ensemble du back-end d'Irodori. Le détail des décisions et de leurs raisons est dans les
[ADR](../docs/decisions), le contrat client/serveur dans [docs/protocol.md](../docs/protocol.md),
les données dans [docs/data-model.md](../docs/data-model.md).

## Principes

1. Le serveur est la seule autorité sur l'ordre et la validité des changements.
2. Un événement enregistre un résultat, pas une intention : rejouer le journal dans l'ordre de
   `seq` redonne exactement la grille, sans logique de résolution.
3. L'éphémère (curseurs, présence) ne touche jamais le journal.
4. Humain ou bot, un seul chemin de commande.
5. Chaque limite assumée est écrite.

## Vue d'ensemble

```
 Application Flutter  --HTTPS (REST/JSON)-->  Un seul processus Node.js (NestJS)
                      <--WSS (Socket.IO)----   API, gateway, moteur, flusher, bot, jobs
                                                    |                   |
                                   état vivant, séquence,               | identités, catalogue,
                                   tampon du journal                    | salles, journal, résultats
                                                    v                   v
                                                 Redis (AOF)        PostgreSQL
```

Une seule instance du serveur (ADR 004). Le multi-instance est préparé, non activé.

## Modules (`apps/api/src`)

| Dossier                 | Rôle                                                                                                  |
|-------------------------|-------------------------------------------------------------------------------------------------------|
| `common/`               | Erreurs, codec de grille, hachage, schémas de réponses de scripts. Aucune dépendance vers `modules/`. |
| `config/`               | Configuration validée par zod au démarrage.                                                           |
| `protocol/`             | Schémas et DTO du contrat (REST, événements).                                                         |
| `infra/`                | Accès à PostgreSQL (Prisma) et Redis, scripts Lua, clés Redis.                                        |
| `modules/auth`, `users` | Invités, comptes, sessions, jetons.                                                                   |
| `modules/puzzles`       | Catalogue : fichiers, compilateur, seed.                                                              |
| `modules/engine`        | `RoomEngine`, file par salle, bus d'événements, replay. Seul module qui lit et écrit l'état vivant.   |
| `modules/health`        | Liveness et readiness.                                                                                |
| `modules/journal`       | Flusher stream vers PostgreSQL, lecture du journal, garde de redémarrage Redis, reconstruction.       |

Les dépendances autorisées entre modules sont vérifiées en CI par `dependency-cruiser`
(`apps/api/.dependency-cruiser.cjs`, commande `just api-deps`) : pas de cycle, `engine` ne dépend
que de `infra`, les couches basses ne dépendent d'aucun module.

## Chemin chaud : peindre

1. Le client applique le geste localement (rendu optimiste) et envoie des lots d'au plus 64 cases,
   chacun avec un `opId`.
2. La gateway valide le schéma, limite le débit, puis met la commande dans la file de la salle (une file par salle,
   concurrence 1).
3. `RoomEngine` exécute un script Lua atomique : déduplication par `opId`, validation de tout le
   lot, filtrage des cases sans effet, incrément de `seq`, mise à jour de la grille, de la
   propriété des cases, de la progression et du registre de geste, ajout au stream.
4. Après le retour du script, et dans la même tâche de la file, le moteur publie l'événement
   public (sans `prev`) sur le bus : l'ordre de `seq`, du stream et de la diffusion coïncident.
5. Un flusher copie le stream vers PostgreSQL par lots, de façon idempotente (clé `(room_id, seq)`).

## Données

| Donnée                                                                 | Stockage                                                                  |
|------------------------------------------------------------------------|---------------------------------------------------------------------------|
| Identités, sessions, catalogue, salles, participants, invitations      | PostgreSQL                                                                |
| Journal                                                                | Stream Redis, puis table `room_events` (ajout seul, protégée par trigger) |
| Grille peinte, `seq`, `epoch`, propriété des cases, registre de geste  | Redis, tant que la salle est active                                       |
| Présence, déduplication, limites de débit, liste de refus des sessions | Redis, durées courtes                                                     |
| Résultat final                                                         | `room_snapshots` (FINAL)                                                  |

Le schéma PostgreSQL est gardé par des contraintes et des triggers (`constraints.sql`), testés un
par un. La base protège les invariants même si le code a un bug.

## Reprise après incident

Redis peut perdre environ une seconde d'écritures (AOF `everysec`). Chaque salle porte un `epoch`
incrémenté à chaque reconstruction : un client dont l'`epoch` ne correspond pas refait une
resynchronisation complète (ADR 004 et 016). À la connexion, le client envoie
`room.join { lastSeq, epoch }` et reçoit les événements manquants ou l'état complet.

## Sécurité

Identité dérivée du jeton, jamais du message. Jetons d'accès courts, sessions hachées et tournées
avec détection de rejeu, liste de refus des sessions, limites de débit, `TRUST_PROXY` explicite (ADR 013 et 014). Toute
entrée est validée par un schéma strict. Voir [SECURITY.md](SECURITY.md).

## Tests

Unitaires, contraintes SQL, scripts Lua et moteur contre un vrai Redis, propriétés (`fast-check`,
graine fixe) comparées à un modèle de référence. La CI exécute le tout (`.github/workflows/ci.yml`).

## Limites assumées

Instance unique, fenêtre de perte d'environ une seconde sur Redis, pas de mode hors-ligne, aucune
vérification d'e-mail. La liste complète est dans le [README](../README.md).
