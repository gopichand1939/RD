const ENV = (import.meta.env.VITE_ENV || 'production').toLowerCase();
const PROD_URL = import.meta.env.VITE_PROD_API_URL || 'https://rd-zx5r.onrender.com';

export const APP_CONFIG = {
  env: ENV,
  isProd: ENV === 'production',
  apiBase: (
    import.meta.env.VITE_API_URL ||
    (ENV === 'local' ? '' : PROD_URL)
  ).replace(/\/$/, ''),
};
