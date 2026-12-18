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
        "rooms dépend de engine, presence, invites, users et auth (session invité créée à l acceptation d'un lien).",
      from: { path: '^src/modules/rooms/' },
      to: {
        path: '^src/modules/',
        pathNot: '^src/modules/(rooms|engine|presence|invites|users|auth)/',
      },
    },
    {
      name: 'realtime-bot-jobs-allowed-modules',
      severity: 'error',
      comment: 'realtime, bot et jobs dépendent de engine et presence.',
      from: { path: '^src/modules/(realtime|bot|jobs)/' },
      to: {
        path: '^src/modules/',
        pathNot:
          '^src/modules/(engine|presence)/|^src/modules/(realtime|bot|jobs)/',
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
