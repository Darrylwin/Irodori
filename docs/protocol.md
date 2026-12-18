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
