import type { Locale } from '../locales';

type InviteText = {
  title: string;
  body: string;
  open: string;
  download: string;
  invalid: string;
};

export const inviteText: Record<Locale, InviteText> = {
  fr: {
    title: 'Tu es invité à colorier',
    body: 'Ouvre l’invitation dans Irodori. Si l’application n’est pas installée, télécharge-la puis touche de nouveau le lien reçu.',
    open: 'Ouvrir dans l’application',
    download: 'Télécharger l’application',
    invalid: 'Ce lien d’invitation est incomplet ou mal formé.',
  },
  en: {
    title: 'You are invited to color',
    body: 'Open the invitation in Irodori. If the app is not installed, download it, then tap the link you received again.',
    open: 'Open in the app',
    download: 'Download the app',
    invalid: 'This invite link is incomplete or malformed.',
  },
};
