import { errorText, translate } from "@dockpost/sdk";

/** One file per language, named by its tag; the manifest's `languages` lists the same ones. */
export const CATALOGS = Object.fromEntries(
  Object.entries(import.meta.glob<Record<string, string>>("../locales/*.json", { eager: true, import: "default" })).map(
    ([path, strings]) => [path.slice(path.lastIndexOf("/") + 1, -".json".length), strings],
  ),
);

/** The view's language, one of the manifest's `languages`; main.ts keeps it current. */
export const lang = $state({ current: "en" });

export const t = (key: string, params?: Record<string, string | number>) => translate(CATALOGS, lang.current)(key, params);

/** What to show for a failed call, translated where the code is known. */
export const errorMessage = (error: unknown) => errorText(t, error);
