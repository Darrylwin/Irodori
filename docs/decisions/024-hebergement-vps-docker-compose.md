# ADR 024 : hébergement sur un VPS avec Docker Compose

**Statut : Acceptée**. Remplace l'ADR 011.

## Contexte

L'ADR 011 fixait les critères : un processus Node persistant, pas de mise en veille pendant une partie, Redis avec
persistance AOF et `noeviction`, PostgreSQL avec sauvegardes, TLS pour `wss`, mémoire modeste, réglage de
`TRUST_PROXY`. Les conditions des offres gratuites changent souvent et beaucoup s'endorment ou n'offrent pas un Redis
configurable.

## Décision

- Un VPS Linux (le fournisseur est un détail interchangeable, rien dans le dépôt n'en dépend) qui fait tourner
  `deploy/compose.prod.yml` : PostgreSQL, Redis, un service `migrate` (migrations et seed puis arrêt), l'API et Caddy.
- **TLS** : Caddy obtient et renouvelle le certificat pour `APP_DOMAIN` et relaie HTTP et WebSocket vers l'API.
  Seuls les ports 80 et 443 de Caddy sont publiés : PostgreSQL, Redis et l'API ne sont joignables que sur le réseau
  du compose.
- **`TRUST_PROXY=1`** : exactement un proxy (Caddy) devant l'API. `true` reste refusé par la configuration.
- **Redis** : `appendonly yes`, `appendfsync everysec`, `maxmemory-policy noeviction`, volume persistant.
- **Sauvegardes** : `deploy/backup.sh` fait un `pg_dump` au format custom et garde 14 jours. Il est lancé par cron
  sur la machine ; copier les dumps hors de la machine est à la charge de l'exploitant.
- **Secrets** : `deploy/production.env` (ignoré par git), modèle dans `deploy/production.env.example`.

## Alternatives écartées

- Offres gratuites d'hébergement d'application : mise en veille ou Redis non configurable, conditions instables.
- PostgreSQL et Redis managés : coût et dépendance à un fournisseur pour un projet de portfolio, sans gain sur les
  critères.
- Plusieurs instances : hors périmètre (ADR 004).

## Conséquences et limites

- Une seule machine : pas de haute disponibilité. Un redémarrage coûte une resynchronisation complète par client (ADR
  016).
- Les sauvegardes sont locales tant qu'elles ne sont pas copiées ailleurs.
- Les mises à jour de la machine et de Docker sont à la charge de l'exploitant.
