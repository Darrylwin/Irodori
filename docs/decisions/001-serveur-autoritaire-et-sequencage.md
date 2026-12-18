# ADR 001 : serveur autoritaire avec séquençage par salle

**Statut : Acceptée**

## Contexte

Plusieurs joueurs modifient le même canevas avec des latences différentes et des reconnexions.
Tous doivent finir par voir exactement le même résultat.

## Décision

Les clients envoient des commandes (des intentions). Le serveur les valide, leur attribue un
numéro de séquence strictement croissant propre à la salle, applique le résultat à l'état, puis
diffuse l'événement résultant. L'ordre de séquence fait foi : pour une même case, le dernier
événement séquencé l'emporte. Les clients affichent leurs propres gestes immédiatement (rendu
optimiste), puis s'alignent sur les événements reçus.

## Alternatives rejetées

- CRDT ou transformation opérationnelle : ils résolvent la fusion sans autorité centrale et le
  travail hors-ligne, deux besoins que nous n'avons pas, pour un coût élevé en complexité.
- Pair-à-pair : aucune garantie d'ordre ni de validation.

## Conséquences

- Positif : la convergence est simple à démontrer (même séquence, même état), et le replay, le
  timelapse et l'audit sortent gratuitement du journal.
- Négatif : le serveur est un point unique de séquençage (voir ADR 004), et une action n'est
  officielle qu'après un aller-retour réseau (atténué par le rendu optimiste). Le travail
  hors-ligne est exclu.

## À réviser si

Le hors-ligne devient un objectif, ou si l'on passe à plusieurs instances sans routage par salle.
