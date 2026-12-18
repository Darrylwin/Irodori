# ADR 015 : déduplication des commandes dans les scripts Lua

**Statut : Acceptée**. Remplace la règle de déduplication décrite à l'origine dans
le protocole temps réel (`SET NX` sur l'`opId` avant la file de la salle).

## Contexte

Un client qui n'a pas reçu l'accusé d'une commande (coupure réseau) la renvoie avec le même
`opId`. Le serveur doit l'exécuter au plus une fois, renvoyer le même `seq` au doublon et ne rien
écrire ni diffuser une seconde fois. La première conception posait une clé `SET NX` avant de
mettre la commande dans la file de la salle. Elle avait trois défauts :

1. Un renvoi qui arrive pendant l'exécution de l'original lisait une valeur encore vide et ne
   pouvait pas répondre le bon `seq`.
2. Un rejet (`VALIDATION_FAILED`, `CELL_NOT_PAINTABLE`) restait mémorisé 120 s : le renvoi corrigé
   avec le même `opId` était pris pour un doublon.
3. La variante qui mémorise d'abord un état `PENDING` puis le résultat laisse un état ambigu
   après un crash entre les deux écritures.

## Décision

La déduplication vit dans `paint.lua` et `undo.lua`, donc dans la même opération atomique que
l'écriture de l'état.

- Clé `room:{id}:op:{participantId}:{opId}`, TTL `OP_DEDUPE_TTL_S` (120 s par défaut).
- En tête de script, avant toute autre lecture : si la clé existe, le script renvoie
  `{ ok: true, duplicate: true, seq }` sans rien écrire. Pour `undo.lua`, la réponse porte aussi
  `restored`, et le registre de geste n'est pas touché.
- En fin de succès, le script écrit la clé : le `seq` pour une peinture, `0` pour une peinture
  dont toutes les cases étaient sans effet (le doublon répond alors `seq: null`),
  `"<seq>:<restored>"` pour une annulation.
- Les rejets (`ROOM_CLOSED`, `VALIDATION_FAILED`, `CELL_NOT_PAINTABLE`, `NOTHING_TO_UNDO`)
  n'écrivent pas la clé : le renvoi corrigé d'une commande refusée est traité normalement.
- La clé est propre à un participant : deux participants peuvent tirer le même `opId` sans se
  heurter.
- La file de la salle sérialise les commandes : un doublon qui arrive pendant l'exécution de
  l'original s'exécute après lui et trouve la clé.
- Le moteur ne publie rien sur le bus pour un doublon.

## Alternatives écartées

- `SET NX` avant la file : défauts 1 et 2 ci-dessus.
- État `PENDING` puis résultat : après un crash entre l'écriture de `PENDING` et celle du
  résultat, rien ne dit si la commande a été appliquée.
- Déduplication dans le moteur Node (table en mémoire) : perdue au redémarrage, et non atomique
  avec l'écriture dans Redis.

## Conséquences

- Une commande est appliquée au plus une fois, avec le même `seq` renvoyé à tous les renvois
  pendant 120 s, sans état intermédiaire. L'invariant est testé contre un vrai Redis, y compris
  sous 10 envois simultanés.
- Limite assumée : passé le TTL, un renvoi serait exécuté une seconde fois. Le client abandonne de
  toute façon les commandes plus anciennes que ce délai.
