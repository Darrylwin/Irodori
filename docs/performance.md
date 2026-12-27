# Performance mobile

## Objectif

Peindre et zoomer sans image de plus de 16 ms (60 images par seconde).

## Protocole

1. Appareil physique : un émulateur ne donne pas de mesure fiable.
2. `just mobile-run-device --profile`, puis ouvrir DevTools depuis le lien affiché.
3. Onglet Performance : peindre en continu 30 secondes, puis zoomer et déplacer 30 secondes,
   avec un second joueur ou le bot actif.
4. Refaire avec le plus grand puzzle du catalogue, et une fois avec TalkBack activé.

## Mesures

| Date | Appareil | Puzzle | Geste | Images au-delà de 16 ms | Pire image (ms) |
|------|----------|--------|-------|-------------------------|-----------------|

## Pistes si l'objectif est manqué

Dans l'ordre : réutiliser les `TextPainter` entre deux images, compter la progression à chaque
événement plutôt qu'à chaque instantané, éviter de copier la grille à chaque case.
