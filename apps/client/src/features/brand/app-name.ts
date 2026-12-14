import type { PostProcessorModule } from "i18next";

// The product name people see in this fork, in every language.
export const APP_NAME = "Doc";

// The word only: links such as docmost.com stay as they are.
const DOCMOST = /\bDocmost\b/g;

export function withAppName(text: string): string {
  return text.replace(DOCMOST, APP_NAME);
}

// Runs over every translated string, so no translation file is changed.
export const appNamePostProcessor: PostProcessorModule = {
  type: "postProcessor",
  name: "appName",
  process: (value: string) => withAppName(value),
};
