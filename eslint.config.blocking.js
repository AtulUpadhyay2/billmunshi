import { ignores, browserFiles, nodeFiles, vitestFiles } from "./eslint.config.base.js";

// Enforced in CI, because every rule here is a crash or a silently
// wrong result at runtime, not a style note. Mirrors the backend's
// `ruff check --select F821,F811,E9,E722`.
//
// Nothing that merely reads badly belongs in this list. If a rule can
// fire on code that works, it goes in the advisory config instead.
const crashes = {
  // Reference errors.
  "no-undef": "error",
  "no-const-assign": "error",
  "no-class-assign": "error",
  "no-func-assign": "error",
  "no-import-assign": "error",
  "no-obj-calls": "error",
  "no-this-before-super": "error",
  "no-new-native-nonconstructor": "error",

  // Redeclaration: the second definition silently wins.
  "no-dupe-args": "error",
  "no-dupe-class-members": "error",
  "no-dupe-keys": "error",
  "no-dupe-else-if": "error",
  "no-duplicate-case": "error",
  "no-redeclare": "error",
  // no-duplicate-imports is deliberately NOT here: 18 service modules
  // import a default and a named export from @/utils/apiClient on two
  // lines, which is valid and loads the module once. It is advisory.

  // Control flow that cannot do what it reads as.
  "no-unreachable": "error",
  "no-unsafe-finally": "error",
  "no-unsafe-negation": "error",
  "no-unsafe-optional-chaining": "error",
  "no-fallthrough": "error",
  "no-cond-assign": ["error", "always"],
  "no-constant-binary-expression": "error",
  "no-self-assign": "error",
  "no-self-compare": "error",
  "no-compare-neg-zero": "error",
  "use-isnan": "error",
  "valid-typeof": "error",
  "getter-return": "error",
  "no-setter-return": "error",
  "require-yield": "error",
  "no-sparse-arrays": "error",

  // Syntax-level breakage.
  "no-invalid-regexp": "error",
  "no-misleading-character-class": "error",
  "no-octal": "error",
  "no-with": "error",
};

const reactCrashes = {
  // Hooks called conditionally corrupt React's hook order; the symptom
  // is a wrong value in an unrelated component, not an exception here.
  "react-hooks/rules-of-hooks": "error",
  "react/jsx-no-undef": "error",
  "react/jsx-no-duplicate-props": "error",
  "react/no-direct-mutation-state": "error",
  "react/no-is-mounted": "error",
};

// This config enables a narrow subset of the rules, so every
// `eslint-disable` written for the advisory config looks unused from
// here. Reporting those would mean ~37 warnings on a passing gate,
// which is how a gate stops being read — and `--fix` would delete
// directives the advisory run still needs.
const keepOtherConfigsDirectives = {
  linterOptions: { reportUnusedDisableDirectives: "off" },
};

export default [
  { ignores },
  keepOtherConfigsDirectives,
  { ...browserFiles, rules: { ...crashes, ...reactCrashes } },
  { ...nodeFiles, rules: crashes },
  { ...vitestFiles, rules: { ...crashes, ...reactCrashes } },
];
