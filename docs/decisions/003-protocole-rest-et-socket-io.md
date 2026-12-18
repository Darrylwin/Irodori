# ADR 003 : protocole REST + Socket.IO, JSON versionné

**Statut : Acceptée**

## Décision

- REST (contrôleurs NestJS, documentation OpenAPI) pour tout le requête/réponse : comptes,
  salles, invitations, puzzles, galerie.
- Socket.IO pour le temps réel d'une salle.
- JSON. Un format binaire (MessagePack, Protobuf) est reporté jusqu'à ce qu'une mesure le
  justifie. GraphQL est écarté.
- Enveloppes versionnées. Commande client vers serveur : `{ v, type, opId, payload }`.
  Événement serveur vers client : `{ v, type, seq, userId, payload }`. `opId` identifie la
  commande pour la réconciliation ; le serveur répond par un accusé Socket.IO.
- Le protocole est décrit dans un seul document (`docs/protocol.md`), implémenté deux fois (schémas validés côté
  serveur, classes Dart côté client). Des fichiers d'exemples JSON
  partagés (fixtures) sont validés par les deux côtés pour détecter toute dérive.
- Reprise : la récupération d'état intégrée de Socket.IO n'est pas utilisée. À la connexion, le
  client envoie `room.join { lastSeq }`. Le serveur répond avec les événements manquants, ou
  avec l'état complet et la séquence courante si l'écart dépasse un seuil.
- Toute entrée est non fiable : validation de schéma, bornes de coordonnées, couleurs dans la
  palette, taille de lot maximale, débit maximal par utilisateur. L'identité vient du handshake
  authentifié, jamais du contenu du message.

## Alternatives rejetées

- WebSocket brut (`ws`) : plus de contrôle, mais il faudrait réécrire salles, reconnexion et
  accusés.
- GraphQL : conçu pour interroger des données structurées, pas pour diffuser des rafales
  d'événements ; ses subscriptions ajoutent de la complexité sans bénéfice ici.

## Conséquences

- Socket.IO a son propre protocole au-dessus de WebSocket : le client Dart doit y être
  compatible et les versions serveur et client doivent être alignées.
- Le champ `v` versionne notre protocole applicatif, pas Socket.IO.
- Deux implémentations du protocole à garder synchrones : c'est le rôle des fixtures.
