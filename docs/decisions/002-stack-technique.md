# ADR 002 : stack technique

**Statut : Acceptée**

## Décision

- Client : Flutter (Dart). Riverpod pour l'état, hérité de la spécification initiale et non
  débattu ; son remplacement n'a aucun impact sur le back-end.
- Back-end : Node.js (version LTS), TypeScript, NestJS dans sa dernière version stable au
  démarrage du projet. Les versions exactes sont figées dans le lockfile.
- Données : PostgreSQL avec Prisma (migrations via Prisma Migrate).

## Raisons

La charge est faite de nombreuses connexions longues et de messages courts : un profil
d'entrées/sorties, bien servi par Node et par l'écosystème Socket.IO. Une seule technologie
asynchrone rend le débogage du temps réel plus direct. NestJS (modules, injection de
dépendances, guards, pipes) donne une structure lisible à un dépôt de portfolio.

## Alternatives rejetées

- Java / Spring Boot : valable, mais plus lourd à mettre en place et à exploiter pour du temps
  réel sur ce projet. Apprendre Java est un objectif réel, reporté à un autre projet : compromis
  assumé.
- Serverpod : tout en Dart, mais écosystème plus restreint et auto-hébergement à configurer.
- Firebase : peu de back-end à montrer, et facturation à la lecture/écriture mal adaptée à un
  flux dense de petits événements.

## Conséquences

- Les types TypeScript ne sont pas partagés avec Dart : le protocole écrit (ADR 003) est la
  source de vérité.
- Node est mono-thread : aucune tâche lourde ne doit passer par le chemin chaud (le traitement
  d'images est un script hors ligne).
- Prisma n'est pas sur le chemin chaud (celui-ci passe par Redis), donc son surcoût ne compte
  pas pour le temps réel.
