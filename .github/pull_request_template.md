## Résumé

Ce que fait cette PR et pourquoi, en quelques phrases.

Ticket lié : closes #

## Type de changement

- [ ] `feat` : nouvelle fonctionnalité
- [ ] `fix` : correction de bug
- [ ] `test` : ajout ou correction de tests
- [ ] `docs` : documentation ou ADR uniquement
- [ ] `chore` : outillage, dépendances, configuration
- [ ] `refactor` : sans changement de comportement

## Vérification

Commandes lancées et résultats réels :

```text
just check
```

Tests ajoutés ou modifiés :

-

## Checklist

- [ ] Branche créée depuis un `main` à jour, un seul commit en Conventional Commits (en anglais)
- [ ] Tests verts (unitaires, intégration, e2e selon le cas)
- [ ] Lint à zéro avertissement, format et typecheck passent
- [ ] Documentation à jour dans ce même commit (`docs/protocol.md`, `docs/data-model.md`)
- [ ] ADR ajouté ou mis à jour si une décision d'architecture change
- [ ] Migration ajoutée si le schéma change (aucune migration existante modifiée)
- [ ] Aucun secret, jeton ni lien d'invitation dans le code, les tests ou les journaux
- [ ] Aucune hypothèse non signalée (`// ASSUMPTION:` listées ci-dessous)
- [ ] Pas de code mort, de `TODO`, de test désactivé (`skip`, `only`)

## Changements de contrat

Coche si applicable et détaille.

- [ ] Protocole modifié (REST ou temps réel), fixtures mises à jour
- [ ] Schéma de données modifié
- [ ] Nouvelle dépendance ajoutée (justification) :

## Écarts, hypothèses et limites

- Hypothèses (`// ASSUMPTION:`) :
- Écarts avec le comportement attendu et justification :
- Limites assumées introduites ou rappelées :

## Risques restants

Ce qui n'a pas pu être vérifié (par exemple un test non exécutable dans l'environnement) et ce qu'il faudra surveiller.
