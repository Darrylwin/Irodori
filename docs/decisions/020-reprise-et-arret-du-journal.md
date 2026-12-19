# ADR 020 : reprise et arrêt du journal

**Statut : Proposée**. Précise les ADR 016 et 017.

## Contexte

Les ADR 016 et 017 fixent la garde de redémarrage Redis et la boucle de flush, sans trancher
quatre points qui se sont posés à l'implémentation : quand reconstruire, comment créer le groupe de
consommateurs, comment arrêter proprement, et ce que fait la fermeture d'une salle côté journal.

## Décision

- **Quand reconstruire.** Pour chaque salle ACTIVE en base, après un changement de `run_id`, l'`epoch`
  est incrémenté en base puis fixé dans Redis. L'état de Redis est conservé s'il existe et si son
  `seq` n'est pas inférieur à `persisted_seq`. Sinon il est reconstruit depuis `room_events` (1 à
  `persisted_seq`, contiguïté vérifiée), le flux et toutes les clés des participants (registres
  d'annulation, derniers indices, mémoire des commandes) sont supprimés, et `seq = persisted_seq`.
- **Groupe de consommateurs.** Après une reprise sans reconstruction, le groupe est recréé à partir de
  `persisted_seq` s'il manque : le créer à `$` sauterait les événements écrits et pas encore copiés.
- **Détection d'un trou.** Le flusher refuse d'écrire un lot dont le premier `seq` dépasse
  `persisted_seq + 1` : la salle est retentée avec un délai croissant (1 s à 30 s), le lot reste en attente
  et l'erreur est journalisée. Le trou n'est jamais comblé en silence.
- **Écriture.** `INSERT ... ON CONFLICT (room_id, seq) DO NOTHING` en SQL brut, équivalent de `createMany`
  avec `skipDuplicates` : le charge utile arrive du flux sous forme `unknown`, que les types de
  `createMany` n'acceptent pas sans conversion. `last_activity_at` ne suit que les événements de
  dessin (il sert à l'expiration des salles inactives).
- **Arrêt.** La boucle s'arrête dans `onModuleDestroy`, le flush est drainé dans
  `beforeApplicationShutdown`, Prisma et Redis se ferment dans `onApplicationShutdown`.
- **Fermeture d'une salle.** Un événement `room.completed`, `room.ended` ou `room.expired` publié sur le
  bus déclenche le drainage de la salle. Le module `rooms` n'importe pas `journal`. La fin de la
  fermeture (statut et snapshot FINAL à partir d'un journal complet, statistiques, expiration des clés,
  reprise d'une fermeture interrompue) reste à la tâche 12.
- **Activation.** `JOURNAL_ENABLED` (vrai par défaut) démarre la garde et la boucle avec l'application.

## Alternatives écartées

- Toujours reconstruire après un redémarrage de Redis : perd la queue du flux qu'un redémarrage propre
  a conservée.
- Créer le groupe à `$` : saute des événements non copiés.
- Drainer dans `onModuleDestroy` : l'ordre entre modules de même distance n'est pas garanti, Redis
  pourrait être déjà fermé.

## Conséquences

- `action_id` et `participant_id` sont des UUID en base alors que le moteur accepte tout segment
  `[A-Za-z0-9_-]{1,64}` : un `actionId` qui n'est pas un UUID bloquerait le flush de sa salle. La
  passerelle (tâche 11) doit valider les UUID.
- Un échec de reprise au démarrage arrête le processus. Après une reconnexion en cours de route, il est
  journalisé et retenté à la reconnexion suivante.
- Si une reprise échoue après l'incrément d'`epoch`, l'`epoch` reste incrémenté : un `full` de plus par client.
