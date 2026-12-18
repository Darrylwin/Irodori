# ADR 005 : persistance par journal en ajout seul

**Statut : Acceptée**

## Décision

- Source de vérité à long terme : une table d'événements dans PostgreSQL, en ajout seul, clé
  unique `(room_id, seq)`, payload JSONB, une ligne par événement.
- Chemin d'écriture : commande validée, puis opération atomique Redis (grille, séquence, ajout
  au stream de la salle), puis diffusion aux clients, puis un worker lit le stream par groupe
  de consommateurs et insère dans PostgreSQL par lots avant d'acquitter et d'élaguer le stream.
- On diffuse après l'écriture dans Redis, jamais avant : personne ne voit un événement
  susceptible de disparaître.
- Les événements enregistrent des résultats (cases, couleurs finales, valeurs précédentes), pas
  des intentions.
- L'éphémère (curseurs, présence) reste hors journal.
- Pas de snapshots persistés au départ : la grille vivante est dans Redis, le journal permet de
  la reconstruire. On n'en ajoute que si la reconstruction devient mesurablement lente.

## Alternatives rejetées

- Tout écrire synchronement dans PostgreSQL : ajoute de la latence sur le chemin chaud.
- Tampon en mémoire du processus : perdu au moindre crash.

## Conséquences

- La livraison vers PostgreSQL est « au moins une fois » : l'insertion doit être idempotente (la clé unique et
  l'ignorance des doublons s'en chargent).
- L'historique en base a quelques secondes de retard sur Redis ; la salle active lit Redis.
- Le timelapse se calcule en relisant le journal par ordre de séquence.
- La durée de conservation des journaux est une décision ouverte.
