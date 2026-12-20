# Protocole client / serveur

Source de vérité du contrat avec l'application mobile. Toute modification passe par le propriétaire.
Complété à chaque tâche (salles, temps réel).

## Généralités REST

Préfixe `/v1`, JSON UTF-8, `Authorization: Bearer <accessToken>` quand l'authentification est requise.
Corps d'erreur : `{ "error": { "code": "...", "message": "...", "details": {} } }`. Le client choisit
son texte d'après `code`, jamais d'après `message`. Un corps invalide renvoie `VALIDATION_FAILED` avec
`details.issues` (`path`, `message`). Tout champ inconnu est refusé.

## Authentification

| Route                    | Auth           | Corps                               | Réponse                           | Erreurs                                                                            |
|--------------------------|----------------|-------------------------------------|-----------------------------------|------------------------------------------------------------------------------------|
| `POST /v1/auth/guest`    | non            | `{ displayName }`                   | 201 `AuthResponse`                | `VALIDATION_FAILED`, `RATE_LIMITED`                                                |
| `POST /v1/auth/register` | non, ou invité | `{ email, password, displayName? }` | 201 `AuthResponse`                | `VALIDATION_FAILED`, `EMAIL_TAKEN`, `UNAUTHENTICATED`, `FORBIDDEN`, `RATE_LIMITED` |
| `POST /v1/auth/login`    | non            | `{ email, password }`               | 200 `AuthResponse`                | `INVALID_CREDENTIALS`, `RATE_LIMITED`                                              |
| `POST /v1/auth/refresh`  | non            | `{ refreshToken }`                  | 200 `AuthResponse` (jeton tourné) | `UNAUTHENTICATED`                                                                  |
| `POST /v1/auth/logout`   | oui            | `{ refreshToken }`                  | 204                               | `UNAUTHENTICATED`                                                                  |
| `GET /v1/me`             | oui            |                                     | 200 `UserDto`                     | `UNAUTHENTICATED`                                                                  |
| `PATCH /v1/me`           | oui            | `{ displayName }`                   | 200 `UserDto`                     | `VALIDATION_FAILED`                                                                |
| `DELETE /v1/me`          | oui            |                                     | 204 (anonymisation)               |                                                                                    |

```ts
type UserDto = { id: string; kind: 'GUEST' | 'ACCOUNT'; displayName: string; email: string | null };
type AuthResponse = {
  user: UserDto; accessToken: string; accessTokenExpiresAt: string; refreshToken: string;
};
```

Règles :

- Pseudo : 1 à 24 caractères après `trim`, lettres, chiffres, espaces, `-` et `_` (Unicode accepté).
- E-mail : normalisé en minuscules côté serveur. Mot de passe : 10 à 128 caractères.
- `register` avec un jeton d'invité transforme l'invité en compte (même `user.id`). La session invité
  est remplacée : le client doit stocker les nouveaux jetons.
- `refresh` fait tourner le jeton : l'ancien cesse de fonctionner immédiatement. Le client rejoue sa
  requête après un seul `refresh` partagé.
- `login` : au plus 5 échecs par 15 minutes pour un même e-mail depuis une même adresse, et 20 pour un
  même e-mail toutes adresses confondues. Au-delà, `RATE_LIMITED` avec l'en-tête `Retry-After`
  (secondes). Un succès remet les compteurs à zéro.
- Un jeton de rafraîchissement déjà utilisé qui est présenté de nouveau révoque la session entière :
  le client doit alors se reconnecter. Les jetons d'accès de la session cessent de fonctionner
  immédiatement (`UNAUTHENTICATED`).
- Les réponses `429` portent `Retry-After`.

## Puzzles

Lecture seule du catalogue. Authentification requise (invité ou compte). Seuls les puzzles
`PUBLISHED` sont visibles.

| Route                 | Auth | Paramètres                     | Réponse                      | Erreurs                                                             |
|-----------------------|------|--------------------------------|------------------------------|---------------------------------------------------------------------|
| `GET /v1/puzzles`     | oui  | `?difficulty=1..5&tag=<texte>` | 200 `{ items: PuzzleDto[] }` | `UNAUTHENTICATED`, `VALIDATION_FAILED`, `RATE_LIMITED`              |
| `GET /v1/puzzles/:id` | oui  | `id` : UUID                    | 200 `PuzzleDto`              | `UNAUTHENTICATED`, `VALIDATION_FAILED`, `NOT_FOUND`, `RATE_LIMITED` |

```ts
type PaletteColorDto = { number: number; hex: string; label: string | null };
type PuzzleDto = {
  id: string; slug: string; version: number; title: string; description: string | null;
  tags: string[]; difficulty: number; width: number; height: number; colorCount: number;
  paintableCells: number; palette: PaletteColorDto[]; targetGrid: string;
  author: string; license: string; licenseUrl: string | null; sourceUrl: string | null;
  attribution: string | null;
};
```

