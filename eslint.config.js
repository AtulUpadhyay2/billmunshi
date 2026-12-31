import { ignores, browserFiles, nodeFiles, vitestFiles, recommended } from "./eslint.config.base.js";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";

// Advisory. Run by `npm run lint:advisory`, reported but not enforced:
// the codebase predates the linter by 88k lines and a red tick on day
// one teaches everyone to ignore the tick. The enforced subset lives in
// eslint.config.blocking.js.
const advisory = {
  ...recommended.rules,
  ...react.configs.flat.recommended.rules,
  ...react.configs.flat["jsx-runtime"].rules,
  ...reactHooks.configs["recommended-latest"].rules,
  "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
  "no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
  "react/prop-types": "off",
  "no-duplicate-imports": "warn",
};

export default [
  { ignores },
  { ...browserFiles, rules: advisory },
  { ...nodeFiles, rules: recommended.rules },
  {
    ...vitestFiles,
    rules: { ...advisory, "react-refresh/only-export-components": "off" },
  },
];
