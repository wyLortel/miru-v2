import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import { defineConfig } from 'eslint/config'

// 하네스 경계 규칙 — 왜: docs/architecture.md "자동으로 막는 규칙"
// 오류 메시지에 "왜 + 고치는 법"을 넣어 AI·사람이 바로 고칠 수 있게 한다.

// 순수 함수 층: DB·AI·열쇠를 모른다 (02_비즈니스_로직 1-1)
const PURE_DIRS = ['policy', 'turnPolicy', 'guard', 'progress', 'catalog']
const pureFiles = PURE_DIRS.map((d) => `src/${d}/**/*.ts`)

const IO_IMPORTS = {
  group: [
    '**/db',
    '**/db/*',
    '**/*.repo',
    '**/repo/*',
    '**/aiGateway/*',
    '**/aiGateway',
    '**/crypto/*',
    '**/crypto',
  ],
  message:
    '순수 함수 층(policy·turnPolicy·guard·progress·catalog)은 DB·AI·열쇠를 import하지 않는다. ' +
    '왜: 1초 안에 표로 테스트하고, 코드 판단과 AI 판단을 섞지 않기 위해(docs/architecture.md). ' +
    '고치는 법: 필요한 값을 서비스(services)에서 읽어 인자로 넘긴다.',
}

const ROUTE_DB_IMPORTS = {
  group: ['**/db', '**/db/*', '**/*.repo', '**/repo/*'],
  message:
    'routes(Controller)는 DB·repo를 직접 부르지 않는다. ' +
    '왜: Controller는 입력 검사 → 서비스 → 응답 모양만 한다(01_API_목록 0절). ' +
    '고치는 법: 서비스 함수를 만들어 거기서 repo를 부른다.',
}

// aiGateway 안의 부품을 밖에서 바로 부르면 동의·스위치·한도를 건너뛴다
const GATEWAY_INNER_IMPORTS = {
  group: ['**/aiGateway/openai*', '**/limits/usage*'],
  message:
    'OpenAI 호출·한도 예약은 aiGateway/gateway.ts의 callAI로만 쓴다. ' +
    '왜: 따로 부르면 동의·스위치·한도 중 하나를 건너뛸 수 있다(I7, I12, BR-609). ' +
    '고치는 법: callAI를 부르고 결과의 reason을 본다.',
}

export default defineConfig(
  {
    ignores: ['node_modules/**', '.wrangler/**', 'dist/**', 'worker-configuration.d.ts'],
  },
  {
    files: ['src/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      // 학생 글이 로그로 새는 길 막기 (I1, DC-21)
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.object.name='console']",
          message:
            'console.* 금지. 왜: 학생 글이 Workers 로그로 샐 수 있다(I1, DC-21). ' +
            '고치는 법: logging/log.ts의 log()를 쓴다 — 허락된 키(요청 번호·경로·상태·시간)만 받는다.',
        },
      ],
      // 밖으로 나가는 길은 aiGateway·auth와 알림 한 파일뿐 (I7)
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            '여기서 fetch 금지. 왜: 밖으로 나가는 길이 하나여야 동의·한도·비상 스위치를 한 곳에서 본다(I7, I12, BR-601). ' +
            '고치는 법: 외부 AI는 aiGateway/gateway.ts를 거친다. 다른 외부 호출이 필요하면 우영에게 묻는다.',
        },
      ],
    },
  },
  {
    // 예외: 외부로 나가는 것이 일인 곳
    // ops/slack.ts: 고정 코드와 환경 이름만 보내는 알림(스펙 34, 2027-01-02 우영 결정). 폴더가 아니라 이 파일 하나만
    files: ['src/aiGateway/**/*.ts', 'src/auth/**/*.ts', 'src/ops/slack.ts'],
    rules: { 'no-restricted-globals': 'off' },
  },
  {
    files: ['src/logging/**/*.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/aiGateway/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [GATEWAY_INNER_IMPORTS] }] },
  },
  {
    files: pureFiles,
    rules: {
      'no-restricted-imports': ['error', { patterns: [IO_IMPORTS, GATEWAY_INNER_IMPORTS] }],
    },
  },
  {
    files: ['src/routes/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [ROUTE_DB_IMPORTS, GATEWAY_INNER_IMPORTS] }],
    },
  },
)