Règles :

- `targetGrid` suit le codec de grille : `width * height` caractères, `0` pour une case non
  peignable, `1` à `35` pour un numéro de couleur. `palette` est triée par `number`.
- Le contenu de hachage, le statut et les dates ne sont jamais exposés.
- Ordre de la liste : `difficulty` croissante, puis `title`, `slug`, `version`. Le tri de `title`
  suit la collation de PostgreSQL. La liste n'est pas paginée.
- `difficulty` est un entier de 1 à 5. `tag` est une chaîne de 1 à 32 caractères, comparée
  exactement (sensible à la casse). Un filtre répété ou un paramètre inconnu est refusé (`VALIDATION_FAILED`). Deux
  filtres se combinent (ET). Aucun résultat : 200 et `items: []`.
- `id` mal formé : `VALIDATION_FAILED`. UUID bien formé mais inconnu, ou puzzle `DRAFT` ou
  `RETIRED` : `NOT_FOUND`, avec la même réponse dans les trois cas.

## Salles et invitations

Authentification requise, sauf les deux routes de lien. « Membre » : participant ACTIVE de la salle (les routes marquées
`rejoin` acceptent aussi un participant LEFT). Un REMOVED n'a accès à rien (`REMOVED_FROM_ROOM`). Une salle inconnue et
une salle dont on n'est pas membre donnent la même
réponse (`NOT_A_MEMBER`).

| Route                                              | Auth           | Corps / paramètres                               | Réponse                                       |
|----------------------------------------------------|----------------|--------------------------------------------------|-----------------------------------------------|
| `POST /v1/rooms`                                   | oui            | `{ puzzleId, maxPlayers? }` (1 à 5, défaut 5)    | 201 `{ room, participant }`                   |
| `POST /v1/rooms/join`                              | compte         | `{ code }`                                       | 201 `{ room, participant }`                   |
| `GET /v1/rooms/mine`                               | oui            | `?status=active\|closed&cursor=&limit=` (1 à 50) | 200 `{ items: RoomSummaryDto[], nextCursor }` |
| `GET /v1/rooms/:id`                                | membre         |                                                  | 200 `RoomDto`                                 |
| `GET /v1/rooms/:id/result`                         | membre ou LEFT |                                                  | 200 `RoomResultDto`                           |
| `POST /v1/rooms/:id/rejoin`                        | membre ou LEFT |                                                  | 200 `{ room, participant }`                   |
| `POST /v1/rooms/:id/leave`                         | membre         |                                                  | 204                                           |
| `POST /v1/rooms/:id/end`                           | hôte           |                                                  | 204                                           |
| `POST /v1/rooms/:id/members/:participantId/remove` | hôte           |                                                  | 204                                           |
| `POST /v1/rooms/:id/invites`                       | hôte           | `{ expiresInHours?, maxUses? }`                  | 201 `InviteDto` avec `url`                    |
| `GET /v1/rooms/:id/invites`                        | hôte           |                                                  | 200 `{ items: InviteDto[] }` (sans `url`)     |
| `DELETE /v1/rooms/:id/invites/:inviteId`           | hôte           |                                                  | 204                                           |
| `GET /v1/invites/:token`                           | non            |                                                  | 200 `InvitePreviewDto`                        |
| `POST /v1/invites/:token/accept`                   | optionnelle    | `{ displayName? }` (obligatoire sans session)    | 201 `{ room, participant, auth? }`            |

```ts
type ParticipantDto = {
  id: string; kind: 'HUMAN' | 'BOT'; role: 'HOST' | 'PLAYER'; status: 'ACTIVE' | 'LEFT' | 'REMOVED';
  displayName: string; colorSlot: number; joinedAt: string;
};
type RoomDto = {
  id: string; code: string; mode: 'COLOR_BY_NUMBERS'; status: 'ACTIVE' | 'COMPLETED' | 'ENDED' | 'EXPIRED';
  puzzleId: string; maxPlayers: number; correctCells: number; paintableCells: number; epoch: number;
  hostParticipantId: string | null; members: ParticipantDto[];   // ACTIVE uniquement, bot compris
  createdAt: string; closedAt: string | null;
};
type RoomSummaryDto = {
  id: string; status: RoomDto['status']; puzzle: { id: string; title: string; width: number; height: number };
  correctCells: number; paintableCells: number; memberCount: number; createdAt: string; closedAt: string | null;
};
type InviteDto = {
  id: string; url?: string; expiresAt: string; revokedAt: string | null;
  maxUses: number | null; useCount: number; createdAt: string;
};
type InvitePreviewDto = { puzzleTitle: string; memberCount: number; maxPlayers: number; status: RoomDto['status'] };

type ParticipantStatsDto = {
  participantId: string; displayName: string; kind: 'HUMAN' | 'BOT'; colorSlot: number;
  cellsPainted: number; cellsCorrect: number; actions: number; undos: number;
};
type RoomResultDto = {
  room: RoomDto; grid: string; correctCells: number; paintableCells: number;
  stats: ParticipantStatsDto[] | null;   // null tant que le bilan n'est pas calculé
  journalAvailable: boolean;             // false une fois le journal purgé (plus de timelapse)
};
```

