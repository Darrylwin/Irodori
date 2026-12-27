# Développement mobile

## Prérequis

fvm, just, Node 24, Android SDK, JDK 17. La version de Flutter est figée dans `.fvmrc`.

```
fvm use 3.50.2 --force
cp apps/mobile/.env.example apps/mobile/.env
cp apps/mobile/.env.device.example apps/mobile/.env.device
just mobile-install
just mobile-generate
```

Les fichiers `.env` servent au développement. Ils sont compilés dans l'application : n'y mettre
aucun secret.

## Lancer

Démarrer le serveur (`docker compose up --build`), puis `just mobile-run` (émulateur) ou
`just mobile-run-device` (appareil USB).

## Logo

`just mobile-logo` régénère les images, les icônes et les écrans de lancement d'Android et d'iOS.
Les ressources produites sont commitées.

## iOS

La CI compile le projet sans signature (`flutter build ios --no-codesign`). L'application n'a
jamais été essayée sur un iPhone. Décisions : [ADR 032](decisions/032-plateformes-mobiles.md).

## Release

Un tag `mobile-vX.Y.Z` lance `release-mobile.yml` : APK signé, symboles envoyés à Sentry, release
GitHub. Stratégie : [ADR 031](decisions/031-strategie-de-release.md).

Réglages du dépôt (Settings, Secrets and variables, Actions) :

| Nom                         | Type     | Contenu                                  |
|-----------------------------|----------|------------------------------------------|
| `API_BASE_URL`              | variable | Adresse https du serveur                 |
| `SENTRY_DSN`                | secret   | DSN du projet Sentry                     |
| `SENTRY_AUTH_TOKEN`         | secret   | Jeton d'organisation Sentry              |
| `ANDROID_KEYSTORE_BASE64`   | secret   | Fichier `.jks` encodé en base64          |
| `ANDROID_KEYSTORE_PASSWORD` | secret   | Mot de passe de la clé (alias `irodori`) |

La clé est créée une seule fois, hors du dépôt, et sauvegardée. La perdre empêche de mettre à jour
une application déjà installée.

Publier :

1. Dans `pubspec.yaml`, augmenter `version` (`X.Y.Z+N`, `N` augmente à chaque publication).
2. Fusionner dans `main`.
3. Depuis `main` à jour, avec la même version `X.Y.Z` :

```
git tag mobile-v0.1.0
git push origin mobile-v0.1.0
```

Une version release refuse de démarrer si l'adresse du serveur n'est pas en https.

`just mobile-apk <url>` construit un APK en local, pour vérification. Sans
`android/key.properties`, il est signé avec la clé de debug : il ne doit pas être distribué.

## Rapports de crash

Sentry n'est actif que si `SENTRY_DSN` est fourni au build. Décision et limites :
[ADR 030](decisions/030-rapports-de-crash.md).
