/** The plain-text alternative of what the editor holds: lines, `- ` items, `> ` quotes, links with their address. */
// ponytail: regular expressions over sanitized markup; a quoted table becomes a line per row.
export function toText(html: string): string {
  let lines = html
    .replace(/\s*\n\s*/g, " ")
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
      const shown = strip(label);
      return !shown.trim() || shown === href || `mailto:${shown}` === href ? shown : `${shown} (${href})`;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<\/t[dh]>/gi, " ")
    .replace(/<\/?(div|p|ul|ol|h\d|pre|table|tr)(\s[^>]*)?>/gi, "\n");
  // The innermost quotes first, so each level adds its own `> `.
  for (let before = ""; before !== lines; ) {
    before = lines;
    lines = lines.replace(/<blockquote[^>]*>((?:(?!<blockquote)[\s\S])*?)<\/blockquote>/gi, (_, quoted: string) => {
      const body = tidy(strip(quoted)).split("\n");
      return `\n${body.map((line) => (line.trim() ? `&gt; ${line.trim()}` : "&gt;")).join("\n")}\n`;
    });
  }
  return decode(tidy(strip(lines)));
}

const tidy = (lines: string) =>
  lines
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Plain text as editor content: escaped, one line per line. */
export function fromText(text: string): string {
  return escape(text).replace(/\n/g, "<br>");
}

function strip(html: string): string {
  return html.replace(/<[^>]*>/g, "");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "");
}

export function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
