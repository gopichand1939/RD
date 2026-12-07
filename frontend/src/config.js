const isBrowserHosted =
  typeof window !== 'undefined' &&
  !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);

const ENV = (
  import.meta.env.VITE_ENV ||
  (isBrowserHosted ? 'production' : 'local')
).toLowerCase();

const LOCAL_URL = import.meta.env.VITE_LOCAL_API_URL || 'http://localhost:4000';
const PROD_URL = import.meta.env.VITE_PROD_API_URL || 'https://rd-zx5r.onrender.com';

export const APP_CONFIG = {
  env: ENV,
  isProd: ENV === 'production',
  apiBase: (
    import.meta.env.VITE_API_URL ||
    (ENV === 'production' ? PROD_URL : LOCAL_URL)
  ).replace(/\/$/, ''),
};
