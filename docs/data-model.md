# Modèle de données

Le schéma de référence est `apps/api/prisma/schema.prisma` et `apps/api/prisma/constraints.sql`
(contraintes CHECK, index partiels, triggers). Ce document décrit ce que ces fichiers ne disent pas.
Il est complété à chaque tâche qui touche les données.

## Codec de grille

Une seule représentation pour toutes les grilles (cible, peinte, résultat, protocole, client) :
un texte d'un caractère par case, alphabet `0123456789abcdefghijklmnopqrstuvwxyz`, ligne par ligne.
Indice `i = y * largeur + x`. `0` : case vide (grille peinte) ou non peignable (cible).
`1` à `35` : numéro de couleur.

Implémentation : `apps/api/src/common/grid-codec.ts`. Les cas communs avec le client Dart sont dans
`contracts/fixtures/grid-codec.json`.

## Fichier puzzle

Les puzzles sont des fichiers `apps/api/content/puzzles/*.json`, validés par
`apps/api/src/modules/puzzles/puzzle-file.schema.ts` (objet strict : un champ inconnu est refusé).

Champs écrits à la main : `slug`, `version`, `title`, `description?`, `difficulty` (1 à 5), `tags?`,
`author`, `license`, `licenseUrl?`, `sourceUrl?`, `attribution?`, `palette`, `rows`.

Champs calculés, jamais écrits à la main : `width`, `height`, `colorCount`, `paintableCells`,
`targetGrid`, `contentHash`.

Règles : 8 à 128 lignes et colonnes, lignes de même longueur, numéros de palette contigus de 1 à K,
couleurs `#RRGGBB` en majuscules et distinctes, aucune case au-dessus de K, au moins une case
peignable. Licences acceptées : `CC0-1.0`, `PUBLIC-DOMAIN`, `ORIGINAL`, `CC-BY-4.0` (avec attribution).

## Empreinte de contenu

`contentHash` est le SHA-256 hexadécimal de `{largeur}x{hauteur}|{n:HEX,...triés par n}|{grille}`.
Le HEX est écrit tel que stocké, avec son `#`. Seul le contenu jouable est haché : titre, auteur,
licence et autres métadonnées n'en font pas partie.

## Seed

`npm run db:seed` (ou `just api-db-seed`) charge le catalogue. Il est idempotent :

1. même `(slug, version)` et même empreinte : rien à faire ;
2. même `(slug, version)` et empreinte différente : erreur, il faut publier une nouvelle version ;
3. même empreinte sous un autre `(slug, version)` : erreur ;
4. sinon : création en DRAFT, insertion de la palette puis passage en PUBLISHED, dans une seule transaction.

Un puzzle publié est immuable (trigger). Corriger la grille ou la palette d'un puzzle passe par une
nouvelle version.

## Règles gardées par la base

Chaque règle de `constraints.sql` a un test dans `apps/api/test/integration/db-constraints.spec.ts`.
Les règles qui engagent le code applicatif :

| Règle                                                        | Conséquence pour le code                                                                                                                                                    |
|--------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `room_participants_one_active_host` (index unique partiel)   | Un transfert d'hôte rétrograde l'ancien AVANT de promouvoir le nouveau, dans une transaction. Un hôte qui part est rétrogradé dans la même instruction que `status = LEFT`. |
| `room_participants_active_color_slot` (index unique partiel) | Un joueur qui revient garde sa ligne, mais son ancien `color_slot` peut avoir été pris : il faut lui attribuer le plus petit slot libre avant de le réactiver.              |
| `room_participants_one_bot` (index unique partiel)           | Une seule ligne de bot par salle, réutilisée à chaque activation.                                                                                                           |
| `room_events_append_only` (trigger)                          | Aucune modification. Toute suppression, y compris la cascade d'une salle, exige `SET LOCAL app.allow_event_purge = 'on'` dans la transaction.                               |
| `rooms_guard` (trigger)                                      | Code, puzzle et mode figés. Une salle fermée ne change plus de statut. `persisted_seq` ne recule jamais.                                                                    |
| `puzzles_guard` et `puzzle_colors_guard` (triggers)          | Un puzzle publié est figé (contenu et palette). Seules les métadonnées changent. Transitions : DRAFT, PUBLISHED, RETIRED.                                                   |

Le flush du journal s'appuie sur `createMany` avec `skipDuplicates` : livrer deux fois un lot ne stocke
qu'une fois chaque événement (testé).

## Redis : état vivant d'une salle

Toutes les clés d'une salle portent l'identifiant entre accolades (`room:{<roomId>}:...`), donc
le même emplacement de hachage. La fonction `roomKeys` (`src/infra/redis/room-keys.ts`) est la
seule à les construire et refuse tout identifiant qui pourrait sortir de son segment.

