import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";

// Shared parser/plugin setup. eslint.config.js (advisory, non-blocking)
// and eslint.config.blocking.js (crashes only, enforced) both build on
// this so the two runs see exactly the same files and globals.
export const ignores = [
  "dist/**",
  "node_modules/**",
  "public/**",
  "coverage/**",
  ".code-review-graph/**",
];

export const browserFiles = {
  files: ["src/**/*.{js,jsx}"],
  languageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    globals: {
      ...globals.browser,
      __DEV__: "readonly",
    },
    parserOptions: {
      ecmaFeatures: { jsx: true },
    },
  },
  plugins: {
    react,
    "react-hooks": reactHooks,
    "react-refresh": reactRefresh,
  },
  settings: {
    react: { version: "19.2" },
  },
};

export const nodeFiles = {
  files: ["scripts/**/*.mjs", "tests/**/*.mjs", "*.config.js", "*.config.cjs"],
  languageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    globals: { ...globals.node },
  },
};

export const vitestFiles = {
  files: ["tests-ui/**/*.{js,jsx}"],
  languageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    globals: { ...globals.browser, ...globals.node },
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
  plugins: { react, "react-hooks": reactHooks },
  settings: { react: { version: "19.2" } },
};

export const recommended = js.configs.recommended;
