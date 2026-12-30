import { DockpostError, errorText, translate } from "@dockpost/sdk";
import { describe, expect, it } from "vitest";

import manifest from "../addon.toml?raw";
import en from "../locales/en.json";
import { CATALOGS } from "./i18n.svelte";

describe("Mail Classic strings", () => {
  it.each(Object.entries(CATALOGS))("are complete in %s, with English's placeholders and every plural form", (tag, strings) => {
    const base = (key: string) => key.replace(/\.(zero|one|two|few|many|other)$/, "");
    const placeholders = (text: string) => [...new Set(text.match(/\{\w+\}/g))].sort();
    expect([...new Set(Object.keys(strings).map(base))].sort()).toEqual([...new Set(Object.keys(en).map(base))].sort());

    const english: Record<string, string> = en;
    const forms = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
    for (const [key, text] of Object.entries(strings)) {
      const name = base(key);
      expect(placeholders(text), key).toEqual(placeholders(english[name] ?? english[`${name}.other`]!));
      if (key !== name) for (const form of forms) expect(strings, key).toHaveProperty([`${name}.${form}`]);
    }
  });

  it("come in every language the manifest lists", () => {
    const listed = /^languages\s*=\s*\[(.*)\]/m.exec(manifest)?.[1]?.match(/[\w-]+/g);
    expect(listed?.sort()).toEqual(Object.keys(CATALOGS).sort());
  });

  it("show a refused send in German", () => {
    const t = translate(CATALOGS, "de");
    const refused = new DockpostError({
      code: "provider",
      message: "forbiddenToSend: quota",
      values: { detail: "forbiddenToSend: quota" },
    });

    expect(errorText(t, refused)).toBe("Der Server hat abgelehnt (forbiddenToSend: quota)");
  });
});
