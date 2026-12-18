# ADR 004 : Redis pour l'état vivant, instance unique

**Statut : Acceptée**

## Contexte

Une connexion WebSocket est attachée à un processus précis. Avec plusieurs instances, deux
joueurs d'une même salle pourraient être sur des processus qui ne se voient pas et numérotent
chacun de leur côté.

## Décision

Une seule instance du serveur d'application. Redis porte l'état vivant d'une salle : grille
courante, numéro de séquence, présence (clés à expiration) et tampon du journal (ADR 005). Le
passage à plusieurs instances est préparé mais non activé : il demanderait l'adaptateur Redis de
Socket.IO, un routage collant (sticky) et la garantie qu'un seul processus séquence une salle.

## Pourquoi Redis malgré une seule instance

Durabilité (l'état survit à un redémarrage du serveur), opérations atomiques (incrément et
scripts Lua pour séquencer sans verrou applicatif), présence par expiration, et migration future
sans réécriture.

## Invariant

La mise à jour de la grille, l'incrément de séquence et l'ajout au journal se font en une seule
opération atomique (script Lua). Sans cela, un crash entre deux étapes laisserait un état
incohérent.

## Conséquences et risques

- Redis devient une dépendance critique : s'il est indisponible, les salles actives s'arrêtent
  explicitement plutôt que de dégrader en silence.
- Avec une persistance AOF toutes les secondes, un crash de Redis peut perdre jusqu'à environ
  une seconde d'événements. La séquence peut alors régresser par rapport à ce que des clients
  ont déjà vu. Chaque salle porte donc un `epoch` incrémenté lors d'une récupération ; un client
  dont l'`epoch` ne correspond pas refait une resynchronisation complète.
- Si Redis est vide au démarrage, l'état d'une salle est reconstruit depuis PostgreSQL.
- Tous les Redis managés ne garantissent pas la persistance : c'est un critère d'hébergement (ADR 011).

## À réviser si

La charge mesurée dépasse la capacité d'une instance, ou si la disponibilité devient une
exigence.
