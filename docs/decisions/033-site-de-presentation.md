                                                                    # ADR 033 : site de présentation

**Statut : Acceptée**. Complète l'ADR 031.

## Contexte

Le projet a besoin d'une page qui le présente, permet de l'essayer et de télécharger
l'application.

## Décision

- `apps/web` : Next.js, TypeScript, Tailwind, sans dépendance d'exécution supplémentaire.
- Français et anglais par segment d'URL, avec des dictionnaires typés.
- La démonstration est simulée dans le navigateur à partir d'un puzzle du catalogue.
- Le contrat OpenAPI, le puzzle et les captures sont lus à leur place dans le dépôt, sans copie.
  La racine de build est donc celle du dépôt.
- Téléchargement : la plus haute version parmi les releases `mobile-vX.Y.Z` qui ont un APK,
  relue toutes les heures.
- Déploiement continu sur Vercel depuis `main`. Le site n'a ni version ni release, car aucune
  ancienne version ne reste en service.

## Alternatives écartées

- Bibliothèque de traduction et Swagger UI : des dépendances pour un besoin réduit.
- Image Docker et hébergement sur le VPS : plus d'exploitation, sans gain pour un site statique.
- Tags `web-v*` : un numéro à maintenir qui ne sert à personne.

## Limites

- Vercel déploie sans attendre la CI : la protection de `main` doit exiger le check `CI`.
- L'appel à GitHub se fait sans jeton. En cas de refus, le site garde la dernière page générée ou
  renvoie vers la page des releases.
- La démonstration simplifie le jeu : fond prérempli, bot sans zone.
