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
