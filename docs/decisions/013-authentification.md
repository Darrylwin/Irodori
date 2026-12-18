# ADR 013 : authentification

**Statut : Acceptée**. Durcie par l'ADR 014.

## Contexte

L'ADR 009 fixe deux identités : l'invité (pseudo et jeton d'appareil, sans compte) et le compte.
Il fallait une mécanique de jetons qui permette la révocation, la rotation et la reprise d'une
session, sans état de session côté serveur sur le chemin chaud.

## Décision

- **Jeton d'accès** : JWT HS256, 15 minutes, claims `{ sub: userId, kind, sid: sessionId, exp }`.
  L'algorithme est figé à la vérification (un jeton `none` ou signé autrement est refusé) et les
  claims sont validés par zod. L'identité vient toujours du jeton, jamais du corps d'une requête.
- **Jeton de session** (jeton d'appareil d'un invité, jeton de rafraîchissement d'un compte) :
  32 octets aléatoires en base64url, stockés hachés en SHA-256 (`sessions.token_hash`), rotation à
  chaque `refresh` par compare-and-set sur l'ancien hash, expiration glissante (30 jours pour un
  compte, 90 jours pour un invité).
- **Mots de passe** : argon2id (19 456 Kio, 2 itérations, 1 voie), de 10 à 128 caractères. La
  borne haute protège argon2 d'entrées démesurées. E-mail normalisé (minuscules, `trim`). Un
  e-mail inconnu consomme le même temps qu'une vérification réelle (hash leurre). Les opérations
  lentes se font avant toute transaction.
- **Invité devenu compte** : même ligne `users`, historique conservé, nouvelle session (le jeton
  d'appareil n'existe en clair que chez le client), ancienne session révoquée et son jeton d'accès
  refusé aussitôt.
- **Suppression de compte** : anonymisation en place, les lignes `users` ne sont jamais supprimées.
- **Garde globale** `JwtAuthGuard`. Modes par décorateur : requis (défaut), `@Public()`,
  `@OptionalAuth()` (un jeton absent est accepté, un jeton présent doit être valide).
- **Limites de débit REST** : garde globale 120 par minute et par IP, plus des limites plus
  strictes sur `guest`, `register` et `login`.

## Alternatives écartées

- Comptes obligatoires : friction pour une démo (ADR 009).
- Jeton d'accès de longue durée sans session : non révocable.

## Conséquences

- Un jeton d'accès n'est vérifié qu'une fois par requête et reste valide jusqu'à 15 minutes ; la
  révocation immédiate passe par l'ADR 014.
- Le `register` d'un invité remplace sa session : le client doit stocker les nouveaux jetons.
- Aucune vérification d'e-mail ni réinitialisation de mot de passe au MVP (hors périmètre).
