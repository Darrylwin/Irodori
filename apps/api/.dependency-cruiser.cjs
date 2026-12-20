/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Un cycle de dépendances rend les modules impossibles à isoler.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'lower-layers-not-to-modules',
      severity: 'error',
      comment:
        'common, config, infra et protocol sont des couches basses : aucune dépendance vers modules.',
      from: { path: '^src/(common|config|infra|protocol)/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'engine-only-lower-layers',
      severity: 'error',
      comment:
        'Le moteur ne dépend que de infra (et des couches basses), jamais d un autre module.',
      from: { path: '^src/modules/engine/' },
      to: { path: '^src/modules/', pathNot: '^src/modules/engine/' },
    },
    {
      name: 'journal-only-engine',
      severity: 'error',
      comment: 'journal dépend de engine et infra seulement.',
      from: { path: '^src/modules/journal/' },
      to: {
        path: '^src/modules/',
        pathNot: '^src/modules/(journal|engine)/',
      },
    },
    {
      name: 'auth-only-users',
      severity: 'error',
      comment: 'auth dépend de users et infra seulement.',
      from: { path: '^src/modules/auth/' },
      to: { path: '^src/modules/', pathNot: '^src/modules/(auth|users)/' },
    },
    {
      name: 'rooms-allowed-modules',
      severity: 'error',
      comment:
        'rooms dépend de engine, presence, invites, users, auth (session invité) et journal (drainage, reprise et lecture du journal à la fermeture, ADR 022).',
      from: { path: '^src/modules/rooms/' },
      to: {
        path: '^src/modules/',
        pathNot:
          '^src/modules/(rooms|engine|presence|invites|users|auth|journal)/',
      },
    },
    {
      name: 'presence-isolated',
      severity: 'error',
      comment: 'presence ne dépend d aucun autre module (infra seulement).',
      from: { path: '^src/modules/presence/' },
      to: { path: '^src/modules/', pathNot: '^src/modules/presence/' },
    },
    {
      name: 'realtime-allowed-modules',
      severity: 'error',
      comment:
        'realtime dépend de engine, presence, rooms, journal et auth (ADR 021).',
      from: { path: '^src/modules/realtime/' },
      to: {
        path: '^src/modules/',
        pathNot: '^src/modules/(realtime|engine|presence|rooms|journal|auth)/',
      },
    },
    {
      name: 'bot-jobs-allowed-modules',
      severity: 'error',
      comment:
        'bot et jobs dépendent de engine, presence, rooms et journal (ADR 021).',
      from: { path: '^src/modules/(bot|jobs)/' },
      to: {
        path: '^src/modules/',
        pathNot: '^src/modules/(bot|jobs|engine|presence|rooms|journal)/',
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.spec\\.ts$' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
