# ADR 008 : diffusion pendant le geste, présence éphémère

**Statut : Acceptée** (comportement). Paramètres proposés.

## Décision

Les autres joueurs voient la peinture pendant le geste, pas à la fin. Le client regroupe les cases
touchées en lots émis environ toutes les 50 ms. Chaque lot est une commande ordinaire :
séquencée, persistée, diffusée. Il n'existe pas d'état provisoire. Seuls les curseurs et la
présence sont éphémères : diffusés sans séquence, jamais persistés, limités à une dizaine par
seconde et effacés à la déconnexion.

## Pourquoi

Supprimer l'état provisoire supprime une classe de bugs : l'aperçu visible qui ne devient jamais
réel, ou qui est écrasé au moment de la validation.

## Conséquences

Plus d'événements persistés : au pic, 5 joueurs à 20 lots par seconde donnent environ 100
événements par seconde par salle. C'est un ordre de grandeur confortable pour Redis, avec des
insertions groupées côté PostgreSQL, mais il doit être vérifié par un test de charge (le bot sert
à le simuler). La fréquence des lots est un compromis fluidité contre volume, à calibrer.
