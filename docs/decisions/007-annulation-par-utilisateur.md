# ADR 007 : annulation par utilisateur

**Statut : Acceptée** (principe). Mécanique proposée, précisée par l'ADR 012.

## Décision

Chaque joueur n'annule que ses propres actions. Une action est l'ensemble des lots partageant un
même `actionId` (un geste, du doigt posé au doigt levé). L'annulation est une commande
`action.undo`. Le serveur restaure la valeur précédente de chaque case de l'action, uniquement
si la valeur courante est encore celle écrite par cette action. Les cases repeintes par quelqu'un
d'autre depuis ne sont pas touchées. Le serveur émet un événement de résultat explicite (liste de
cases et de couleurs), comme n'importe quel autre.

## Limites

Les 20 dernières actions par joueur (à calibrer). Pas de « refaire » au MVP.

## Alternatives rejetées

- Annulation globale : elle effacerait le travail des autres.
- Restauration aveugle : elle écraserait ce que d'autres ont peint depuis.

## Conséquences

Le serveur conserve, pour chaque action, les valeurs précédentes (dans l'événement persisté, non
diffusées). L'annulation étant un événement, elle apparaît dans le journal et le timelapse. Elle
peut être partielle, voire sans effet : l'interface doit l'indiquer.
