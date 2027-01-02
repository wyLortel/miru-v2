import { defineMain } from '@storybook/nextjs-vite/node'
import tailwindcss from '@tailwindcss/vite'

export default defineMain({
  stories: [
    '../components/**/*.mdx',
    '../components/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../_components/**/*.stories.@(js|jsx|mjs|ts|tsx)',
  ],
  addons: [
    '@chromatic-com/storybook',
    '@storybook/addon-vitest',
    '@storybook/addon-a11y',
    '@storybook/addon-docs',
  ],
  framework: '@storybook/nextjs-vite',
  staticDirs: ['../public'],
  // 사용 통계를 밖으로 보내지 않는다. 여기서 끄면 로컬 시험·storybook dev·CI가 모두 같다(#222)
  core: { disableTelemetry: true },
  // Next 앱은 turbopack 로더로 Tailwind를 처리하므로, Storybook(Vite)에는 Vite 플러그인을 따로 붙인다
  viteFinal: async (config) => {
    config.plugins = [...(config.plugins ?? []), tailwindcss()]
    return config
  },
})
