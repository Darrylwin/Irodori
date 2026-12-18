# Politique de sécurité

## Versions concernées

Le projet est en développement actif. Seule la branche `main` est maintenue : les correctifs de
sécurité y sont appliqués, aucune version antérieure n'est corrigée.

## Signaler une vulnérabilité

Ne publiez pas de vulnérabilité dans une issue ou une pull request publique.

Utilisez le signalement privé de GitHub : onglet **Security** du dépôt, puis **Report a
vulnerability**. Indiquez :

- ce que vous avez observé et l'impact que vous lui attribuez ;
- les étapes pour le reproduire (requêtes, messages Socket.IO, version ou commit concerné) ;
- si possible, une piste de correction.

## Ce que vous pouvez attendre

- Un accusé de réception sous 7 jours.
- Une première évaluation (confirmée, non confirmée, hors périmètre) sous 14 jours.
- Un correctif dans `main` dès qu'il est prêt, puis une mention dans les notes du commit. Le nom
  du découvreur est cité s'il le souhaite.

Ce sont des objectifs d'un projet maintenu par une personne, pas des engagements contractuels.

## Périmètre

Dans le périmètre : l'API REST, la gateway temps réel, l'authentification, la gestion des salles
et invitations, les scripts Redis, les migrations et contraintes SQL, les images Docker et la
configuration de la CI.

Hors périmètre :

- les limites assumées et documentées dans le [README](../README.md) et dans les
  [ADR](../docs/decisions) (par exemple : aucune vérification d'e-mail, instance unique,
  perte possible d'environ une seconde d'événements) ;
- les attaques par déni de service volumétrique ;
- les vulnérabilités des dépendances sans chemin d'exploitation dans ce projet (Dependabot et
  `npm audit` les remontent déjà).

## Pour les contributeurs

Ne committez jamais de secret (`.env`, jetons, clés). Les journaux ne doivent jamais contenir de
mot de passe, de jeton ni de lien d'invitation complet.
