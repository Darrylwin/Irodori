# ADR 006 : modèle de jeu, coloriage par numéros sur grille

**Statut : Acceptée** (règles de détail proposées). Remplace le choix provisoire « dessin au
trait verrouillé ».

## Contexte

Le dessin libre lasse vite. Deux modèles ont survécu à la discussion :

- **A.** Coloriage libre d'un dessin au trait verrouillé : pinceau, seau de peinture, canevas
  raster.
- **B.** Coloriage par numéros : une image cible réduite en grille N×N avec une palette de K
  couleurs ; chaque case affiche son numéro et les joueurs la peignent.

| Critère                    | A. Dessin au trait + peinture libre          | B. Coloriage par numéros sur grille    |
|----------------------------|----------------------------------------------|----------------------------------------|
| Objectif de jeu            | Aucun : on s'arrête quand on veut            | Progression mesurable (cases justes)   |
| Données échangées          | Trajets de pinceau, remplissages             | Cases et couleurs (entiers)            |
| Conflits                   | Dépendent de l'ordre et du rendu             | Dernier écrit gagne, par case          |
| Annulation                 | Ambiguë avec les remplissages                | Restauration de cases                  |
| Bot                        | Exige remplissage et analyse d'image serveur | Connaît la cible, peint les manquantes |
| Divergence entre appareils | Possible (rendu raster, anticrénelage)       | Impossible (entiers)                   |
| Tests                      | Difficiles (comparaison de pixels)           | Simples (l'état est un tableau)        |
| Liberté créative           | Élevée                                       | Faible (reproduction guidée)           |
| Charge côté Flutter        | Forte (canevas, remplissage)                 | Modérée (grille, zoom)                 |

## Décision

Mode B pour le MVP. La salle porte un champ `mode` ; le mode A pourra être ajouté plus tard avec
de nouveaux types d'événements, sans changer l'enveloppe du protocole.

## Règles proposées

- Grille de 48×48 à 64×64 (à fixer après un essai sur téléphone), palette d'au plus 16 couleurs.
- Un joueur peut peindre n'importe quelle case avec n'importe quelle couleur de la palette.
  Aucune case n'est verrouillée : cela garde l'annulation simple.
- La progression est le pourcentage de cases dont la couleur correspond à la cible. La salle se
  termine à 100 % ou par décision de l'hôte.
- Pas de seau de peinture au MVP. S'il vient, il sera calculé côté serveur sur la grille.
- Les puzzles viennent d'un catalogue fourni par le projet, produit par un script en ligne de
  commande (`tools/ingest-puzzle`) : image, réduction, quantification en palette, grille JSON.
  Images libres de droits (domaine public, CC0) ou créées pour le projet. Aucun téléversement
  par les utilisateurs au MVP, donc pas de modération d'images.

## Fabrication d'un puzzle

Le script `tools/ingest-puzzle` (TypeScript, bibliothèque `sharp`) suit cinq étapes : recadrer
l'image en carré, la réduire à la taille de la grille, regrouper ses couleurs en 8 à 16 (quantification), éliminer les
cases isolées, puis écrire un fichier JSON (titre, taille,
palette, auteur, licence, URL source, cases en une chaîne d'un caractère par case). Les
illustrations à aplats de couleurs conviennent ; les photos avec visages ou dégradés donnent un
résultat sale à cette résolution.

## Sources des images

Domaine public ou CC0, pixel art ou dessins faits pour le projet, motifs générés par code. La
licence est vérifiée fichier par fichier et consignée dans le JSON. Les images générées par IA
exigent de vérifier leurs conditions d'usage avant tout emploi. Cible du MVP : 5 à 8 puzzles.

## Diffusion

Les JSON sont versionnés dans le dépôt et chargés dans une table `puzzles` par un seed.
`GET /puzzles` liste le catalogue, `POST /rooms { puzzleId }` crée une salle. À la connexion, le
client reçoit la grille cible et la palette ; ce n'est pas un secret, puisque les numéros sont
affichés. Le serveur garde la cible en lecture seule pour calculer la progression et guider le
bot. La grille peinte part vide.

## Hors MVP

L'import d'une photo par l'utilisateur : il demanderait de la modération d'images et un calcul
d'image sur un serveur Node mono-thread.

## Effets sur les autres ADR

La grille vivante (quelques milliers d'octets dans Redis) sert d'état de reprise : une
reconnexion reçoit la grille et la séquence, sans rejouer le journal. Il n'y a pas de phase
provisoire d'un trait : chaque lot de cases est un événement séquencé (ADR 008).

## Conséquences négatives

Moins de liberté artistique. Les cases sont petites sur un téléphone : zoom et déplacement
indispensables, côté client uniquement. Le concept ressemble à d'autres projets de pixel art
collaboratif : la différenciation vient de la coopération guidée, du bot, du timelapse et de la
rigueur du protocole.

## Si le mode A est préféré

ADR 007 et 008 sont à réécrire. Les ADR 001 à 005 et 009 à 011 tiennent, mais le bot (ADR 010)
demande alors une analyse du dessin côté serveur.
