# ADR 025 : métriques, contrat OpenAPI et test de charge

**Statut : Acceptée**

## Décision

- **Métriques** : une fois par `SWEEP_SLOW_MS`, le balayage lent lit Redis et écrit une ligne de journal
  `Metrics` : salles actives, participants connectés, retard de flush (entrées encore dans les flux), événements
  par seconde. Aucun endpoint, aucune dépendance : un endpoint serait une extension du protocole, et un client
  Prometheus une dépendance structurante. La latence du script `paint` et le retard réel de flush sont mesurés par le
  test de charge.
- **OpenAPI** : `contracts/openapi.json` est généré depuis les schémas zod (`@asteasolutions/zod-to-openapi`, accord
  donné) par `npm run openapi:generate`, committé, et un test unitaire échoue si le fichier committé diffère du
  document généré. Les réponses ont des schémas zod (`dto.schemas.ts`) liés aux interfaces par `satisfies`.
- **Test de charge** : `apps/api/test/load/load.ts` contre un serveur lancé. Il crée une salle de 5 joueurs, envoie
  20 lots par seconde et par client, puis mesure la latence des accusés côté client, le retard de flush et la perte
  d'événements en base. Deux familles de vérifications. La **correction** (aucune commande refusée, aucun événement
  perdu, journal contigu) est déterministe : une variante courte (3 clients, 20 s) tourne en CI (`load-smoke`). Les
  **objectifs de performance** (accusé p95 sous 50 ms, retard de flush sous 5 s) dépendent de la machine : ils sont
  rapportés par la CI (`LOAD_LATENCY_CHECKS=false`) mais imposés seulement lors d'un run manuel complet. Les mesures
  publiées (`docs/load-test.md`) sont celles d'une exécution réelle.

## Limites

- Les événements par seconde sont approximatifs : ils viennent de la variation de la somme des `seq` des salles
  actives entre deux échantillons.
- Le test de charge mesure la machine et le réseau où il tourne : les chiffres publiés disent où.
