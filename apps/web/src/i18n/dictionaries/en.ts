import type { Dictionary } from './fr';

export const en: Dictionary = {
  meta: {
    title: 'Irodori: collaborative color by numbers',
    description: 'Mobile app to color by numbers together, in real time.',
  },
  header: {
    skipToContent: 'Skip to content',
    home: 'Irodori, home',
    otherLanguage: 'Français',
    source: 'Source code',
  },
  hero: {
    tagline:
      'Color as a team, cell by cell, and a picture appears once everything is right.',
    summary:
      'An Android color by numbers app for up to 5 people in real time. A portfolio project: NestJS server, Flutter app.',
    download: 'Download for Android',
  },
  demo: {
    title: 'Demo',
    help: 'Try it here: pick a color, then tap or drag. Keyboard: arrows, Enter, digits. Everything is simulated in your browser.',
    colors: { 2: 'Red', 3: 'Pink' },
    eraser: 'Eraser',
    startBot: 'Let the bot finish',
    stopBot: 'Stop the bot',
    reset: 'Start over',
    cell: 'Row {row}, column {column}, number {number}, {state}',
    empty: 'empty',
    right: 'right',
    wrong: 'to fix',
    progress: '{correct} of {total} cells right',
    done: 'Everything is right: here is the heart.',
  },
  play: {
    title: 'How to play',
    steps: [
      {
        title: 'Create a room',
        body: 'Pick a puzzle. You become the host, with or without an account.',
      },
      {
        title: 'Invite',
        body: 'Share a link, which opens in the app, or a room code for accounts.',
      },
      {
        title: 'Color together',
        body: 'Other players’ paint and cursors show up while they draw.',
      },
      {
        title: 'The bot steps in',
        body: 'After 30 seconds away, it carries on with that player’s area, as long as someone else is there.',
      },
      {
        title: 'See the result',
        body: 'The game ends when everything is right, with a summary per player.',
      },
      {
        title: 'Watch the timelapse',
        body: 'The drawing replays move by move, as long as the journal is kept.',
      },
    ],
  },
  screens: {
    title: 'The app',
    pending: 'Screenshot coming',
    names: {
      welcome: 'First launch',
      puzzles: 'Puzzle picker',
      game: 'Two player game',
      invite: 'Invitation',
      result: 'Result',
      timelapse: 'Timelapse',
    },
  },
  hood: {
    title: 'Under the hood',
    architecture: [
      { name: 'Flutter app', role: 'REST and Socket.IO, in JSON' },
      { name: 'NestJS server', role: 'A single process, the only authority' },
      {
        name: 'Redis and PostgreSQL',
        role: 'Live state in Redis, durable data in PostgreSQL',
      },
    ],
    architectureCaption:
      'The app talks to the server, which alone writes to both databases.',
    authority: {
      title: 'The server decides',
      body: 'The client sends an intent. An atomic Lua script validates everything before writing, then assigns a per room sequence number (seq).',
    },
    journal: {
      title: 'A journal of results',
      body: 'Each event records what changed. The table is append only, and replaying it in order rebuilds the grid.',
    },
    journalCells: ['seq 1', 'seq 2', 'seq 3', 'seq 4'],
    resume: {
      title: 'Resuming after a drop',
      body: 'On reconnect, the client sends its last seq and its epoch, a counter that changes after a Redis restart.',
    },
    resumeCases: [
      {
        when: 'Same epoch and small gap: only the missed events',
        cells: ['seq 42', 'seq 43', 'seq 44'],
      },
      {
        when: 'Different epoch or large gap: the whole grid',
        cells: ['epoch 2', 'grid'],
      },
    ],
    tests: {
      title: 'Backed by tests',
      body: 'The engine is compared with a reference model over generated scenarios, on a real Redis. Real time is tested end to end.',
    },
  },
  limits: {
    title: 'Known limits',
    items: [
      'Android only: iOS has never been tried on an iPhone.',
      'A single server instance, on a single machine.',
      'A Redis crash can lose about one second of drawing.',
      'No offline mode.',
      'No email verification or password reset.',
      'Players cannot upload images.',
      'Smoothness has not been measured on a device yet.',
      'Crash reports go through a third party service, Sentry.',
    ],
  },
  download: {
    title: 'Download',
    body: 'The app is distributed as an APK on GitHub. Android will ask you to allow the installation.',
    button: 'See the releases',
    license: 'Code licensed under GNU AGPL v3.',
  },
};
