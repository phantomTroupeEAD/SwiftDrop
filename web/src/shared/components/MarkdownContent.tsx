import React, { useMemo } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { cn } from '@/shared/lib/utils';

function InlineMarkdown({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
          return (
            <strong key={idx} className="font-semibold text-foreground">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
          return (
            <code
              key={idx}
              className="rounded-sm border border-border-subtle bg-surface-subtle px-1 py-0.5 font-mono text-xs tabular-nums text-foreground"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length >= 3) {
          return (
            <em key={idx} className="italic">
              {part.slice(1, -1)}
            </em>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
}

interface MarkdownContentProps {
  content: string;
  compact?: boolean;
  emptyLabel?: string;
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  compact = false,
  emptyLabel = '',
}) => {
  const blocks = useMemo(() => {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const nodes: React.ReactNode[] = [];
    let idx = 0;

    while (idx < lines.length) {
      const trimmed = lines[idx].trim();

      if (!trimmed) {
        idx += 1;
        continue;
      }

      if (trimmed === '---' || trimmed === '***') {
        nodes.push(
          <hr key={idx} className={cn('border-border-subtle', compact ? 'my-2' : 'my-4')} />,
        );
        idx += 1;
        continue;
      }

      if (trimmed.startsWith('#### ')) {
        nodes.push(
          <h4
            key={idx}
            className={cn(
              'font-semibold text-foreground',
              compact ? 'mt-2 text-xs' : 'mt-3 text-sm',
            )}
          >
            <InlineMarkdown text={trimmed.slice(5)} />
          </h4>,
        );
        idx += 1;
        continue;
      }

      if (trimmed.startsWith('### ')) {
        nodes.push(
          <h3
            key={idx}
            className={cn(
              'font-semibold text-foreground',
              compact ? 'mt-2.5 text-sm' : 'mt-3 text-sm',
            )}
          >
            <InlineMarkdown text={trimmed.slice(4)} />
          </h3>,
        );
        idx += 1;
        continue;
      }

      if (trimmed.startsWith('## ')) {
        nodes.push(
          <h2
            key={idx}
            className={cn(
              'border-b border-border-subtle pb-1 font-display font-semibold tracking-tight text-foreground',
              compact ? 'mt-3 text-sm' : 'mt-5 pb-1.5 text-base',
            )}
          >
            <InlineMarkdown text={trimmed.slice(3)} />
          </h2>,
        );
        idx += 1;
        continue;
      }

      if (trimmed.startsWith('# ')) {
        nodes.push(
          <h1
            key={idx}
            className={cn(
              'font-display font-semibold tracking-tight text-foreground',
              compact ? 'text-base' : 'text-lg',
            )}
          >
            <InlineMarkdown text={trimmed.slice(2)} />
          </h1>,
        );
        idx += 1;
        continue;
      }

      if (trimmed.startsWith('> ')) {
        const quoteLines: string[] = [];
        const start = idx;
        while (idx < lines.length && lines[idx].trim().startsWith('> ')) {
          quoteLines.push(lines[idx].trim().slice(2));
          idx += 1;
        }
        nodes.push(
          <blockquote
            key={start}
            className="space-y-1 border-l-2 border-border-strong bg-surface-subtle px-3 py-2 text-xs leading-relaxed text-text-muted"
          >
            {quoteLines.map((q, qIdx) => (
              <p key={qIdx}>
                <InlineMarkdown text={q} />
              </p>
            ))}
          </blockquote>,
        );
        continue;
      }

      if (trimmed.startsWith('|') && idx + 1 < lines.length && lines[idx + 1].trim().startsWith('|')) {
        const start = idx;
        const tableLines: string[] = [];
        while (idx < lines.length && lines[idx].trim().startsWith('|')) {
          tableLines.push(lines[idx].trim());
          idx += 1;
        }
        const parseRow = (row: string) =>
          row
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map(cell => cell.trim());

        const headerCells = parseRow(tableLines[0]);
        const bodyRows = tableLines
          .slice(2)
          .filter(r => !/^[\s|:-]+$/.test(r))
          .map(parseRow);

        nodes.push(
          <div key={start} className="my-1.5 max-w-full">
            <Table className={compact ? 'text-xs' : 'text-xs'}>
              <TableHeader className="bg-surface-subtle">
                <TableRow>
                  {headerCells.map((cell, cIdx) => (
                    <TableHead key={cIdx} className="h-auto whitespace-nowrap px-2.5 py-2 text-xs font-semibold text-foreground">
                      <InlineMarkdown text={cell} />
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {bodyRows.map((row, rIdx) => (
                  <TableRow key={rIdx}>
                    {headerCells.map((_, cIdx) => (
                      <TableCell key={cIdx} className="px-2.5 py-2 align-top text-xs leading-snug text-foreground">
                        <InlineMarkdown text={row[cIdx] ?? ''} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>,
        );
        continue;
      }

      if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        const start = idx;
        const isOrdered = /^\d+\.\s+/.test(trimmed);
        const items: string[] = [];
        while (
          idx < lines.length &&
          (isOrdered ? /^\d+\.\s+/.test(lines[idx].trim()) : /^[-*]\s+/.test(lines[idx].trim()))
        ) {
          items.push(lines[idx].trim().replace(isOrdered ? /^\d+\.\s+/ : /^[-*]\s+/, ''));
          idx += 1;
        }
        const ListTag = isOrdered ? 'ol' : 'ul';
        nodes.push(
          <ListTag
            key={start}
            className={cn(
              'space-y-1 pl-4 text-sm leading-relaxed text-foreground',
              isOrdered ? 'list-decimal' : 'list-disc',
            )}
          >
            {items.map((item, iIdx) => (
              <li key={iIdx} className="break-words">
                <InlineMarkdown text={item} />
              </li>
            ))}
          </ListTag>,
        );
        continue;
      }

      nodes.push(
        <p key={idx} className="break-words text-sm leading-relaxed text-foreground">
          <InlineMarkdown text={trimmed} />
        </p>,
      );
      idx += 1;
    }

    return nodes;
  }, [compact, content]);

  if (!content.trim()) {
    return emptyLabel ? <p className="text-sm text-text-muted">{emptyLabel}</p> : null;
  }

  return <div className={cn('min-w-0', compact ? 'space-y-2' : 'space-y-2.5')}>{blocks}</div>;
};
