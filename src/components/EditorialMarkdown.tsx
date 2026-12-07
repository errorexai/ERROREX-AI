import React from 'react';
import { isMostlyRtl } from '../utils/rtl';

interface EditorialMarkdownProps {
  content: string;
  forceEditorialSerif?: boolean;
  forceRtl?: boolean;
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\[[^\]]+\]\(https:\/\/[^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
      if (linkMatch && isSafeHttpsUrl(linkMatch[2])) {
        parts.push(
          <a
            key={match.index}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-dotted underline-offset-2 hover:opacity-80"
            style={{ color: 'var(--accent)' }}
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={match.index} className="font-semibold" style={{ color: 'var(--text-primary)' }}>
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={match.index} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={match.index}
          className="rounded px-1.5 py-0.5 font-mono-tabular text-[0.86em]"
          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent)' }}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export const EditorialMarkdown: React.FC<EditorialMarkdownProps> = React.memo(({
  content,
  forceEditorialSerif = false,
  forceRtl = false,
}) => {
  const rtl = forceRtl || isMostlyRtl(content);
  const lines = content.replace(/\r\n/g, '\n').split('\n');

  const elements: React.ReactNode[] = [];
  let listBuffer: { ordered: boolean; items: string[] } | null = null;

  const flushList = (keyPrefix: string) => {
    if (!listBuffer) return;
    const ListTag = listBuffer.ordered ? 'ol' : 'ul';
    elements.push(
      <ListTag
        key={keyPrefix}
        className={`my-3 space-y-1.5 ${
          listBuffer.ordered ? 'list-decimal' : 'list-disc'
        } ${rtl ? 'pr-5' : 'pl-5'}`}
      >
        {listBuffer.items.map((item, idx) => (
          <li key={idx} className="leading-relaxed" style={{ color: 'var(--text-primary)' }}>
            {renderInline(item)}
          </li>
        ))}
      </ListTag>
    );
    listBuffer = null;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();

    if (!line) {
      flushList(`list-${index}`);
      elements.push(<div key={`sp-${index}`} className="h-3" />);
      return;
    }

    const imgMatch = line.match(/^!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)$/);
    if (imgMatch && isSafeHttpsUrl(imgMatch[2])) {
      flushList(`list-${index}`);
      const altText = imgMatch[1].trim() || 'Reference photo';
      const imgUrl = imgMatch[2].trim();
      elements.push(
        <figure
          key={`img-${index}`}
          className="my-3 inline-block max-w-xs overflow-hidden rounded-xl border p-2"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <a href={imgUrl} target="_blank" rel="noopener noreferrer" className="block">
            <img
              src={imgUrl}
              alt={altText}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={(e) => {
                const fig = e.currentTarget.closest('figure');
                if (fig) fig.style.display = 'none';
              }}
              className="max-h-72 w-auto rounded-lg object-contain mx-auto"
            />
          </a>
          {altText && (
            <figcaption className="mt-1.5 text-center text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {altText}
            </figcaption>
          )}
        </figure>
      );
      return;
    }

    if (line.startsWith('### ')) {
      flushList(`list-${index}`);
      elements.push(
        <h4
          key={`h3-${index}`}
          className="mt-4 mb-1.5 text-sm font-semibold tracking-wide"
          style={{ color: 'var(--accent)' }}
        >
          {renderInline(line.slice(4))}
        </h4>
      );
      return;
    }

    if (line.startsWith('## ') || line.startsWith('# ')) {
      flushList(`list-${index}`);
      const headingText = line.replace(/^#{1,2}\s+/, '');
      elements.push(
        <h3
          key={`h2-${index}`}
          className="font-editorial mt-3 mb-2 text-xl font-semibold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          {renderInline(headingText)}
        </h3>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)/);
    if (bulletMatch) {
      if (listBuffer && listBuffer.ordered) flushList(`list-${index}`);
      if (!listBuffer) listBuffer = { ordered: false, items: [] };
      listBuffer.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)/);
    if (orderedMatch) {
      if (listBuffer && !listBuffer.ordered) flushList(`list-${index}`);
      if (!listBuffer) listBuffer = { ordered: true, items: [] };
      listBuffer.items.push(orderedMatch[1]);
      return;
    }

    flushList(`list-${index}`);
    elements.push(
      <p
        key={`p-${index}`}
        className={`leading-[1.75] ${
          rtl ? 'font-urdu text-lg' : forceEditorialSerif ? 'font-editorial text-lg leading-[1.85]' : 'text-[15px]'
        }`}
        style={{ color: 'var(--text-primary)' }}
      >
        {renderInline(line)}
      </p>
    );
  });

  flushList('list-end');

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className={`space-y-1 ${rtl ? 'text-right' : 'text-left'}`}>
      {elements}
    </div>
  );
});
