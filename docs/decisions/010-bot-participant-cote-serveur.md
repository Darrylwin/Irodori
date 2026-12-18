# ADR 010 : bot participant côté serveur

**Statut : Acceptée** (principe). Comportement proposé.

## Décision

Le bot est un module du back-end, pas un client spécial. Il émet des commandes par exactement le
même chemin que les connexions humaines : mêmes validations, mêmes limites de débit, même
séquençage. Il n'a aucun accès direct à l'état. S'il avait besoin d'un raccourci, ce serait le
signe d'un protocole mal conçu.

## Comportement proposé

- Déclencheur : un joueur se déconnecte en pleine partie. Après un court délai de grâce, le bot
  reprend sa zone de travail (les cases autour de sa dernière activité) et rend la main si le
  joueur revient.
- Il peint les cases incorrectes de cette zone à une cadence plafonnée, proche d'un rythme
  humain, pour ne pas finir la partie à la place des joueurs.
- Il est affiché comme un bot, jamais déguisé en joueur.
- Il ne compte pas dans la limite de 5 joueurs et ne détient jamais le rôle d'hôte : si l'hôte
  part, le rôle passe à un humain (ADR 009).
- Ses actions suivent les règles d'annulation habituelles, mais aucun humain ne peut les annuler.

## Conséquences

Le bot est aussi un outil de test : il simule des joueurs pour les tests d'intégration et de
charge. Plus tard, une stratégie plus fine est possible sans toucher au protocole.
