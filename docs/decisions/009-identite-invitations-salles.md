# ADR 009 : identité, invitations, salles

**Statut : Acceptée** (principes). Paramètres proposés.

## Décision

- Deux identités : invité (pseudo et jeton d'appareil, sans compte) et compte (création
  volontaire ; la méthode d'authentification est ouverte).
- Accès : un lien d'invitation sécurisé pour les externes, un code de salle pour les utilisateurs
  connectés. Les deux mènent à la même salle.
- Jeton d'invitation : 128 bits aléatoires cryptographiques, stocké haché en base, avec
  expiration et révocation par l'hôte. Le lien est le secret : quiconque le détient peut entrer,
  d'où l'expiration et la révocation.
- Code de salle : court donc devinable. Il impose une limitation du nombre de tentatives par IP
  et par compte, et une expiration.
- Jeton d'appareil de l'invité : opaque, il permet de revenir avec le même pseudo et la même
  identité dans la salle.
- Maximum de 5 joueurs humains connectés en même temps ; une sixième tentative est refusée
  explicitement (pas de file d'attente). Quitter en pleine partie et revenir est autorisé.
- L'hôte est le créateur de la salle. Il peut révoquer l'invitation, exclure un joueur et
  terminer la salle. S'il part ou reste absent au-delà d'un délai de grâce, le rôle passe au
  joueur connecté depuis le plus longtemps. La règle est déterministe.

## Alternatives rejetées

Comptes obligatoires (friction pour une démo). Pseudo seul sans jeton (usurpation, pas de
reprise). Lien permanent non révocable.

## Conséquences

Des invités anonymes rendent le sabotage possible : les parades sont les pouvoirs de l'hôte,
l'annulation par joueur et l'exclusion. L'interface doit permettre de régénérer le lien. Le
rattachement d'un invité à un compte est possible plus tard, hors MVP.
