# ADR 011 : hébergement

**Statut : Remplacée par l'ADR 024**

## Critères imposés par les ADR précédents

- Un processus Node persistant (connexions WebSocket longues) : le serverless n'est pas adapté.
- Pas de mise en veille pendant une partie. Si une offre gratuite s'endort, c'est acceptable
  pour une démo à condition de le documenter dans le README.
- Redis avec persistance AOF ou équivalent, et politique `noeviction` (ADR 004).
- PostgreSQL managé avec sauvegardes, TLS pour les connexions `wss`, mémoire modeste suffisante
  pour Node.
- Réglage de `TRUST_PROXY` selon l'hébergeur : bloquant avant tout déploiement derrière un proxy.
- Les conditions des offres gratuites changent souvent : vérifier les conditions actuelles au
  moment du choix.

## En attendant

En développement local, Docker Compose (Node, PostgreSQL, Redis) quel que soit l'hébergeur. Une
fois le fournisseur choisi, un nouvel ADR en consigne le nom, les limites et le coût, et celui-ci
passe en « Remplacée ».
