# ADR 014 : durcissement de l'authentification

**Statut : Acceptée**. Complète l'ADR 013.

## Contexte

Un jeton d'accès restait valable jusqu'à 15 minutes après un `logout` ou une suppression de
compte, un jeton de session volé pouvait être rejoué sans qu'on le sache, la limite de connexion
comptait aussi les succès et bloquait l'utilisateur légitime, et derrière un proxy toutes les
requêtes semblaient venir de la même adresse.

## Décision

- **Liste de refus des sessions** : clé Redis `revoked:sid:{sessionId}`, d'une durée égale à celle
  d'un jeton d'accès plus 60 secondes. `TokenService.verifyAccessToken` la consulte. En cas
  d'erreur Redis, la vérification refuse (échec fermé). Sont ajoutés à la liste : `logout`, mise à
  niveau d'un invité (ancienne session), suppression de compte (toutes les sessions, avant la
  transaction), rejeu détecté.
- **Détection de rejeu** : à chaque rotation, `rotated:<sha256 du jeton>` mémorise la session
  pendant 24 heures. Un jeton qui ne correspond à aucune session mais porte ce marqueur est un
  rejeu : la session entière est révoquée et mise en liste de refus. Un double usage simultané du
  même jeton déclenche la même réponse.
- **Limites d'échecs de connexion** (compteurs Redis) : 5 échecs par 15 minutes pour un même
  couple e-mail et adresse, 20 pour un même e-mail toutes adresses confondues. Seuls les échecs
  comptent, un e-mail inconnu compte comme un échec, un succès remet les compteurs à zéro.
  Dépassement : `RATE_LIMITED` avec `Retry-After`.
- **`TRUST_PROXY`** : `false` par défaut, nombre de proxys de confiance ou liste de sous-réseaux.
  La valeur `true` est refusée : elle rendrait l'adresse falsifiable et contournerait les limites
  par IP. À fixer au choix de l'hébergeur (ADR 011), bloquant avant tout déploiement derrière un
  proxy.
- **Journaux compacts** : une ligne par requête, chemin sans query string, jeton d'invitation
  masqué, sérialiseurs en liste blanche, jamais de secret.

## Alternatives écartées

- Limiter aussi les succès de connexion : bloque l'utilisateur légitime.
- Attendre l'expiration des jetons d'accès après une révocation : fenêtre de 15 minutes.

## Conséquences et limites assumées

- Vingt échecs de n'importe qui verrouillent un compte pendant 15 minutes (compromis contre la
  devinette distribuée).
- Un jeton d'accès peut rester valable jusqu'à 15 minutes si Redis perd une révocation récente (la
  perte porte sur environ une seconde d'écritures).
- `register` révèle `EMAIL_TAKEN` (aucune vérification d'e-mail).
- Un `logout` ne coupe pas un socket déjà connecté : l'appartenance à la salle est revérifiée à
  chaque commande, et le jeton d'accès est refusé à la prochaine connexion.
