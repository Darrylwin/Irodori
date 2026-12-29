export const fr = {
  meta: {
    title: 'Irodori : coloriage collaboratif par numéros',
    description:
      'Application mobile de coloriage par numéros à plusieurs, en temps réel.',
  },
  header: {
    skipToContent: 'Aller au contenu',
    home: 'Irodori, accueil',
    otherLanguage: 'English',
    technical: 'Technique',
    source: 'Code source',
  },
  hero: {
    tagline:
      'Colorie en équipe, case par case, une image qui apparaît quand tout est juste.',
    summary:
      'Invite jusqu’à 4 amis, peignez la même image chacun depuis son téléphone, et regardez-la apparaître.',
    download: 'Télécharger pour Android',
  },
  demo: {
    title: 'Démonstration',
    help: 'Essaie ici : choisis une couleur, puis touche ou glisse. Au clavier : flèches, Entrée, chiffres. Tout est simulé dans ton navigateur.',
    colors: { 2: 'Rouge', 3: 'Rose' } as Record<number, string>,
    eraser: 'Gomme',
    startBot: 'Laisser le bot finir',
    stopBot: 'Arrêter le bot',
    reset: 'Recommencer',
    cell: 'Ligne {row}, colonne {column}, numéro {number}, {state}',
    empty: 'vide',
    right: 'juste',
    wrong: 'à corriger',
    progress: '{correct} cases justes sur {total}',
    done: 'Tout est juste : voilà le cœur.',
  },
  story: {
    title: 'Une image à plusieurs',
    invite: {
      title: 'Invite tes amis',
      body: 'Un lien suffit. Ils choisissent un pseudo et entrent, sans créer de compte.',
    },
    color: {
      title: 'Coloriez ensemble',
      body: 'La peinture et les curseurs des autres apparaissent pendant le geste.',
    },
    reveal: {
      title: 'Voyez l’image apparaître',
      body: 'Quand tout est juste, la partie se termine avec le bilan de chacun.',
    },
    moreTitle: 'Et aussi',
    pick: {
      title: 'Choisis ton dessin',
      body: 'Animaux, paysages, gourmandises : choisis selon l’envie et la difficulté.',
    },
    bot: {
      title: 'Personne n’attend',
      body: 'Si un joueur s’absente, un bot continue sa zone jusqu’à son retour.',
    },
    replay: {
      title: 'Revis la partie',
      body: 'Le timelapse rejoue le dessin geste après geste, pendant 30 jours.',
    },
  },
  screens: {
    pending: 'Capture à venir',
    names: {
      welcome: 'Premier lancement',
      puzzles: 'Choix du puzzle',
      game: 'Partie à deux',
      invite: 'Invitation',
      result: 'Résultat',
      timelapse: 'Timelapse',
    },
  },
  built: {
    title: 'Comment c’est construit',
    body: 'Irodori est aussi un projet de portfolio : temps réel, reprise après coupure, tests et décisions documentées.',
    link: 'Voir les coulisses techniques',
  },
  technical: {
    title: 'Les coulisses',
    intro:
      'Une application Flutter, un serveur NestJS, Redis et PostgreSQL. Chaque point ci-dessous renvoie au code.',
  },
  hood: {
    title: 'Sous le capot',
    architecture: [
      { name: 'Application Flutter', role: 'REST et Socket.IO, en JSON' },
      { name: 'Serveur NestJS', role: 'Un seul processus, seule autorité' },
      {
        name: 'Redis et PostgreSQL',
        role: 'État vivant dans Redis, données durables dans PostgreSQL',
      },
    ],
    architectureCaption:
      'L’application parle au serveur, qui seul écrit dans les deux bases.',
    authority: {
      title: 'Le serveur décide',
      body: 'Le client envoie une intention. Un script Lua atomique valide tout avant d’écrire, puis attribue un numéro d’ordre (seq) propre à la salle.',
    },
    journal: {
      title: 'Un journal des résultats',
      body: 'Chaque événement enregistre ce qui a changé. La table est en ajout seul, et la rejouer dans l’ordre redonne la grille.',
    },
    journalCells: ['seq 1', 'seq 2', 'seq 3', 'seq 4'],
    resume: {
      title: 'Reprendre après une coupure',
      body: 'À la reconnexion, le client envoie son dernier seq et son epoch, un compteur qui change après un redémarrage de Redis.',
    },
    resumeCases: [
      {
        when: 'Même epoch et faible écart : seuls les événements manqués',
        cells: ['seq 42', 'seq 43', 'seq 44'],
      },
      {
        when: 'Epoch différent ou grand écart : la grille complète',
        cells: ['epoch 2', 'grille'],
      },
    ],
    tests: {
      title: 'Vérifié par des tests',
      body: 'Le moteur est comparé à un modèle de référence sur des scénarios générés, avec un vrai Redis. Le temps réel est testé de bout en bout.',
    },
  },
  limits: {
    title: 'Limites assumées',
    items: [
      'Android seulement : iOS n’a jamais été essayé sur un iPhone.',
      'Une seule instance du serveur, sur une seule machine.',
      'Un crash de Redis peut perdre environ une seconde de dessin.',
      'Aucun mode hors ligne.',
      'Ni vérification d’e-mail ni réinitialisation de mot de passe.',
      'Pas d’envoi d’images par les joueurs.',
      'La fluidité n’est pas encore mesurée sur un appareil.',
      'Les rapports de crash passent par un service tiers, Sentry.',
    ],
  },
  download: {
    title: 'Télécharger',
    body: 'L’application est distribuée sous forme d’APK sur GitHub. Android demandera d’autoriser l’installation.',
    button: 'Voir les versions',
    license: 'Code sous licence GNU AGPL v3.',
  },
};

export type Dictionary = typeof fr;
