# ADR 034 : liens d'invitation en https

**Statut : Acceptée**

## Contexte

Un lien `irodori://` n'est pas cliquable partout et ne mène nulle part sans l'application. Le
site fournit maintenant un domaine.

## Décision

- Liens `https://irodori-him.vercel.app/i/<jeton>`, vérifiés par Android App Links (`/.well-known/assetlinks.json`).
- Sans application, la page `/i/<jeton>` propose de l'ouvrir ou de la télécharger. Le jeton est
  validé, n'est ni affiché ni enregistré par le site, et n'est envoyé à aucun tiers.
- Le schéma `irodori://` reste accepté.

## Limites

- Le jeton apparaît dans les journaux d'accès de l'hébergeur du site.
- Le domaine est celui de Vercel : en changer demande une nouvelle version de l'application.
- L'invitation n'est pas reprise après l'installation : il faut toucher de nouveau le lien.
