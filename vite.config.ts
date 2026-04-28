import { defineConfig } from 'vite';

const repositoryName = process.env.GITHUB_REPOSITORY?.split('/')[1];
const base = repositoryName && repositoryName !== `${process.env.GITHUB_REPOSITORY_OWNER}.github.io`
  ? `/${repositoryName}/`
  : '/';

export default defineConfig({
  base,
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  build: {
    target: 'es2022',
  },
});
