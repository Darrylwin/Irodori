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
