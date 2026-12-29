# ADR 034 : liens d'invitation en https

**Statut : Acceptée**

## Contexte

Un lien `irodori://` n'est pas cliquable partout et ne mène nulle part sans l'application. Le
site fournit maintenant un domaine.

## Décision

- L'application partage `https://irodori-him.vercel.app/i/<jeton>`, vérifié par Android App Links
  (`/.well-known/assetlinks.json`).
- Sans application, la page `/i/<jeton>` propose de l'ouvrir ou de la télécharger. Le jeton est
  validé, n'est ni affiché ni enregistré par le site, et n'est envoyé à aucun tiers.
- Le schéma `irodori://` reste accepté. L'application reprend le jeton du lien créé par le serveur,
  quel que soit son domaine, et partage un lien du site.

## Limites

- Le jeton apparaît dans les journaux d'accès de l'hébergeur du site.
- Le domaine appartient à Vercel. Si le projet est supprimé ou renommé, les liens cassent, et le
  nom pourrait être repris par un tiers qui recevrait les jetons encore valables. Un domaine à soi
  est à prévoir avant une diffusion publique, et demande une nouvelle version de l'application.
- L'invitation n'est pas reprise après l'installation : il faut toucher de nouveau le lien.
- Seul un APK signé avec la clé de release passe la vérification.
- iOS n'a pas d'Universal Links : ils demandent un compte Apple Developer payant et un appareil
  pour les vérifier. Seul le schéma `irodori://` y est déclaré.
