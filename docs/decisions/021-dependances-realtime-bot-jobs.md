# ADR 021 : dépendances des modules realtime, bot et jobs

**Statut : Acceptée**. Tranche les dépendances de realtime, bot et jobs. Le drainage avant le snapshot FINAL est tranché par l'ADR de la tâche 12a.

## Contexte

La règle de `dependency-cruiser` limitait `realtime`, `bot` et `jobs` à `engine` et `presence`. Or :

- la gateway doit lire une salle (`RoomsService.getRoom`), fermer une salle terminée (`RoomLifecycleService.close`),
  reconstruire une salle absente de Redis (`RebuildService`) et vérifier
  le jeton d'accès (`TokenService`) ;
- les jobs (tâche 12) devront fermer une salle, transférer l'hôte et retirer un participant absent, des
  opérations portées par `rooms` ;
- le bot (tâche 12) émet ses commandes par `RoomEngine` et ouvre sa participation dans `rooms`.

## Décision

- `realtime` peut dépendre de `engine`, `presence`, `rooms`, `journal` et `auth`.
- `bot` et `jobs` peuvent dépendre de `engine`, `presence`, `rooms` et `journal`, et entre eux.
- `presence` ne dépend d'aucun module (infra seulement).
- `rooms` ne dépend d'aucun de ces modules : le sens des dépendances reste `realtime`, `bot`, `jobs`
  vers `rooms`, jamais l'inverse. `rooms` exporte `RoomsService` et `RoomLifecycleService`, `journal`
  exporte `RebuildService`.
- La gateway est l'unique abonnée du bus qui diffuse sur Socket.IO. Les événements ajoutés par l'API REST,
  le bot ou un job sont donc diffusés comme un coup de pinceau.

## Alternatives écartées

- Un module neutre de fermeture de salle, dont dépendraient `rooms`, `realtime` et `jobs` : un module de
  plus pour une opération qui vit déjà dans `rooms`.
- Faire fermer la salle par `rooms` sur un événement du bus : renverse le sens de la dépendance (`rooms` vers `engine`
  pour s'abonner) et rend la fermeture implicite.

## Conséquences

- La fermeture complète (tâche 12) doit attendre le drainage du flush avant le snapshot FINAL. Il faudra
  soit un appel de `rooms` vers `journal` (une exception à cette règle, par un ADR), soit une fermeture
  portée par `jobs` qui dépend de `rooms` et `journal`. À trancher au début de la tâche 12.
- Une règle de plus : `presence-isolated`. Les deux règles `realtime-allowed-modules` et
  `bot-jobs-allowed-modules` remplacent `realtime-bot-jobs-allowed-modules`.
