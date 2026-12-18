# ADR-018 : Alertes d'audit acceptées liées à Prisma 6

**Statut : Acceptée**

**Date :** 18 décembre 2026

## Contexte

Le job `audit` de la CI lance `npm audit --omit=dev --audit-level=high`. Il échoue à cause de quatre alertes de sévérité
`high`, toutes issues de la chaîne du CLI Prisma 6 :

| Paquet                   | Avis                | Nature                                                                 |
|--------------------------|---------------------|------------------------------------------------------------------------|
| `deepmerge-ts` (< 8.0.0) | GHSA-ggr8-5vv4-36mx | Épuisement de pile lors de la fusion d'objets récursifs                |
| `effect` (<= 3.22.0)     | GHSA-7589-6fvf-x4pw | ReDoS dans l'expression régulière compilée de `Schema.TemplateLiteral` |
| `@prisma/config`         | transitif           | Dépend des deux paquets ci-dessus                                      |
| `prisma` (6.13 à 7.10)   | transitif           | Dépend de `@prisma/config`                                             |

Bien que `prisma` soit une dépendance de développement du projet, `@prisma/client` le déclare comme dépendance de pair
optionnelle : npm l'inclut donc dans l'arbre de production et `--omit=dev` ne l'écarte pas.

La correction proposée par npm (`npm audit fix --force`) installe Prisma 7, un changement cassant.

## Décision

1. **Conserver Prisma 6** (choix du propriétaire, voir ADR-002). Aucune montée de version dans le seul but de faire
   taire l'audit.
2. **Abaisser le seuil bloquant** du pas `npm audit --omit=dev` de `high` à `critical` dans la CI. Toute alerte
   `critical` sur une dépendance de production fait échouer le build.
3. **Conserver un second pas informatif** (`--audit-level=high`, `continue-on-error: true`) pour que les alertes
   acceptées restent visibles dans les journaux de la CI.
4. **Ne jamais utiliser `npm audit fix --force`** sur ce dépôt tant que la migration vers Prisma 7 n'est pas décidée.

## Raisons

- Les paquets vulnérables appartiennent au CLI Prisma (`generate`, `migrate`, seed). Ils lisent le `schema.prisma` du
  dépôt, un fichier maîtrisé, jamais une entrée venant d'un joueur ou d'un client.
- Les deux failles exigent une entrée hostile : un graphe d'objets récursif pour `deepmerge-ts`, une chaîne conçue pour
  un schéma à gabarit de littéral pour `effect`. Le serveur en fonctionnement ne les atteint pas.
- Le conteneur d'exécution est construit avec `npm ci --omit=dev --ignore-scripts` puis reçoit uniquement le client
  généré : le chemin chaud (Redis, Socket.IO, scripts Lua) ne charge pas ces paquets.
- Prisma 7 modifie la configuration (`prisma.config.ts`), le générateur, la déclaration du seed et l'accès à la base.
  Cette migration mérite sa propre tâche, ses tests et son ADR, pas un correctif forcé.

## Alternatives écartées

- **`npm audit fix --force`** : installe Prisma 7 sans préparation, casse le seed, le générateur et la migration
  initiale.
- **Désactiver l'audit** : supprime aussi la protection contre les alertes réellement exploitables.
- **Fichier d'exceptions par avis** : npm n'en gère pas nativement. Un outil tiers ajouterait une dépendance pour un cas
  temporaire.
- **Surcharges (`overrides`) de `deepmerge-ts` et `effect`** : forcer des versions non prévues par Prisma 6 risque de
  casser le CLI de façon silencieuse.

## Conséquences

**Positives :** la CI redevient verte sans dette technique cachée ; les alertes restent visibles dans le second pas ; la
décision est tracée et datée.

**Négatives et risques :**

- Une alerte `high` future sur une dépendance de production ne bloquera plus la CI. Mitigation : le pas informatif la
  montre, et il faut le relire à chaque PR qui touche aux dépendances.
- Les alertes acceptées couvrent uniquement les quatre paquets du tableau. Toute autre alerte `high` doit être traitée
  normalement, pas ajoutée à cette liste sans nouvel ADR.

## À réviser si

- Le projet migre vers Prisma 7 (les alertes disparaissent d'elles-mêmes : remonter le seuil à `high` et passer cet ADR
  en « Remplacée »).
- Un correctif de `deepmerge-ts` (8.0.0 ou plus) ou d'`effect` devient compatible avec Prisma 6.
- Une des deux failles devient exploitable depuis une entrée non maîtrisée (par exemple si le projet charge un schéma ou
  une configuration fournis par un utilisateur).
- Le serveur d'exécution commence à importer `prisma` ou `@prisma/config` au démarrage.
