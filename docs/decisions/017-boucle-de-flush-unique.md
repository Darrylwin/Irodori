# ADR 017 : boucle de flush unique, sans BLOCK

**Statut : Acceptée**

## Contexte

`XREADGROUP ... BLOCK` bloque la connexion Redis qui l'exécute. Une boucle de lecture par salle
exigerait une connexion par salle, ce qui est intenable.

## Décision

Une boucle unique dans le processus (`setTimeout` réarmé après chaque passe, jamais deux passes
simultanées), toutes les `FLUSH_INTERVAL_MS` (250 ms par défaut), sans `BLOCK` :

1. Pour chaque salle de `rooms:active` : `XREADGROUP GROUP persist <consumer> COUNT
   FLUSH_BATCH_SIZE STREAMS room:{id}:events >`. Au démarrage, relire d'abord les entrées en
   attente (`0`) du consommateur.
2. Une transaction PostgreSQL : `createMany` avec `skipDuplicates` dans `room_events`, puis mise à
   jour de `persisted_seq` (jamais en arrière), `correct_cells` et `last_activity_at`.
3. `XACK`, puis `XTRIM ... MINID` jusqu'à la plus petite entrée non acquittée.

Le flush est drainé (boucle jusqu'à stream vide) à la fermeture d'une salle et à l'arrêt du
processus.

## Alternatives écartées

- Une lecture bloquante par salle : une connexion Redis par salle.
- Une écriture synchrone dans PostgreSQL à chaque commande : latence sur le chemin chaud (ADR 005).

## Conséquences

- La latence de flush atteint `FLUSH_INTERVAL_MS`, ce qui est cohérent avec l'historique en base
  en retard de quelques secondes sur Redis.
- Un crash entre les étapes 2 et 3 provoque une relivraison, rendue idempotente par la clé
  `(room_id, seq)` (testé au niveau SQL).
- `correct_cells` est lu dans Redis au moment du flush : c'est un affichage de liste, pas une
  valeur alignée sur `persisted_seq`.
