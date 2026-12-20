# ADR 022 : fermeture complète d'une salle

**Statut : Acceptée**. Tranche le drainage avant le snapshot FINAL laissé ouvert par les ADR 020 et 021.

## Contexte

La fermeture partielle (`RoomLifecycleService.close`) ajoute l'événement de fin dans Redis puis met à jour la
ligne PostgreSQL. Il manque le drainage attendu du flush, `persisted_seq`, le snapshot FINAL, les statistiques par
participant, l'expiration des clés Redis, la sortie de `rooms:active` et la reprise d'une fermeture interrompue.
Deux défauts s'y ajoutent : une salle fermée reste indéfiniment dans `rooms:active` avec un état Redis qui
n'expire jamais, et `end` sur une salle absente de Redis répond `ROOM_CLOSED`, ce qui est faux (la ligne PostgreSQL
est ACTIVE).

## Décision

- `rooms` peut dépendre de `journal` (exception à l'ADR 021, qui l'interdisait). `journal` ne dépend que d'`engine` :
  aucun cycle. La règle `rooms-allowed-modules` de `dependency-cruiser` accepte `journal`.
- `RoomLifecycleService.close` reste l'unique point de fermeture. Séquence :
    1. si la salle est absente de Redis et ACTIVE en base, la reprendre (`RebuildService.recoverRoom`) ; si elle est
       fermée en base, répondre `ROOM_CLOSED` ;
    2. ajouter l'événement de fin avec `newStatus` (atomique, plus aucune peinture possible) ;
    3. drainer le flush de la salle (attendu) ;
    4. une transaction PostgreSQL : statut, `closed_at` (instant de l'événement de fin), `correct_cells`,
       `journal_expires_at`, snapshot FINAL lu dans Redis. La transaction refuse si `persisted_seq` n'est pas égal au
       `seq` du snapshot ;
    5. statistiques par participant, calculées en relisant le journal et le snapshot FINAL, écrites dans
       `room_participants.stats` ;
    6. `RoomEngine.release` : toutes les clés de la salle expirent après `ROOM_REDIS_TTL_AFTER_CLOSE_S`, puis la salle
       sort de `rooms:active` (en dernier).
- Toutes les étapes après l'événement de fin sont idempotentes et reprises par `finalize(roomId)`, dont l'état de
  départ se déduit de la base (ligne ACTIVE : étapes 3 et 4 ; sinon étapes 5 et 6). Deux fermetures simultanées d'une
  même salle partagent une seule exécution.
- Reprise : au démarrage (après la garde de redémarrage Redis), toute salle de `rooms:active` dont l'état Redis n'est
  plus ACTIVE est finalisée. Un `end` qui trouve l'état Redis déjà fermé et la ligne encore ACTIVE termine aussi la
  fermeture interrompue, puis répond `ROOM_CLOSED` (la commande n'a rien fermé : l'état était déjà fermé).
- `GET /v1/rooms/:id/result` lit le snapshot FINAL et les statistiques.

## Alternatives écartées

- Fermeture portée par un abonné du bus dans `jobs` : la fermeture serait coupée en deux modules, avec une fenêtre où
  la salle est fermée sans snapshot, et la reprise d'une salle absente de Redis avant `end` demande de toute façon
  `RebuildService`, donc une dépendance de `rooms` vers `journal`.
- Statistiques asynchrones sans attente : tests non déterministes, et un bilan absent juste après la fin.

## Conséquences et limites

- `end` attend le drainage et la lecture du journal : sa latence croît avec la longueur de la partie (lecture par
  pages de 1000 événements).
- Une panne entre l'événement de fin et la transaction laisse la ligne ACTIVE jusqu'au prochain démarrage ou jusqu'à
  un nouvel appel de `end`. Tant que la fermeture n'est pas finie, `room.join` accepte la salle et toute commande
  répond `ROOM_CLOSED`.
- Les salles fermées avant cette tâche n'ont pas de snapshot FINAL : `GET /result` échoue pour elles.
- Les statistiques attribuent une case à l'auteur du dernier événement de peinture qui l'a écrite ; une annulation
  rend la case à l'auteur d'avant le geste annulé.
