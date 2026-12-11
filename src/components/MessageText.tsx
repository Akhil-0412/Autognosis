import type { ReactNode } from "react";

/**
 * Renders Sparky's plain-text replies with a little structure: blank lines
 * separate paragraphs, "1." lines become a numbered list and "- " lines a
 * bulleted one. The backend already strips markdown, so nothing here is ever
 * interpreted as HTML.
 */

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ol"; items: string[]; start: number }
  | { kind: "ul"; items: string[] };

const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;
const BULLET = /^\s*[-•]\s+(.*)$/;

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.split("\n")) {
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      if (last?.kind === "p") blocks.push({ kind: "p", lines: [] });
      continue;
    }
    const numbered = NUMBERED.exec(line);
    if (numbered) {
      const item = numbered[2] ?? "";
      if (last?.kind === "ol") last.items.push(item);
      else blocks.push({ kind: "ol", items: [item], start: Number(numbered[1]) || 1 });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      const item = bullet[1] ?? "";
      if (last?.kind === "ul") last.items.push(item);
      else blocks.push({ kind: "ul", items: [item] });
      continue;
    }
    if (last?.kind === "p") last.lines.push(line.trim());
    else blocks.push({ kind: "p", lines: [line.trim()] });
  }
  return blocks.filter((b) => (b.kind === "p" ? b.lines.length > 0 : b.items.length > 0));
}

export function MessageText({ text }: { text: string }) {
  const blocks = parse(text);
  const out: ReactNode[] = blocks.map((block, i) => {
    if (block.kind === "ol") {
      return (
        <ol
          key={i}
          start={block.start}
          className="ml-5 list-decimal space-y-1.5 marker:text-ion/70"
        >
          {block.items.map((item, j) => (
            <li key={j} className="pl-1">
              {item}
            </li>
          ))}
        </ol>
      );
    }
    if (block.kind === "ul") {
      return (
        <ul key={i} className="ml-5 list-disc space-y-1 marker:text-ion/70">
          {block.items.map((item, j) => (
            <li key={j} className="pl-1">
              {item}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={i} className="whitespace-pre-line">
        {block.lines.join("\n")}
      </p>
    );
  });
  return <div className="space-y-3 text-[15px] leading-relaxed text-text/90">{out}</div>;
}
