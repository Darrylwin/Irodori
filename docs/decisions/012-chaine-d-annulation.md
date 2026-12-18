# ADR 012 : chaîne d'annulation

**Statut : Acceptée**. Précise la mécanique de l'ADR 007.

## Contexte

L'annulation d'un geste doit rendre à chaque case la valeur d'avant le geste, sans toucher aux
cases qu'un autre joueur a écrites depuis. La première version écrivait le `seq` de l'annulation
dans `cellseq` (le `seq` de la dernière écriture de la case). Deux gestes d'un même joueur qui se
chevauchent sur une même case devenaient alors inannulables : après la première annulation, la
case portait le `seq` de l'annulation, que plus aucun registre ne reconnaissait. Peindre A puis B
sur la même case et annuler deux fois ne redonnait pas la valeur initiale.

## Décision

Le registre de geste (`room:{id}:act:{pid}:{actionId}`) garde, pour chaque case écrite par le
geste, `premièrePrev:dernierSeq:seqAvantGeste` :

- `premièrePrev` : valeur de la case avant la première écriture du geste ;
- `dernierSeq` : `seq` de la dernière écriture du geste sur cette case ;
- `seqAvantGeste` : valeur de `cellseq` avant la première écriture du geste.

À l'annulation, une case n'est touchée que si `cellseq[i] == dernierSeq` (personne n'a écrit
dessus depuis). Dans ce cas, elle reçoit `premièrePrev` dans la grille et `seqAvantGeste` dans
`cellseq` (et non le `seq` de l'annulation). Un geste plus ancien du même joueur sur la même case
redevient donc annulable, et une case réécrite par un autre est laissée intacte.

Précision apportée par l'implémentation du moteur : `cellseq` est rendu à `seqAvantGeste` dès que
`cellseq[i] == dernierSeq`, que la valeur de la case change ou non. Un geste qui finit sur la
valeur de départ (peindre 3 puis 2 sur une case qui valait 2) laissait sinon `cellseq` au `seq` du
geste et bloquait le geste plus ancien.

## Alternatives écartées

- Écrire le `seq` de l'annulation dans `cellseq` : casse la chaîne (voir le contexte).
- Garder une pile de valeurs par case : plus de données en Redis pour le même résultat.
- Annulation globale ou restauration aveugle : écartées par l'ADR 007.

## Conséquences

- Invariant testé : peindre A puis B sur la même case, puis annuler deux fois, redonne la valeur
  initiale ; une case écrite par un autre après le geste n'est jamais modifiée. Les propriétés du
  moteur le comparent à un modèle de référence écrit indépendamment des scripts.
- L'annulation peut être partielle, voire sans effet : le résultat porte `restored`, le nombre de
  cases réellement restaurées.
- Limite : la clé du geste est construite à partir d'un préfixe passé en `ARGV` dans `undo.lua`
  (Redis non clusterisé).
