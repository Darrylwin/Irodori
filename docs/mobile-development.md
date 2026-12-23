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

Les fichiers `.env` sont compilés dans l'application : n'y mettre aucun secret.

## Lancer

Démarrer le serveur (`docker compose up --build`), puis `just mobile-run` (émulateur) ou
`just mobile-run-device` (appareil USB).

## Logo

`just mobile-logo` régénère les images, l'icône et l'écran de lancement. Les ressources Android
produites sont commitées.

## Release

1. Créer la clé une seule fois, hors du dépôt, et la sauvegarder :
   `keytool -genkeypair -v -keystore irodori-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias irodori`
2. Copier `apps/mobile/android/key.properties.example` en `key.properties` et le remplir.
3. `just mobile-apk https://votre-domaine`
4. Conserver `apps/mobile/build/symbols` avec la version : il sert à lire les traces d'erreur.

Sans `key.properties`, l'APK est signé avec la clé de debug : il ne doit pas être distribué.
