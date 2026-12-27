import path from 'node:path';
import type { NextConfig } from 'next';

// The site reads files of other parts of the repository (API contract, puzzle,
// screenshots), so the build root is the repository and not this folder.
const repositoryRoot = path.resolve(process.cwd(), '../..');

const nextConfig: NextConfig = {
  outputFileTracingRoot: repositoryRoot,
  turbopack: {
    root: repositoryRoot,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
