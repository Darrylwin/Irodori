# ADR 032 : configuration des plateformes mobiles

**Statut : Acceptée**

## Contexte

La grille est conçue pour un téléphone tenu en portrait. Personne n'a de Mac pour essayer iOS.

## Décision

- Portrait seul sur les deux plateformes. iOS vise l'iPhone seul.
- Une version release n'accepte qu'une adresse de serveur en https, vérifiée par l'application.
- Aucune donnée de l'application n'est sauvegardée ni transférée vers un autre appareil.
- La CI compile iOS sans signature sur un runner macOS.

## Alternatives écartées

- Compter sur les règles de trafic en clair d'Android et d'iOS : elles ne s'appliquent pas aux
  connexions ouvertes par Dart.
- iPad : il demande toutes les orientations ou le plein écran obligatoire.

## Limites

- Sur grand écran, Android 16 ignore le verrouillage en portrait.
- La compilation iOS ne prouve pas que l'application fonctionne sur un iPhone.
- Sur iPad, l'application s'affiche en mode de compatibilité iPhone.
