import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Test/tooling code isn't Next.js app code and doesn't need the
    // React/core-web-vitals ruleset (e.g. Playwright's `use` fixture
    // parameter otherwise false-positives against react-hooks/rules-of-hooks).
    "tests/**",
    "scripts/**",
    "playwright.config.ts",
    "vitest.config.mts",
  ]),
]);

export default eslintConfig;
