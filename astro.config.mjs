import { defineConfig, fontProviders } from 'astro/config'

export default defineConfig({
  devToolbar: { enabled: false },
  base: '/aurumdemo',
  fonts: [
    {
      provider: fontProviders.npm(),
      name: 'Golos Text Variable',
      subsets: ['cyrillic', 'latin'],
      cssVariable: '--typography-font-family-sans-serif',
      options: { package: '@fontsource-variable/golos-text' },
    },
  ],
})
