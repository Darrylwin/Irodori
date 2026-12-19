# ADR 019 : dépendances du module rooms

**Statut : Acceptée**

## Contexte

La règle de `dependency-cruiser` autorisait `rooms` à dépendre de `engine`, `presence`, `invites`
et `users`. L'acceptation d'un lien d'invitation par quelqu'un sans compte doit créer un invité et
sa session, et rendre une `AuthResponse` : cela demande `AuthService`. La création d'une salle
doit lire le puzzle (grille cible, dimensions, palette) pour activer le moteur.

## Décision

- `rooms` peut dépendre de `auth`. Seul `AuthService.createGuest` est utilisé, en deux temps : l'invité est
  créé, puis l'admission a lieu dans sa propre transaction. Un refus d'admission (salle pleine ou
  fermée) laisse un invité sans salle, jamais renvoyé : la purge des invités inactifs le retire.
  Le lien est validé avant la création de l'invité, pour qu'un lien invalide n'en crée aucun.
- `rooms` lit le puzzle par la table `puzzles` (Prisma, couche `infra`), sans importer le module
  `puzzles`. La règle "seuls les puzzles PUBLISHED sont proposés" est donc écrite à deux endroits (catalogue et création
  de salle).
- Le module `invites` ne contient que les jetons, la création, la liste, la révocation et la
  lecture d'un lien. L'admission reste dans `rooms` : `invites` ne dépend pas de `rooms`.
- Sans module `presence`, l'hôte suivant est le participant humain actif arrivé le premier. La règle
  "connecté depuis le plus longtemps" est reprise avec la présence (tâche 11).

## Alternatives écartées

- `rooms` vers `puzzles` par `PuzzlesService` : un couplage de plus pour une seule lecture.
- Un module neutre `catalogue` : un module de plus pour une requête.
- Création de l'invité dans la transaction d'admission : demande de sortir la création des
  sessions d'`auth`, hors périmètre.

## Conséquences

- La question du §15 point 11 (`jobs` et `realtime` vers `rooms`) reste ouverte : un ADR est à
  écrire avant les tâches 11 et 12.
- La fermeture d'une salle est faite à moitié (événement de fin et ligne PostgreSQL). Le snapshot
  FINAL, le drainage du flush, les statistiques et l'expiration des clés Redis arrivent avec les
  tâches 10 et 12.
