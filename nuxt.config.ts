export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  telemetry: false,
  ssr: false,
  vite: { server: { fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local/**"] } } },
  app: { head: { title: 'Constitution · RAIL', htmlAttrs: { lang: 'en' } } }
})
