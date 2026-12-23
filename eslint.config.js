import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import eslintPluginPrettier from 'eslint-plugin-prettier/recommended'

// The package root is the deprecated 1.x API that 2.0 removes
const API_CALLS_ROOT_MESSAGE =
  'Import from @emporix/api-calls/next, /platform or /primereact.'

export default tseslint
  .config(
    { ignores: ['dist'] },
    {
      extends: [js.configs.recommended, ...tseslint.configs.recommended],
      files: ['**/*.{ts,tsx}'],
      languageOptions: {
        ecmaVersion: 2020,
        globals: globals.browser,
      },
      plugins: {
        'react-hooks': reactHooks,
        'react-refresh': reactRefresh,
      },
      rules: {
        ...reactHooks.configs.recommended.rules,
        'react-refresh/only-export-components': [
          'warn',
          { allowConstantExport: true },
        ],
        'no-restricted-imports': [
          'error',
          {
            paths: [
              { name: '@emporix/api-calls', message: API_CALLS_ROOT_MESSAGE },
            ],
          },
        ],
        // import('...') expressions and types, which the rule above skips
        'no-restricted-syntax': [
          'error',
          {
            selector:
              ':matches(ImportExpression, TSImportType) Literal[value="@emporix/api-calls"]',
            message: API_CALLS_ROOT_MESSAGE,
          },
        ],
      },
    }
  )
  .concat(eslintPluginPrettier)
