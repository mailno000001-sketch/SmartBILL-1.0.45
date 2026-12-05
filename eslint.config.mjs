import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  rules: {
    "@typescript-eslint/no-explicit-any": "warn",
    "@typescript-eslint/no-unused-vars": [
      "warn",
      { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
    ],
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "off",
    "@typescript-eslint/prefer-as-const": "off",
    "@typescript-eslint/no-unused-disable-directive": "off",

    "react-hooks/exhaustive-deps": "warn",
    "react-hooks/rules-of-hooks": "error",
    // Off — `react-hooks/purity` (shipped by eslint-config-next) flags
    "react-hooks/purity": "off",
    // eslint-config-next 16.4.x ships the React Compiler lint rules at
    "react-hooks/set-state-in-effect": "warn",
    "react-hooks/refs": "warn",
    "react-hooks/immutability": "warn",
    "react-hooks/incompatible-library": "warn",
    "react-hooks/preserve-manual-memoization": "warn",
    "react/no-unescaped-entities": "off",
    "react/display-name": "off",
    "react/prop-types": "off",
    "react-compiler/react-compiler": "off",

    "@next/next/no-img-element": "warn",
    "@next/next/no-html-link-for-pages": "off",

    "prefer-const": "warn",
    "no-unused-vars": [
      "warn",
      { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
    ],
    "no-console": "off",
    "no-debugger": "off",
    "no-empty": "off",
    "no-irregular-whitespace": "off",
    "no-case-declarations": "off",
    "no-fallthrough": "warn",
    "no-mixed-spaces-and-tabs": "off",
    "no-redeclare": "off",
    "no-undef": "off",
    "no-unreachable": "warn",
    "no-useless-escape": "off",
  },
}, {
  ignores: [
    "node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts",
    "examples/**", "skills", "dist/**",
    "src-tauri/resources/**", "src-tauri/binaries/**",
    "src-tauri/target/**", "src-tauri/gen/**",
    "download/**", "upload/**", "software/**",
  ]
}, {
  // REMEDIATION P5.1 — test-file override. Vitest fixtures legitimately
  files: ["src/__tests__/**/*.{ts,tsx}"],
  rules: {
    "@typescript-eslint/no-explicit-any": "off",
  },
}, {
  files: ["scripts/**/*.{ts,mjs,js}"],
  languageOptions: {
    globals: {
      Bun: "readonly",
      process: "readonly",
      console: "readonly",
      __dirname: "readonly",
      __filename: "readonly",
      require: "readonly",
      module: "readonly",
      exports: "readonly",
      globalThis: "readonly",
    },
  },
  rules: {
    "no-console": "off",
    "@typescript-eslint/no-require-imports": "off",
  },
}];

export default eslintConfig;
