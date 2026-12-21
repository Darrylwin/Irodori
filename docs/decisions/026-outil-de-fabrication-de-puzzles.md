# ADR 026 : outil de fabrication de puzzles et catalogue

**Statut : Acceptée**

## Contexte

Le catalogue ne contenait que deux puzzles. Il faut un outil qui fabrique un fichier puzzle à partir d'une image, et un
catalogue de 5 à 8 puzzles dont la licence est sûre.

## Décision

- **Paquet indépendant** `tools/ingest-puzzle` (son `package.json`, son lockfile, ses tests, un job de CI). Il n'importe
  rien de `apps/api` : le contrat est le format du fichier puzzle, validé par le chargeur de l'API au seed et dans ses
  tests.
- **Une seule dépendance de production : `sharp`** (décodage, recadrage, redimensionnement). La quantification n'utilise
  pas `image-q` : k-means pondéré en espace Lab (CIE76), initialisation déterministe, écrit en TypeScript pur. Même
  image et mêmes options donnent le même fichier.
- **Chaîne** : charger (composition sur fond blanc, transparence éventuellement masquée) ; recadrer au centre et
  redimensionner ; quantifier en K couleurs ; numéroter par fréquence décroissante ; nettoyer les cases isolées (deux
  passes) ; retirer les couleurs inutilisées et renuméroter ; écrire le JSON ; rapport (couleurs, régions, part de
  cases isolées, avertissement au-delà de 1 %).
- **Difficulté** : `1 + (cases >= 1500) + (cases >= 3000) + (couleurs >= 10) + (couleurs >= 14)`.
  ASSUMPTION : "cases" désigne les cases peignables.
- **Catalogue** : les puzzles sont dessinés pour le projet (licence `ORIGINAL`, auteur "Projet Irodori"), en 16x16 et
  20x20, de 8 à 14 couleurs. Aucune image externe, donc aucune question de licence.
- **Plafond** : 16 couleurs par puzzle au MVP (le schéma en accepte 35).

## Alternatives écartées

- `image-q` : une dépendance de plus pour un résultat que le code propre donne de façon déterministe et testée.
- Images libres de droits téléchargées : licence à vérifier fichier par fichier, sans gain pour un catalogue de démo.

## Conséquences et limites

- Les grilles du catalogue (16 et 20) sont plus petites que la cible de 48 à 64 : la taille réelle reste à trancher
  après un essai sur téléphone. L'outil produit déjà du 48x48 ou du 64x64 pour ce test.
- Le chargeur de l'API est le seul garant du format : un fichier produit par l'outil se valide en lançant
  `just api-test`.
