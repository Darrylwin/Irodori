import type { Auth } from '@/lib/openapi';
import type { Locale } from '../locales';

type ApiDocsText = {
  navLabel: string;
  title: string;
  intro: string;
  source: string;
  auth: Record<Auth, string>;
  parameters: string;
  required: string;
  body: string;
  responses: string;
};

export const apiDocsText: Record<Locale, ApiDocsText> = {
  fr: {
    navLabel: 'API',
    title: 'API REST',
    intro:
      'Page générée à partir du contrat OpenAPI du dépôt, dont les descriptions sont en anglais. Le temps réel passe par Socket.IO et n’y figure pas.',
    source: 'Voir openapi.json',
    auth: {
      none: 'Sans authentification',
      optional: 'Authentification facultative',
      required: 'Authentification requise',
    },
    parameters: 'Paramètres',
    required: 'obligatoire',
    body: 'Corps de la requête',
    responses: 'Réponses',
  },
  en: {
    navLabel: 'API',
    title: 'REST API',
    intro:
      'Page generated from the OpenAPI contract of the repository. Real time goes through Socket.IO and is not part of it.',
    source: 'See openapi.json',
    auth: {
      none: 'No authentication',
      optional: 'Optional authentication',
      required: 'Authentication required',
    },
    parameters: 'Parameters',
    required: 'required',
    body: 'Request body',
    responses: 'Responses',
  },
};
