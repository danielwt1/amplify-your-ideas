import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['AMPLIFY_BACKEND_URL', 'AMPLIFY_BACKEND_PUBLISHABLE_KEY']);
  return {
    define: {
      __SHADOWVERSE_BACKEND_URL__: JSON.stringify(env.AMPLIFY_BACKEND_URL ?? ''),
      __SHADOWVERSE_PUBLISHABLE_KEY__: JSON.stringify(env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''),
    },
  };
});
