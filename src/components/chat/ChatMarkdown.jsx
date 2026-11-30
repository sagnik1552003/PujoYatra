// Renders the small Markdown subset the assistant is told to use (see the
// STYLE rules in rag/llm/prompts.js): paragraphs, "- " / "1. " lists,
// **bold**, *italic*. Anything else shows as plain text.
//
// Builds React elements — never dangerouslySetInnerHTML — so whatever the
// model outputs (including stray HTML) is displayed as text, not executed.
// A full Markdown library would be ~30–50 kB for features the prompt
// already forbids (headings, tables, links).

function renderInline(text, keyPrefix) {
  // Split on **bold** and *italic* runs, keeping the delimiters' contents.
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g);
  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>;
    return part;
  });
}

function withLineBreaks(text, keyPrefix) {
  return text.split('\n').flatMap((line, i, all) => {
    const nodes = renderInline(line, `${keyPrefix}-${i}`);
    return i < all.length - 1 ? [...nodes, <br key={`${keyPrefix}-br-${i}`} />] : nodes;
  });
}

export default function ChatMarkdown({ text }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let para = [];
  let list = null; // { ordered, items: [] }

  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join('\n') });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ type: list.ordered ? 'ol' : 'ul', items: list.items });
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet || numbered)[1]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.replace(/^#+\s*/, '')); // stray headings → plain text
    }
  }
  flushPara();
  flushList();

  return blocks.map((b, i) =>
    b.type === 'p' ? (
      <p key={i}>{withLineBreaks(b.text, `p${i}`)}</p>
    ) : (
      (() => {
        const Tag = b.type;
        return (
          <Tag key={i}>
            {b.items.map((item, j) => (
              <li key={j}>{renderInline(item, `l${i}-${j}`)}</li>
            ))}
          </Tag>
        );
      })()
    )
  );
}
