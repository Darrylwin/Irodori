# ADR 029 : élargissement du catalogue

**Statut : Acceptée**. Complète l'ADR 026.

## Contexte

L'ADR 026 visait 5 à 8 puzzles. Ce choix est trop restreint pour rejouer.

## Décision

Le catalogue passe à 24 puzzles. Les ajouts sont des dessins en 16x16, de 5 à 8 couleurs, créés
pour le projet (licence `ORIGINAL`), écrits directement au format des fichiers puzzle.

## Conséquences

- Tous les ajouts sont de difficulté 1.
- La liste `GET /v1/puzzles` n'est pas paginée : à revoir si le catalogue grossit beaucoup.
