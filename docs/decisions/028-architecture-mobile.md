# ADR 028 : architecture de l'application mobile

**Statut : Acceptée**. Remplace la partie de l'ADR 002 qui retenait Riverpod pour l'état du client.

## Contexte

L'ADR 002 retenait Flutter et Riverpod, ce dernier hérité de la spécification initiale et "non
débattu". Le propriétaire
choisit Bloc. Le client a une partie critique (le moteur de la partie : rendu optimiste,
réconciliation avec les
événements du serveur, reprise après coupure) qui doit être testable sans réseau, sans horloge et
sans Flutter, et le
dépôt doit rester lisible pour un relecteur extérieur.

## Décision

**Organisation par fonctionnalité, en couches, avec un moteur de jeu en Dart pur.**

- `lib/app` : composition (injection des dépendances, routeur, thème, observation des erreurs). Seul
  endroit qui
  connaît tout.
- `lib/core` : transversal sans règle métier (configuration, erreurs, réseau, stockage des jetons,
  codec de grille,
  chemins de routes).
- `lib/shared` : widgets communs.
- `lib/features/<nom>/{domain,data,application,presentation}` : `session`, `catalog`, `rooms`,
  `game`, `results`,
  `settings`. `application` n'existe que là où il y a une vraie orchestration (`game`).
- `lib/l10n` : fichiers ARB (français, modèle, puis anglais). Le code généré n'est pas commité.

**Règles de dépendance** (appliquées par `test/architecture/`, exécuté en CI) :

| Couche         | Peut dépendre de                                                                   | Interdit                                           |
|----------------|------------------------------------------------------------------------------------|----------------------------------------------------|
| `domain`       | Dart pur, `core`, `domain` des autres fonctionnalités                              | Flutter, dio, Socket.IO, JSON, `dart:io`           |
| `data`         | `domain`, `core`, `data` de la même fonctionnalité                                 | `presentation`, `application`, paquets d'interface |
| `application`  | `domain`, `core`, `data` et `application` de la même fonctionnalité                | widgets, dio, socket, stockage                     |
| `presentation` | `domain`, `core`, `shared`, `l10n`, `application` et `presentation` du même module | dio, socket, DTO (`data`)                          |
| `core`         | paquets externes, `core`                                                           | `features`, `app`, paquets d'interface             |

Une fonctionnalité n'importe jamais le `data`, l'`application` ou la `presentation` d'une autre : la
navigation passe
par des chemins de route définis dans `core/routing`, le reste par `app`.

**État** : `Cubit` pour les écrans simples (catalogue, salles, résultat), `Bloc` pour les flux à
événements (`SessionBloc`, `GameBloc`). Pas de cas d'usage qui ne feraient que relayer un appel : un
Cubit appelle son repository.
Pas de `get_it` : `RepositoryProvider` et l'injection par constructeur.

**Moteur de la partie** : un `GameReducer` pur (état et entrée vers nouvel état et effets, les
effets étant des
données), une `GameSession` qui possède la connexion et les minuteries et exécute les effets, un
`GameBloc` pour
l'état d'interface, un `GridController` (`ChangeNotifier`) qui reçoit les cases : la peinture ne
passe pas par l'état
du Bloc. Une opération acquittée mémorise `(epoch, seq)`, pas seulement `seq`.

**Frontières** : les DTO (`freezed`, `json_serializable`) restent dans `data` et un mapper les
convertit en modèles du
domaine. Un JSON invalide échoue à l'entrée. Les repositories lèvent une `AppFailure` typée par
`ErrorCode` ; l'interface
choisit le texte localisé d'après le code, jamais d'après le message du serveur.

**Configuration** : `--dart-define=API_BASE_URL=...`, validée au démarrage (`AppConfig`).

**Interface** : `material_ui`, le paquet autonome qui remplace `package:flutter/material.dart`
(déprécié depuis
Flutter 3.50). `bloc_concurrency` règle la concurrence des événements, `bloc_test` sert aux tests
des blocs.

## Alternatives écartées

- Riverpod (ADR 002) : choix du propriétaire en faveur de Bloc, dont le flux événement vers état
  correspond au flux
  de commandes et d'événements du protocole.
- Organisation par couche à la racine (`data/`, `domain/`, `presentation/` pour toute
  l'application) : disperse une
  fonctionnalité dans trois dossiers et empêche de voir ce qu'elle dépend.
- Architecture complète avec cas d'usage pour chaque appel : de la cérémonie sans bénéfice ici.
- `get_it` : une dépendance globale de plus, là où l'injection par constructeur suffit.

## Conséquences

- Positif : le moteur de la partie se teste sans Flutter ; les règles de dépendance sont vérifiées
  par un test comme
  le sont celles de l'API par `dependency-cruiser` ; une fonctionnalité se lit d'un seul dossier.
- Négatif : plus de fichiers (mappers, interfaces) que dans une application plus simple ; le test
  d'architecture
  s'appuie sur une analyse textuelle des imports, qu'il faut maintenir si la mise en page change.
- Limite assumée : le test d'architecture ne distingue pas l'interface d'une implémentation dans
  `data` : la règle
  "l'application ne dépend que des interfaces de `data`" reste une convention de relecture.
- La spécification doit remplacer Riverpod par Bloc (schéma du §3.1, ligne de l'ADR 002 au §4,
  paquets du §9).

## À réviser si

Une fonctionnalité a besoin de l'`application` ou de la `presentation` d'une autre : c'est le signe
qu'un morceau du
domaine doit être remonté ou qu'une fonctionnalité est mal découpée.