| Clé                              | Type           | Contenu                                                                                                         |
|----------------------------------|----------------|-----------------------------------------------------------------------------------------------------------------|
| `room:{id}:meta`                 | HASH           | `status`, `seq`, `epoch`, `correct`, `width`, `height`, `colorCount`, `paintable`, `puzzleId`, `lastActivityMs` |
| `room:{id}:grid`                 | STRING         | Grille peinte (codec), un caractère par case                                                                    |
| `room:{id}:target`               | STRING         | Copie de la grille cible                                                                                        |
| `room:{id}:cellseq`              | STRING binaire | 4 octets par case (uint32 gros-boutiste) : `seq` de la dernière écriture, 0 si jamais écrite                    |
| `room:{id}:events`               | STREAM         | ID `<seq>-0`, champ `e` = événement JSON complet (`prev` compris). Groupe de consommateurs `persist`            |
| `room:{id}:acts:{pid}`           | LIST           | `actionId` des 20 derniers gestes du participant, le plus récent en tête. TTL 24 h                              |
| `room:{id}:act:{pid}:{actionId}` | HASH           | Registre de geste : case `i` vers `premièrePrev:dernierSeq:seqAvantGeste`. TTL 24 h                             |
| `room:{id}:last:{pid}`           | STRING         | Dernier indice de case écrit par le participant                                                                 |
| `room:{id}:op:{pid}:{opId}`      | STRING         | Résultat d'une commande déjà exécutée. TTL 120 s                                                                |
| `rooms:active`                   | SET            | Salles dont l'état vivant est dans Redis                                                                        |

### Registre de geste

Un geste regroupe tous les lots de même `actionId`. Pour chaque case qu'il écrit, le registre
garde :

- `premièrePrev` : valeur de la case avant la première écriture du geste ;
- `dernierSeq` : `seq` de la dernière écriture du geste sur cette case ;
- `seqAvantGeste` : valeur de `cellseq` avant la première écriture du geste.

À l'annulation, une case n'est restaurée que si `cellseq[i] == dernierSeq` (personne n'a écrit
dessus depuis). Elle reçoit alors `premièrePrev` dans la grille. Dans tous les cas où
`cellseq[i] == dernierSeq`, la case retrouve `seqAvantGeste` dans `cellseq`, même si sa valeur
ne change pas : un geste plus ancien du même joueur sur la même case reste ainsi annulable.

### Clé d'opération

`room:{id}:op:{pid}:{opId}` mémorise le résultat d'une commande exécutée, pour répondre le même
`seq` à un renvoi sans rien réécrire (ADR 015) :

- peinture : le `seq` en chaîne, ou `0` si toutes les cases étaient sans effet ;
- annulation : `<seq>:<restored>`.

Un rejet n'écrit jamais la clé. Elle est propre au participant et expire après 120 s.

### Activation

`RoomEngine.activate` écrit `meta`, `grid`, `target` et ajoute la salle à `rooms:active` dans
une seule transaction Redis, puis crée le groupe `persist` (`$`, `MKSTREAM`) s'il manque. Si
`meta` existe déjà, rien n'est écrasé : seul le groupe est vérifié.

## Fermeture d'une salle

Séquence (ADR 022), dans cet ordre :

1. événement de fin avec changement de statut, atomique dans Redis (plus aucune peinture possible) ;
2. drainage du flush de la salle (attendu) ;
3. une transaction PostgreSQL : `status`, `closed_at` (instant de l'événement de fin), `correct_cells`,
   `journal_expires_at`, snapshot FINAL lu dans Redis. Elle refuse si `persisted_seq` n'est pas égal au `seq` du
   snapshot ;
4. bilan par participant dans `room_participants.stats` : `{ cellsPainted, cellsCorrect, actions, undos }`, calculé
   en relisant le journal et le snapshot FINAL (sans Redis) ;
5. toutes les clés Redis de la salle expirent après `ROOM_REDIS_TTL_AFTER_CLOSE_S`, puis la salle sort de
   `rooms:active` (en dernier).

Les étapes 2 à 5 sont idempotentes. La salle reste dans `rooms:active` jusqu'à l'étape 5 : au démarrage, toute salle
de cet ensemble dont l'état Redis n'est plus ACTIVE est finalisée. `stats` est `null` avant l'étape 4.

## Absences, bot et tâches périodiques

- `room:{id}:absent` : début d'absence d'un humain sans connexion, noté une fois par le balayage (`HSETNX`) ou à la
  déconnexion. Le début effectif d'une absence est `max(valeur notée, last_seen_at)` : `last_seen_at` est posé à
  chaque admission et retour (ADR 023).
- Le bot a une seule ligne `room_participants` par salle (`kind = BOT`), réactivée à chaque activation. L'état de son
  travail (humain remplacé, zone, plan) est en mémoire.
- Purge d'un journal : `SET LOCAL app.allow_event_purge = 'on'`, suppression des événements de la salle, puis
  `journal_purged_at`. Le snapshot FINAL et le bilan restent.
- Invités inactifs depuis `GUEST_INACTIVITY_DAYS` et absents de toute salle ACTIVE : anonymisés s'ils ont une
  participation (sessions supprimées), supprimés sinon.
