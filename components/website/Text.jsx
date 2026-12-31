import { parseText } from '@/lib/website/text';
import { markdownToInline } from '@/lib/workspace/inline';

/** Pages are linked as /path. `base` is where the website is mounted. Files are the same everywhere. */
export const siteHref = (base, href) =>
  href.startsWith('/') && !href.startsWith('/assets/') ? `${base}${href === '/' && base ? '' : href}` : href;
export const outside = (href) =>
  /^https?:/i.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {};

function Styled({ text, styles }) {
  let out = text;
  if (styles.code) out = <code>{out}</code>;
  if (styles.underline) out = <u>{out}</u>;
  if (styles.strike) out = <s>{out}</s>;
  if (styles.italic) out = <em>{out}</em>;
  if (styles.bold) out = <strong>{out}</strong>;
  return out;
}

function Line({ content, base }) {
  return content.map((part, i) =>
    part.type === 'link' ? (
      <a key={i} href={siteHref(base, part.href)} {...outside(part.href)}>
        {part.content.map((c, j) => (
          <Styled key={j} {...c} />
        ))}
      </a>
    ) : (
      <Styled key={i} {...part} />
    ),
  );
}

/** One line of words with bold, italic and links in it. */
export const InlineText = ({ text, base }) => <Line content={markdownToInline(text)} base={base} />;

export function RichText({ source, base, className }) {
  if (typeof source !== 'string' || !source.trim()) return null;
  return (
    <div className={`s-text ${className ?? ''}`}>
      {parseText(source).map((node, i) => {
        if (node.type === 'heading') {
          const Tag = node.level === 2 ? 'h2' : 'h3';
          return (
            <Tag key={i}>
              <Line content={node.content} base={base} />
            </Tag>
          );
        }
        if (node.type === 'list') {
          const Tag = node.ordered ? 'ol' : 'ul';
          return (
            <Tag key={i} className={node.checks ? 's-checks' : undefined}>
              {node.items.map((item, j) => (
                <li key={j}>
                  <Line content={item} base={base} />
                </li>
              ))}
            </Tag>
          );
        }
        const lines = node.lines.flatMap((line, j) => [
          j > 0 && <br key={`b${j}`} />,
          <Line key={j} content={line} base={base} />,
        ]);
        if (node.type === 'quote') return <blockquote key={i}>{lines}</blockquote>;
        // A paragraph written in italics from its first word to its last is small print.
        const fine = node.lines.every(
          (line) =>
            line.length > 0 &&
            line.every((part) =>
              (part.type === 'link' ? part.content : [part]).every((piece) => piece.styles.italic),
            ),
        );
        return (
          <p key={i} className={fine ? 's-fine' : undefined}>
            {lines}
          </p>
        );
      })}
    </div>
  );
}
