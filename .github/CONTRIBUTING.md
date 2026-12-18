# Contribuer à Irodori

Merci de l'intérêt porté au projet. Irodori est un projet de portfolio : l'architecture est
décidée par son propriétaire et documentée dans les [ADR](../docs/decisions). Avant une
contribution importante, ouvrez une issue pour en discuter.

Lisez d'abord [ARCHITECTURE.md](ARCHITECTURE.md), puis [docs/protocol.md](../docs/protocol.md) et
[docs/data-model.md](../docs/data-model.md).

## Ce qui demande un accord préalable

Ouvrez une issue avant de modifier :

- le protocole client/serveur (`docs/protocol.md`, `src/protocol/`) ;
- le schéma de données (`schema.prisma`, `constraints.sql`) ;
- un principe ou une décision d'architecture (ADR) ;
- ou d'ajouter une dépendance structurante ou une fonctionnalité hors périmètre.

Changer d'avis sur une décision passe par un nouvel ADR qui remplace l'ancien, jamais par la
réécriture de l'ancien.

## Environnement

Prérequis : Node 24 (`.nvmrc`), npm, Docker, [just](https://github.com/casey/just).

```
just install
docker compose up -d postgres redis
```

La procédure complète est dans le [README](../README.md).

## Méthode de travail

- Une tâche = une branche créée depuis un `main` à jour : `git switch -c feat/nom`.
- Un commit par tâche, puis **squash merge** dans `main`, puis suppression de la branche.
- Commits en anglais, [Conventional Commits](https://www.conventionalcommits.org) : `feat:`,
  `fix:`, `test:`, `chore:`, `docs:`.
- Code, identifiants et messages techniques en anglais. Documentation et ADR en français.
- Pas de tiret cadratin (le long tiret) dans les textes et commentaires.

## Règles de code

- TypeScript `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`.
- Aucun `any`, aucun `as` non justifié : les frontières (JSON, réponses Redis) sont validées avec
  zod.
- Imports relatifs avec le suffixe `.js` (ESM).
- Commentaires sur le pourquoi et les invariants, jamais sur l'évident. Pas de code mort, pas de
  `TODO` ni de stub, pas de test désactivé (`skip`, `only`).
- Le serveur est l'autorité : ne jamais faire confiance au client, dériver l'identité du jeton.
- Un événement enregistre un résultat, pas une intention.
- Pas de transaction PostgreSQL ouverte pendant un appel Redis.
- Une hypothèse est marquée `// ASSUMPTION:` et signalée dans la pull request.

## Avant d'ouvrir une pull request

Tout doit passer, avec zéro avertissement de lint :

```
just api-format
just api-lint
just api-typecheck
just api-deps
just api-test
docker compose up -d redis
just api-test-integration
just api-build
```

La CI exécute les mêmes contrôles. Une pull request ne fusionne que si tout est vert.

Une tâche est terminée quand : le code est écrit, les tests sont verts, la documentation et les
ADR concernés sont à jour dans le même commit, la migration est fournie si le schéma change, et
aucune hypothèse n'est restée implicite. Ne déclarez jamais un test vert ou une performance
atteinte sans l'avoir mesuré.

## Tests

- Chaque comportement est testé. Les tests sont déterministes : un test instable est un bug.
- En intégration, pas de mock qui masque PostgreSQL ou Redis : les tests utilisent un vrai Redis (base logique 15) et
  des conteneurs PostgreSQL jetables.
- Les propriétés (`fast-check`) ont une graine fixe : `PROP_SEED` et `PROP_RUNS` permettent
  d'explorer.

## Sécurité

Ne signalez pas une vulnérabilité dans une issue publique : voir [SECURITY.md](SECURITY.md).

## Licence

En contribuant, vous acceptez que votre contribution soit publiée sous la licence du projet,
[GNU AGPL v3](../LICENSE). Les puzzles ont leurs propres licences, consignées dans
`apps/api/content/puzzles/LICENSES.md` : toute image ajoutée doit être sous licence libre (CC0, domaine public, CC-BY
avec attribution) ou créée pour le projet.

## Code de conduite

Ce projet suit le [code de conduite](CODE_OF_CONDUCT.md).
