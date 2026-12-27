# ADR 030 : rapports de crash avec Sentry

**Statut : Acceptée**

## Contexte

Une erreur sur le téléphone d'un joueur est invisible : le journal local n'est lu par personne.

## Décision

- `sentry_flutter`, initialisé dans `lib/app/observability`, seule couche qui le connaît.
- Actif seulement si `SENTRY_DSN` est fourni au build. Un clone, les tests et la CI de vérification
  n'envoient rien.
- Aucune donnée personnelle par défaut, aucune capture d'écran, pas de traces de performance ni de
  Session Replay.
- Les jetons d'invitation, les jetons de session et les adresses e-mail sont masqués avant l'envoi
  des erreurs Dart.
- Symboles Dart et table d'obfuscation envoyés par le workflow de release avec
  `sentry_dart_plugin`. Les secrets restent dans GitHub.

## Alternatives écartées

- Assistant d'installation Sentry : il modifie le code avec des réglages non choisis.
- Firebase Crashlytics : demande un projet Firebase et une configuration native.

## Limites

- Les erreurs métier attendues (`AppFailure`) ne sont pas remontées, y compris une réponse serveur
  illisible.
- Les traces Java ou Kotlin restent minifiées : la table R8 n'est pas envoyée.
- Le masquage ne s'applique pas aux crashs natifs.
- Des données techniques (modèle, version d'Android, trace) partent vers un service tiers, hébergé
  en Europe.