Règles :

- **Création** : au plus 5 salles ACTIVE hébergées par utilisateur (`TOO_MANY_ROOMS`), 10 créations par heure
  et par utilisateur. Puzzle inconnu ou non PUBLISHED : `NOT_FOUND`. Le créateur est HOST, couleur 0.
- **Code** : 6 caractères, alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, casse ignorée. Format invalide :
  `VALIDATION_FAILED`. Code inconnu : `CODE_INVALID`. 5 échecs consécutifs verrouillent l'utilisateur 5
  minutes (`RATE_LIMITED` avec `Retry-After`, même pour le bon code). 10 tentatives par minute et par
  utilisateur, 20 par minute et par adresse.
- **Places** : `ROOM_FULL` quand les humains ACTIFS atteignent `maxPlayers` (le bot ne compte pas).
  Salle fermée : `ROOM_CLOSED`.
- **Pseudo de participant** : le pseudo de l'utilisateur. S'il est déjà pris parmi les participants ACTIFS (casse
  ignorée) ou réservé (« Bot Irodori »), il reçoit le suffixe 2, 3... La base est tronquée d'abord :
  24 caractères au plus.
- **Retour** : un membre déjà inscrit qui arrive par code ou par lien est traité comme un retour (même
  ligne, aucune utilisation de lien comptée). Un LEFT retrouve sa ligne, sa couleur si elle est libre, sinon
  la plus petite libre. Un REMOVED est refusé (`REMOVED_FROM_ROOM`).
- **Hôte** : s'il part, le rôle passe au participant humain ACTIF arrivé le premier (la présence n'existe pas
  encore). Sans candidat, la salle n'a plus d'hôte (`hostParticipantId: null`) et le prochain arrivant ou
  revenant le devient (`host.changed`, raison `NO_HOST`). L'hôte ne peut pas s'exclure (il quitte). Le bot ne
  peut pas être exclu.
- **Fin** : `POST /end` ferme la salle (`ENDED`). Elle devient en lecture seule. Une salle déjà fermée :
  `ROOM_CLOSED`.
