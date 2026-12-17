# Modèle de données

Le schéma de référence est `apps/api/prisma/schema.prisma` et `apps/api/prisma/constraints.sql`
(contraintes CHECK, index partiels, triggers). Ce document décrit ce que ces fichiers ne disent pas.
Il est complété à chaque tâche qui touche les données.

## Codec de grille

Une seule représentation pour toutes les grilles (cible, peinte, résultat, protocole, client) :
un texte d'un caractère par case, alphabet `0123456789abcdefghijklmnopqrstuvwxyz`, ligne par ligne.
Indice `i = y * largeur + x`. `0` : case vide (grille peinte) ou non peignable (cible).
`1` à `35` : numéro de couleur.

Implémentation : `apps/api/src/common/grid-codec.ts`. Les cas communs avec le client Dart sont dans
`contracts/fixtures/grid-codec.json`.

## Fichier puzzle

Les puzzles sont des fichiers `apps/api/content/puzzles/*.json`, validés par
`apps/api/src/modules/puzzles/puzzle-file.schema.ts` (objet strict : un champ inconnu est refusé).

Champs écrits à la main : `slug`, `version`, `title`, `description?`, `difficulty` (1 à 5), `tags?`,
`author`, `license`, `licenseUrl?`, `sourceUrl?`, `attribution?`, `palette`, `rows`.

Champs calculés, jamais écrits à la main : `width`, `height`, `colorCount`, `paintableCells`,
`targetGrid`, `contentHash`.

Règles : 8 à 128 lignes et colonnes, lignes de même longueur, numéros de palette contigus de 1 à K,
couleurs `#RRGGBB` en majuscules et distinctes, aucune case au-dessus de K, au moins une case
peignable. Licences acceptées : `CC0-1.0`, `PUBLIC-DOMAIN`, `ORIGINAL`, `CC-BY-4.0` (avec attribution).

## Empreinte de contenu

`contentHash` est le SHA-256 hexadécimal de `{largeur}x{hauteur}|{n:HEX,...triés par n}|{grille}`.
Le HEX est écrit tel que stocké, avec son `#`. Seul le contenu jouable est haché : titre, auteur,
licence et autres métadonnées n'en font pas partie.

## Seed

`npm run db:seed` (ou `just api-db-seed`) charge le catalogue. Il est idempotent :

1. même `(slug, version)` et même empreinte : rien à faire ;
2. même `(slug, version)` et empreinte différente : erreur, il faut publier une nouvelle version ;
3. même empreinte sous un autre `(slug, version)` : erreur ;
4. sinon : création en DRAFT, insertion de la palette puis passage en PUBLISHED, dans une seule transaction.

Un puzzle publié est immuable (trigger). Corriger la grille ou la palette d'un puzzle passe par une
nouvelle version.
