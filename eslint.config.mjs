import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

// Next.js's recommended rules for React, hooks, accessibility and TypeScript. A few noisy rules stay off on purpose.
const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'react/no-unescaped-entities': 'off',
      '@next/next/no-img-element': 'off',
      // React's newer "compiler" style checks: worth seeing, but they flag working code, so they warn instead of failing
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },
  { ignores: ['.next/**', 'node_modules/**', 'retail-agent/**', 'next-env.d.ts', 'vercel-adapter.js'] },
]

export default config
