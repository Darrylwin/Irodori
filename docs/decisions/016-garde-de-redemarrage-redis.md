# ADR 016 : garde de redémarrage Redis et epoch

**Statut : Acceptée**

## Contexte

Avec une persistance AOF toutes les secondes, un redémarrage de Redis peut perdre la queue du
journal. La première règle de détection (reconstruire si `meta.seq < persisted_seq`) ne voit pas
le cas où la queue perdue laisse `seq` au-dessus de `persisted_seq` : le serveur réutilise alors
des `seq` que des clients ont déjà vus sous le même `epoch`, les clients ignorent les nouveaux
événements et divergent sans le savoir.

Deux défauts voisins sont corrigés par la même décision : un double incrément d'`epoch` (en base
et dans Redis) non atomique, et deux `room.join` simultanés sur une salle sans clés Redis qui
pouvaient lancer deux reconstructions.

## Décision

- **Garde** : au démarrage et à chaque événement `ready` d'ioredis (reconnexion), lire le `run_id`
  de Redis (`INFO server`) et le comparer à la clé globale `irodori:redis_run_id`. S'ils diffèrent (ou si la clé manque
  alors que des salles sont actives), Redis a redémarré : pour chaque salle
  active, dans la file de la salle, incrémenter l'`epoch`, reconstruire si nécessaire, puis écrire
  le nouveau `run_id` en dernier.
- **Epoch** : incrémenter d'abord en base, puis fixer la valeur dans Redis à celle de la base (jamais un `HINCRBY` côté
  Redis).
- **Reconstruction** : par salle, dans la file de la salle, jamais en parallèle pour une même
  salle. Charger la cible, rejouer `room_events` de 1 à `persisted_seq` (en repartant du dernier
  point de reprise s'il existe) pour obtenir la grille, `cellseq` (le `seq` de chaque événement)
  et `correct`, puis fixer `seq = persisted_seq`. Les registres d'annulation sont perdus.

## Alternatives écartées

- Comparer `meta.seq` à `persisted_seq` : ne détecte pas la perte d'une queue qui laisse `seq`
  au-dessus.
- `HINCRBY` de l'`epoch` côté Redis : non atomique avec la base.

## Conséquences

- Un redémarrage propre de Redis coûte une resynchronisation complète (`full`) par client :
  accepté.
- Les événements perdus (jusqu'à environ une seconde) ne sont pas restaurés : les clients
  concernés se resynchronisent grâce à l'`epoch`.
- Le replay du journal est déjà couvert par la fonction pure de replay et ses propriétés.
