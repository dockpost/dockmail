/** The plain-text alternative of what the editor wrote: lines, `- ` items, `> ` quotes, links with their address. */
// ponytail: regular expressions over the editor's own simple markup; a nested quote loses its inner `>`.
export function toText(html: string): string {
  const lines = html
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
      const shown = strip(label);
      const target = decode(href);
      return shown === target || `mailto:${shown}` === target ? shown : `${shown} (${target})`;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<\/?(div|p|ul|ol|h\d)(\s[^>]*)?>/gi, "\n")
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, quoted: string) => {
      const body = strip(quoted).trim().split("\n");
      return `\n${body.map((line) => (line ? `> ${line}` : ">")).join("\n")}\n`;
    });
  return strip(lines)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Plain text as editor content: escaped, one line per line. */
export function fromText(text: string): string {
  return escape(text).replace(/\n/g, "<br>");
}

function strip(html: string): string {
  return decode(html.replace(/<[^>]*>/g, ""));
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "");
}

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
