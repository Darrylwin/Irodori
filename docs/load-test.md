# Test de charge : mesures

Mesures d'exécutions réelles de `apps/api/test/load/load.ts` (ADR 025). Elles décrivent la machine où elles ont été
faites : ce ne sont pas des garanties.

## Conditions

- Machine : <processeur, mémoire, système, version de Docker Desktop>
- Pile : `docker compose up --build` (PostgreSQL 17, Redis 7.4, API en image de production), le script de charge sur
  la même machine, sans réseau entre les deux.
- Charge : 5 clients, 20 lots par seconde et par client (environ 100 commandes par seconde dans la salle), 4 cases
  par lot, 300 s, une salle de 5 joueurs, cases et couleurs tirées au hasard.
- Trois exécutions de suite, publiées toutes les trois.

## Résultats

| Mesure                              | Run 1                  | Run 2                  | Run 3                 |
|-------------------------------------|------------------------|------------------------|-----------------------|
| Lots envoyés                        | 30 005                 | 30 005                 | 30 006                |
| Appliqués (`seq` renvoyé)           | 29 649                 | 29 605                 | 29 646                |
| Sans effet (`seq` nul)              | 356                    | 400                    | 360                   |
| Échecs                              | aucun                  | aucun                  | aucun                 |
| Latence d'accusé p50 / p95 / p99    | 12,0 / 98,4 / 482,8 ms | 12,5 / 33,8 / 101,0 ms | 15,0 / 28,4 / 67,8 ms |
| Retard de flush p50 / p95 / max     | 146 / 273 / 1 593 ms   | 151 / 281 / 592 ms     | 155 / 284 / 975 ms    |
| Événements de peinture en base      | 29 649                 | 29 605                 | 29 646                |
| Événements du journal / dernier seq | 29 655 / 29 655        | 29 611 / 29 611        | 29 652 / 29 652       |
| Événements perdus                   | 0                      | 0                      | 0                     |

## Lecture par rapport aux objectifs (ADR 025)

| Objectif                        | Résultat                                                                 |
|---------------------------------|--------------------------------------------------------------------------|
| Aucune commande refusée         | tenu (3 runs sur 3)                                                      |
| Aucun événement perdu           | tenu (3 runs sur 3)                                                      |
| Journal contigu                 | tenu (3 runs sur 3)                                                      |
| Retard de flush p95 sous 5 s    | tenu (273 à 284 ms)                                                      |
| Latence d'accusé p95 sous 50 ms | tenu dans 2 runs sur 3 (28,4 et 33,8 ms), manqué dans le run 1 (98,4 ms) |

Le journal compte 6 événements de plus que les peintures dans chaque run : les 5 arrivées et la fin de la salle.

## Limites

- Le premier run a manqué l'objectif de latence, les deux suivants l'ont tenu. La cause n'a pas été mesurée. La
  latence dépend de la machine et de sa charge : la CI ne l'impose pas (variante courte, correction seulement).
- Le client de charge et le serveur partagent la machine : la latence mesurée inclut leur concurrence pour le
  processeur.
- Cent commandes par seconde dans une salle est l'ordre de grandeur prévu par l'ADR 008. Une charge répartie sur
  plusieurs salles n'est pas mesurée.

## Reproduire

```
docker compose up --build -d
export DATABASE_URL=postgresql://irodori:irodori@localhost:5432/irodori
just api-load
```

Sous PowerShell : `$env:DATABASE_URL = "..."`. Attendre une minute entre deux exécutions (10 invités par minute et
par adresse).
