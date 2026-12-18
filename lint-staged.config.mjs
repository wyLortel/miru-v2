//이파일들만 정리한다 커밋할때 eslint
export default {
  'apps/client/**/*.{js,jsx,ts,tsx,mjs,cjs}': 'pnpm --filter ./apps/client exec eslint --fix',

  'apps/backend/src/**/*.{ts,tsx}': 'pnpm --filter ./apps/backend exec eslint --fix',

  '**/*.{js,jsx,ts,tsx,mjs,cjs,json,jsonc,css,md,yml,yaml}': 'prettier --write',
}
