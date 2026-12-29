import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: { "@typescript-eslint/no-explicit-any": "error" },
  },
  {
    // The engine must stay usable without the web app around it.
    files: ["src/engine/**"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "next", "next/*", "react", "react/*", "react-dom", "react-dom/*",
                "@/app/*", "@/components/*", "@/server/*", "@/providers/*",
                "@anthropic-ai/*", "openai", "openai/*", "@google/*",
                "**/app/*", "**/components/*", "**/server/*", "**/providers/*",
              ],
              message: "src/engine only depends on its ports.",
            },
          ],
        },
      ],
    },
  },
  {
    // The terminal and the commands for agents share the engine and the local files with the website, and nothing else.
    files: ["src/terminal/**", "src/agent/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "next", "next/*", "react", "react/*", "react-dom", "react-dom/*", "workflow", "workflow/*", "server-only",
                "@/app/*", "@/components/*", "@/workflows/*", "@/server/services",
              ],
              message: "This must run without the website.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "data/**",
    "src/app/.well-known/**",
    "next-env.d.ts",
    "test-results/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
