import { defineConfig, type UserConfig } from 'vite';

// Existing VITE_SUPABASE_* values alone never turn on a backend. The project
// reference is a separate, deliberate opt-in for a reviewed test project.
function testBackend() {
  const ref = process.env.MOON_TEST_PROJECT_REF;
  if (!ref) return { url: '', key: '' };
  if (process.env.VERCEL_ENV === 'production' || process.env.GITHUB_WORKFLOW === 'Deploy to GitHub Pages') {
    throw new Error('Test backend configuration is forbidden on the production deployment path.');
  }
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_KEY;
  if (!/^[a-z0-9]{6,63}$/.test(ref) || url !== 'https://' + ref + '.supabase.co'
    || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new Error('Test backend requires a matching Supabase project URL and a publishable key.');
  }
  return { url, key };
}

export default defineConfig(({ mode }): UserConfig => {
  const backend = testBackend();
  // Nicknames stay out of ordinary, hosted and backend-enabled builds.
  const local = mode === 'playtest' && !backend.url && !process.env.CI &&
    !process.env.VERCEL && !process.env.VERCEL_ENV && !process.env.GITHUB_WORKFLOW;
  const crew = local ? process.env.MOON_STORY_CREW?.split(',') : undefined;
  if (crew && (crew.length !== 2 || crew.some(name => !/^[A-Za-z]{1,10}$/.test(name)))) {
    throw new Error('Use two short comma-separated call signs.');
  }
  return {
    base: './',
    // No automatic client exposure, including in Vite's dev import.meta.env.
    envDir: false,
    envPrefix: [],
    define: {
      'import.meta.env.MOON_CREW': JSON.stringify(crew ?? null),
      'import.meta.env.MOON_BACKEND_URL': JSON.stringify(backend.url),
      'import.meta.env.MOON_BACKEND_KEY': JSON.stringify(backend.key),
    },
  };
});
