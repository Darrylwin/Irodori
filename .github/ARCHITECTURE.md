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

Une seule instance du serveur (ADR 004). Le multi-instance est préparé, non activé. En production :
Caddy (TLS) devant l'API, sur un VPS (ADR 024).

## Modules (`apps/api/src`)

| Dossier                 | Rôle                                                                                                                     |
|-------------------------|--------------------------------------------------------------------------------------------------------------------------|
| `common/`               | Erreurs, codec de grille, hachage, boucle périodique, schémas de réponses de scripts. Aucune dépendance vers `modules/`. |
| `config/`               | Configuration validée par zod au démarrage.                                                                              |
| `protocol/`             | Schémas et DTO du contrat (REST, événements, OpenAPI généré).                                                            |
| `infra/`                | Accès à PostgreSQL (Prisma) et Redis, scripts Lua, clés Redis.                                                           |
| `modules/auth`, `users` | Invités, comptes, sessions, jetons.                                                                                      |
| `modules/puzzles`       | Catalogue : fichiers, compilateur, seed.                                                                                 |
| `modules/engine`        | `RoomEngine`, file par salle, bus d'événements, replay. Seul module qui lit et écrit l'état vivant.                      |
| `modules/journal`       | Flusher stream vers PostgreSQL, lecture du journal, garde de redémarrage Redis, reconstruction.                          |
| `modules/presence`      | Connexions actives par salle et début des absences.                                                                      |
| `modules/invites`       | Liens d'invitation : création, liste, révocation, lecture.                                                               |
| `modules/rooms`         | Salles, membres, hôte, fermeture complète, résultat, timelapse.                                                          |
| `modules/realtime`      | Gateway Socket.IO : authentifie, valide, limite le débit, délègue au moteur, diffuse.                                    |
| `modules/bot`           | Le bot qui reprend la zone d'un joueur absent, par le même chemin de commande.                                           |
| `modules/jobs`          | Balayages (présence, hôte, absences, expiration, purges) et métriques.                                                   |
| `modules/health`        | Liveness et readiness.                                                                                                   |

Les dépendances autorisées entre modules sont vérifiées en CI par `dependency-cruiser`
(`apps/api/.dependency-cruiser.cjs`, commande `just api-deps`) : pas de cycle, `engine` ne dépend que de `infra`,
`journal` que d'`engine`, les couches basses d'aucun module (ADR 019, 021, 022).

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

## Fermeture d'une salle

Événement de fin atomique dans Redis, drainage attendu du flush, une transaction PostgreSQL (statut, snapshot FINAL),
bilan par joueur relu dans le journal, expiration des clés Redis. Toutes les étapes après l'événement de fin sont
idempotentes et reprises au démarrage (ADR 022).

## Données

| Donnée                                                                 | Stockage                                                                  |
|------------------------------------------------------------------------|---------------------------------------------------------------------------|
| Identités, sessions, catalogue, salles, participants, invitations      | PostgreSQL                                                                |
| Journal                                                                | Stream Redis, puis table `room_events` (ajout seul, protégée par trigger) |
| Grille peinte, `seq`, `epoch`, propriété des cases, registre de geste  | Redis, tant que la salle est active                                       |
| Présence, déduplication, limites de débit, liste de refus des sessions | Redis, durées courtes                                                     |
| Résultat final et bilan par joueur                                     | `room_snapshots` (FINAL) et `room_participants.stats`                     |

Le schéma PostgreSQL est gardé par des contraintes et des triggers (`constraints.sql`), testés un
par un. La base protège les invariants même si le code a un bug.

## Reprise après incident

Redis peut perdre environ une seconde d'écritures (AOF `everysec`). Chaque salle porte un `epoch`
incrémenté à chaque reconstruction : un client dont l'`epoch` ne correspond pas refait une
resynchronisation complète (ADR 004 et 016). À la connexion, le client envoie
`room.join { lastSeq, epoch }` et reçoit les événements manquants ou l'état complet. Une fermeture
interrompue par un arrêt est terminée au démarrage suivant.

## Sécurité

Identité dérivée du jeton, jamais du message. Jetons d'accès courts, sessions hachées et tournées
avec détection de rejeu, liste de refus des sessions, limites de débit, `TRUST_PROXY` explicite (ADR 013, 014, 024).
Toute entrée est validée par un schéma strict. Voir [SECURITY.md](SECURITY.md).

## Tests

Unitaires, contraintes SQL, scripts Lua et moteur contre un vrai Redis, propriétés (`fast-check`,
graine fixe) comparées à un modèle de référence, bout en bout avec `socket.io-client`, test de charge. La CI exécute
le tout (`.github/workflows/ci.yml`).

## Limites assumées

Instance unique et machine unique, fenêtre de perte d'environ une seconde sur Redis, pas de mode hors-ligne, aucune
vérification d'e-mail. La liste complète est dans le [README](../README.md).
