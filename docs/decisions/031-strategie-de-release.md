# ADR 031 : versions séparées pour l'application et le serveur

**Statut : Acceptée**

## Contexte

L'application et le serveur vivent dans le même dépôt mais n'évoluent pas au même rythme.

## Décision

- Deux séries de tags : `mobile-vX.Y.Z` et `api-vX.Y.Z`, chacune avec son workflow.
- La version du tag est celle déclarée par le composant publié.
- Le serveur reste compatible avec les applications déjà installées. Un changement cassant passe par
  une nouvelle version des routes ou du protocole.
- Quand les deux changent, le serveur est publié en premier.

## Alternatives écartées

- Version commune : republie un composant qui n'a pas changé.

## Limites

- La compatibilité entre versions n'est pas vérifiée automatiquement.
- Les notes d'une release peuvent citer des commits de l'autre composant.
