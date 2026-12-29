# Irodori

Coloriage collaboratif par numéros, en temps réel : jusqu'à 5 personnes peignent la même image
en pixel art, chacune depuis son téléphone. Quand tout est juste, l'image apparaît.

[![CI](https://github.com/Darrylwin/Irodori/actions/workflows/ci.yml/badge.svg)](https://github.com/Darrylwin/Irodori/actions/workflows/ci.yml)
[![Mobile](https://img.shields.io/github/v/release/Darrylwin/Irodori?filter=mobile-v*&label=mobile)](https://github.com/Darrylwin/Irodori/releases?q=mobile)
[![API](https://img.shields.io/github/v/release/Darrylwin/Irodori?filter=api-v*&label=api)](https://github.com/Darrylwin/Irodori/releases?q=api)
[![Licence](https://img.shields.io/badge/licence-AGPL--3.0-orange)](LICENSE)
![Plateforme](https://img.shields.io/badge/plateforme-Android-3DDC84?logo=android&logoColor=white)

**[Voir le site et télécharger l'application](https://irodori-him.vercel.app)**

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/welcome.png" width="200" alt="Écran de premier lancement"><br><sub>Lancement</sub></td>
    <td align="center"><img src="docs/screenshots/puzzles.png" width="200" alt="Choix du puzzle"><br><sub>Choix du puzzle</sub></td>
    <td align="center"><img src="docs/screenshots/game.png" width="200" alt="Partie à plusieurs"><br><sub>Partie à plusieurs</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/invite.png" width="200" alt="Invitation à une salle"><br><sub>Invitation</sub></td>
    <td align="center"><img src="docs/screenshots/result.png" width="200" alt="Résultat de la partie"><br><sub>Résultat</sub></td>
    <td align="center"><img src="docs/screenshots/timelapse.png" width="200" alt="Timelapse"><br><sub>Timelapse</sub></td>
  </tr>
</table>

## Fonctionnalités

- Salles jusqu'à 5 joueurs, sur invitation par lien ou par code.
- Peinture et curseurs des autres visibles pendant le geste.
- Un bot reprend la zone d'un joueur absent.
- Annulation de ses propres gestes, sans toucher à ceux des autres.
- Bilan de fin de partie et timelapse.

## Sous le capot

```mermaid
flowchart LR
  app[Application Flutter] -- REST et Socket . IO --> server[Serveur NestJS]
  server --> redis[(Redis : état vivant)]
  server --> postgres[(PostgreSQL : données durables)]
```

- Le serveur est la seule autorité sur l'ordre et la validité des changements.
- Chaque événement enregistre un résultat : rejouer le journal redonne la même grille.
- Après une coupure, le client reprend avec son `seq` et son `epoch`.
- Humain ou bot, tout passe par le même chemin de commande.

| Dossier               | Contenu                                  |
|-----------------------|------------------------------------------|
| `apps/api`            | NestJS, Prisma, scripts Lua              |
| `apps/mobile`         | Flutter, Bloc                            |
| `apps/web`            | Site de présentation, Next.js            |
| `contracts`           | OpenAPI et exemples partagés             |
| `tools/ingest-puzzle` | Fabrication d'un puzzle depuis une image |

## Démarrer

Prérequis : Node 24, Docker, [just](https://github.com/casey/just), fvm pour le mobile.

Serveur complet (PostgreSQL, Redis, migrations, catalogue, API sur le port 3000) :

```
docker compose up --build
```

Application, sur un émulateur Android (sous Git Bash, `cp` au lieu de `Copy-Item`) :

```
Copy-Item apps/mobile/.env.example apps/mobile/.env
just mobile-install
just mobile-generate
just mobile-run
```

Site, sur le port 3001 :

```
cd apps/web
npm ci
npm run dev
```

## Qualité

| Partie | Vérification                                                                            |
|--------|-----------------------------------------------------------------------------------------|
| API    | `just check`, puis `just api-test-integration` avec Redis lancé                         |
| Mobile | `just mobile-check`                                                                     |
| Outil  | `just tools-check`                                                                      |
| Site   | dans `apps/web` : `format:check`, `lint`, `typecheck`, `test`, `build` (avec `npm run`) |

La CI ne lance que les parties modifiées. Un test de charge est disponible avec `just api-load`.

## Publication

- **Mobile :** un tag `mobile-vX.Y.Z` publie un APK signé par architecture (`arm64-v8a` pour les
  téléphones récents).
- **API :** un tag `api-vX.Y.Z` publie les images Docker, déployées avec `deploy/deploy.sh`.
- **Site :** chaque fusion dans `main` est déployée par Vercel.

## Limites

Android seulement, une seule instance du serveur, aucun mode hors ligne. Un crash de Redis peut
perdre environ une seconde de dessin.

## Documentation

[Architecture](.github/ARCHITECTURE.md) · [Protocole](docs/protocol.md) ·
[Décisions](docs/decisions) · [Développement mobile](docs/mobile-development.md) ·
[Contribuer](.github/CONTRIBUTING.md) · [Sécurité](.github/SECURITY.md)

Code sous [GNU AGPL v3](LICENSE). Les puzzles ont
[leurs propres licences](apps/api/content/puzzles/LICENSES.md).
