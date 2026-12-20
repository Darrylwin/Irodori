# ADR 023 : bot serveur et tâches périodiques

**Statut : Acceptée**. Applique l'ADR 010 et l'ADR 021, complète l'ADR 022.

## Contexte

Il faut un bot qui reprend la zone d'un joueur absent, des balayages (présence, hôte absent, absences longues,
expiration, purges) et un timelapse. La gateway ne peut pas appeler le bot (`realtime` ne dépend pas de `bot`).

## Décision

- **Boucles propres** (`PeriodicLoop` : une passe est armée quand la précédente est finie, jamais deux en parallèle,
  `stop` attend la passe en cours), comme le flusher. `@nestjs/schedule` n'est pas ajouté. `JOBS_ENABLED` (vrai par
  défaut) démarre le bot et les balayages ; seuls les tests l'éteignent pour piloter les passes à la main avec une
  horloge fournie.
- **Balayage rapide** (`SWEEP_FAST_MS`) par salle ACTIVE vivante dans Redis : nettoyage de la présence expirée et
  début d'absence des humains sans connexion, transfert d'hôte (absent plus de `HOST_TRANSFER_GRACE_MS`), départ
  `TIMEOUT` (absent plus de `PARTICIPANT_TIMEOUT_MS`), puis décision du bot. **Balayage lent** (`SWEEP_SLOW_MS`) :
  expiration des salles inactives, purge des journaux, reprise des fermetures interrompues, puis purge des sessions
  (toutes les heures) et des invités inactifs (tous les jours).
- **Début d'absence** : `max(début noté dans Redis, last_seen_at du participant)`. `last_seen_at` est posé à chaque
  admission et retour : une absence ancienne notée avant un départ ne compte plus après un retour (sans cela, un
  retour par REST après 30 minutes ferait repartir le participant aussitôt).
- **Successeur d'hôte** : l'humain ACTIF connecté arrivé le premier dans la salle (`joined_at`, puis `id`). La
  présence ne retient pas l'instant de connexion (le score du ZSET est une expiration) : l'ancienneté de connexion
  n'est pas disponible sans une nouvelle clé Redis.
- **Bot** : l'état d'une exécution (humain remplacé, zone, plan) est en mémoire. Un bot resté ACTIF en base après un
  redémarrage est repris par le balayage : le remplacé est de nouveau désigné par la règle d'activation, ou le bot est
  désactivé (`PLAYER_RETURNED`) s'il n'y en a plus. Il peint par `RoomEngine.paint` (même file, mêmes validations)
  à `BOT_CELLS_PER_SECOND`, un `actionId` neuf par région. Le retour du joueur est détecté par le cycle de 250 ms du
  bot et par le balayage, pas au `room.join`.
- **Gateway à la fermeture** : à l'événement de fin, les connexions de la salle gardent leur socket mais cessent
  d'écrire la présence ; un `room.join` refuse une salle dont l'état vivant est fermé. Aucune clé de présence n'est
  recréée sans durée de vie.
- **Reconstruction** : `Replayer` retient le statut de fermeture du dernier événement et `recover` l'écrit (une salle
  dont l'événement de fin est copié mais pas la ligne reste fermée dans Redis et sa fermeture est reprise).

## Alternatives écartées

- `@nestjs/schedule` : une dépendance de plus et des passes qui peuvent se chevaucher sans garde.
- Appeler le bot depuis la gateway au `room.join` : dépendance `realtime` vers `bot` interdite par l'ADR 021.
- Couper les sockets d'une salle fermée : le client reçoit déjà l'événement de fin, et les commandes suivantes
  répondent `ROOM_CLOSED`.

## Conséquences et limites

- Une exécution du bot perdue au redémarrage repart avec une nouvelle zone (centre : dernière case écrite du remplacé).
- Un participant jamais connecté après son admission est traité comme absent (bot, départ après 30 minutes).
- Les invités jamais rattachés à une salle sont retirés après `GUEST_INACTIVITY_DAYS` (rien ne distingue un invité
  créé par un lien refusé d'un invité qui n'a pas encore créé de salle).
- Fenêtre étroite : un `room.join` qui lit l'état vivant juste avant l'événement de fin peut écrire une entrée de
  présence après l'expiration des clés. Elle disparaît avec le prochain `release` ou reste une clé sans durée de vie.