- **Liens** : jeton de 128 bits, jamais stocké (seul le SHA-256 l'est). `url` n'existe que dans la réponse de
  création. Durée par défaut 24 h, 168 h au plus. `maxUses` de 1 à 1000. Lien inconnu, mal formé, expiré,
  révoqué ou épuisé : `INVITE_INVALID` (410), réponse identique. La révocation est idempotente.
  `accept` sans session crée un invité et renvoie `auth` (le client doit stocker ces jetons). 20 appels par
  minute et par adresse sur les deux routes de lien.
- **`mine`** : participations ACTIVE ou LEFT, de la plus récente à la plus ancienne. `nextCursor` est opaque.
  Un curseur invalide : `VALIDATION_FAILED`.
- Les événements `member.joined`, `member.left`, `member.removed`, `host.changed`, `room.ended` sont ajoutés
  au journal après la validation de la transaction PostgreSQL. Un échec d'ajout est journalisé et ne fait pas
  échouer la requête.

## Temps réel (Socket.IO, namespace `/play`)

Connexion : `io('<base>/play', { transports: ['websocket'], auth: { token: <accessToken> } })`. Le jeton est
vérifié une fois, à la poignée de main (signature, expiration, liste de refus des sessions). Échec :
`connect_error` avec `message = 'UNAUTHENTICATED'`. Réglages serveur : `pingInterval` 10 s, `pingTimeout`
10 s, message de 64 Ko au plus, récupération d'état de Socket.IO désactivée. Chaque message client porte
`v: 1` ; une autre version numérique : `UNSUPPORTED_VERSION`. Les identifiants `opId`, `actionId` et
`roomId` sont des UUID. Fixtures : `contracts/fixtures/realtime.json`.

### Commandes (client vers serveur), avec accusé

| Message       | Corps                                         | Accusé                              |
|---------------|-----------------------------------------------|-------------------------------------|
| `room.join`   | `{ v, roomId, lastSeq?, epoch? }`             | `JoinAck`                           |
| `cells.paint` | `{ v, opId, actionId, cells: [[i, c], ...] }` | `{ ok: true, seq: number \| null }` |
| `action.undo` | `{ v, opId }`                                 | `{ ok: true, seq, restored }`       |
| `room.leave`  | `{ v }`                                       | `{ ok: true }`                      |
| `cursor.move` | `{ v, i: number \| null }`                    | aucun                               |

Un échec répond `{ ok: false, code, message }` ; le client choisit son texte d'après `code`.

```ts
type JoinAck =
  | {
  ok: true; participantId: string; epoch: number; seq: number; mode: 'delta' | 'full';
  grid?: string;          // mode = 'full'
  events?: EventDto[];    // mode = 'delta' : les événements après lastSeq, dans l'ordre
  room: RoomDto; present: string[]
}
  | { ok: false; code: string; message: string };
```

### Diffusions (serveur vers client)

| Message    | Corps                                                                                                               |
|------------|---------------------------------------------------------------------------------------------------------------------|
| `evt`      | un `EventDto`. L'auteur le reçoit aussi (écho). Sans `prev`.                                                        |
| `presence` | `{ v, present: string[] }` à chaque changement de connexion                                                         |
| `cursor`   | `{ v, participantId, i: number \| null }` (volatile, au plus 10 par seconde par joueur). `i: null` à la déconnexion |

### Règles

- **`room.join`** : le participant doit être ACTIF (`NOT_A_MEMBER`, `REMOVED_FROM_ROOM`) et la salle ACTIVE
  (`ROOM_CLOSED`). Une salle absente de Redis est reconstruite depuis le journal (nouvel `epoch`).
  `mode: 'delta'` si `epoch` correspond, `lastSeq` n'est pas au-dessus du `seq` courant et l'écart est d'au
  plus 2 000 événements ; sinon `mode: 'full'`. Dans les deux cas, `seq` de l'accusé est la position à partir
  de laquelle les événements `evt` suivent. L'accusé part avant les événements `evt` qui suivent. Un
  `room.join` répété sur la même socket resynchronise le client.
- **Autres commandes** avant `room.join` : `NOT_JOINED`. Ordre : version, schéma, limite de débit, moteur.
  Un doublon d'`opId` répond le même `seq` et ne diffuse rien. Une commande refusée par le moteur renvoie
  `ROOM_CLOSED`, `CELL_NOT_PAINTABLE`, `NOTHING_TO_UNDO` ou `VALIDATION_FAILED`.
- **`room.leave`** quitte la salle en direct (plus d'événements, plus de présence). Le participant reste
  membre : pour quitter la salle, `POST /v1/rooms/:id/leave`.
- **Une connexion active par participant** : une nouvelle connexion coupe l'ancienne, sans effet sur la
  présence. L'ancienne voit `io server disconnect` et ne doit pas se reconnecter.
- **Exclusion ou départ** : le serveur envoie `evt member.removed` (ou `member.left`), puis coupe la connexion.
  L'appartenance est aussi revérifiée toutes les `PRESENCE_REFRESH_MS`.
- **Limites** (par connexion) : `cells.paint` 60 en rafale puis 30 par seconde, `action.undo` 10 puis 5 par
  seconde, `room.join` 5 par minute, `cursor.move` 15 par seconde (l'excédent est ignoré). Dépassement :
  accusé `RATE_LIMITED`. Plus de 20 dépassements en 10 secondes : déconnexion.
- **Côté client** : un `evt` est appliqué si `(epoch, seq)` est après le dernier. Un `epoch` plus grand que
  celui connu impose de refaire `room.join` (le serveur répond `full`). Voir la règle de reprise du client.
- **Fin** : `POST /end` ferme la salle (`ENDED`). La réponse n'arrive qu'une fois la fermeture terminée (journal
  copié en base, snapshot FINAL, bilan). Une salle fermée est en lecture seule. Une salle déjà fermée :
  `ROOM_CLOSED`. Une salle absente du serveur de temps réel mais ACTIVE est reprise avant d'être fermée.
- **Résultat** : `GET /result` renvoie la grille finale (snapshot FINAL) et le bilan par participant (humains et bot,
  y compris ceux qui sont partis ou ont été exclus). Salle encore ACTIVE : `ROOM_NOT_CLOSED`. Un participant LEFT
  peut lire le résultat, un REMOVED non. `cellsPainted` compte les cases écrites par les événements de peinture,
  `actions` les gestes distincts, `undos` les annulations. `cellsCorrect` compte les cases justes de la grille finale
  dont le participant est le dernier auteur (une annulation rend la case à l'auteur d'avant le geste annulé).
