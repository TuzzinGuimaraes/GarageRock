// ESLint (config flat): typescript-eslint com tipos em todo o código e regras de hooks do React em web/.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/', 'android/', 'node_modules/', 'web/public/', '.worktrees/', '.scratch/'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: globals.node
    }
  },
  {
    // `any` e acesso a `any` estão por todo o código (respostas JSON dos testes, linhas do SQL bruto);
    // tipar tudo exigiria uma refatoração grande, fora do escopo. As demais regras com tipos ficam ligadas.
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      // `String(x ?? '')` converte de propósito entrada JSON não confiável (sem erro de tipo no corpo da requisição).
      '@typescript-eslint/no-base-to-string': 'off'
    }
  },
  {
    // O servidor mantém as duas regras de promessas, que pegam erro engolido. Fora dele elas seguem desligadas:
    // - web/: `navigate`, `invalidateQueries` e `onClick={async …}` são fire-and-forget por desenho (TanStack Query
    //   trata o erro); marcar cada um com `void` mexeria em ~100 linhas sem ganho.
    // - test/: `test(…)` do node:test devolve uma promessa que o próprio runner acompanha.
    files: ['web/src/**/*.{ts,tsx}', 'test/**/*.ts'],
    rules: { '@typescript-eslint/no-floating-promises': 'off', '@typescript-eslint/no-misused-promises': 'off' }
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    // Só as regras clássicas de hooks. As regras novas do React Compiler (purity, set-state-in-effect…)
    // pedem reescrever efeitos e `Date.now()` em render, uma refatoração fora do escopo.
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' }
  },
  {
    // Arquivos fora do tsconfig (configs e scripts .js/.mjs): sem regras que dependem de tipos.
    files: ['**/*.{js,mjs}'],
    extends: [tseslint.configs.disableTypeChecked]
  }
);
