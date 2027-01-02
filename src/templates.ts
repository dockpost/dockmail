import type { Dockpost } from "@dockpost/sdk";

/** A text the user keeps to write it again. */
export interface Template {
  name: string;
  subject: string;
  html: string;
}

// ponytail: one value for all, so two windows saving at the same moment keep only one's change; a key each once people share them.
const KEY = "templates";

export const inOrder = (templates: readonly Template[]) => [...templates].sort((a, b) => a.name.localeCompare(b.name));

export const named = (templates: readonly Template[], name: string) => templates.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());

export const readTemplates = async (dockpost: Dockpost) => inOrder((await dockpost.storage.get<Template[]>(KEY)) ?? []);

/** Changes what is stored now, which another window may have changed since this one read it. */
export async function changeTemplates(dockpost: Dockpost, change: (templates: Template[]) => Template[]): Promise<Template[]> {
  const next = inOrder(change(await readTemplates(dockpost)));
  await dockpost.storage.set(KEY, next);
  return next;
}

/** One line of the editor, as far as it matters here. */
export interface Line {
  text: string;
  /** It is, or holds, a quoted message. */
  quote: boolean;
}

/**
 * How many of the editor's lines are the user's own: those above the signature and above the
 * original of an answer, which starts after an empty line with who wrote it when.
 */
export function ownLines(lines: readonly Line[], signature: string, answers: boolean): number {
  const signed = signature.trim() ? lines.findIndex((l) => l.text.trim() === signature.trim()) : -1;
  let end = signed === -1 ? lines.length : signed;
  let quoted = answers ? lines.findIndex((l) => l.quote) : -1;
  if (quoted !== -1) {
    while (quoted > 0 && lines[quoted - 1]!.text.trim()) quoted--;
    end = Math.min(end, quoted);
  }
  while (end > 0 && !lines[end - 1]!.text.trim()) end--;
  return end;
}
