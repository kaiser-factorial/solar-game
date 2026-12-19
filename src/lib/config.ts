// Only the Vite configuration may opt a build into a reviewed test project.
export const SUPABASE_URL: string = import.meta.env.MOON_BACKEND_URL ?? '';
export const SUPABASE_KEY: string = import.meta.env.MOON_BACKEND_KEY ?? '';
