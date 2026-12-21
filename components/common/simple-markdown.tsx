import { Fragment } from 'react';

/** Inline **bold** only; everything else is plain text (React escapes it). */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}

/**
 * Renders the small Markdown subset used by lib/content: blank-line separated blocks,
 * a block that is a whole **bold** line becomes a subheading, "· " lines become a list,
 * and pipe tables become a scrollable table. No HTML is ever injected.
 */
export function SimpleMarkdown({ source }: { source: string }) {
  const blocks = source.split(/\n{2,}/);
  return (
    <div className="flex flex-col gap-4 text-[17px] leading-8">
      {blocks.map((block, bi) => {
        const lines = block.split('\n').filter((l) => l.trim() !== '');
        const out: React.ReactNode[] = [];
        let list: string[] = [];
        let table: string[][] = [];
        const flush = () => {
          if (list.length) {
            out.push(
              <ul key={`l${out.length}`} className="flex flex-col gap-1.5 pl-1">
                {list.map((l, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden="true" className="mt-3 size-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{inline(l)}</span>
                  </li>
                ))}
              </ul>,
            );
            list = [];
          }
          if (table.length) {
            const [head, ...rows] = table;
            out.push(
              <div key={`t${out.length}`} className="overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full min-w-[560px] text-[15px] leading-6">
                  <thead className="bg-subtle text-left">
                    <tr>{head!.map((h, i) => <th key={i} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map((r, ri) => (
                      <tr key={ri} className="border-t border-border">
                        {r.map((c, ci) => <td key={ci} className="px-3 py-2 align-top">{inline(c)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>,
            );
            table = [];
          }
        };
        for (const line of lines) {
          if (line.startsWith('|')) {
            if (/^\|\s*:?-/.test(line)) continue;
            table.push(line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
            continue;
          }
          if (line.startsWith('· ')) {
            list.push(line.slice(2));
            continue;
          }
          flush();
          if (/^\*\*[^*]+\*\*$/.test(line.trim())) out.push(<h2 key={`h${out.length}`} className="mt-2 text-xl text-primary-hover">{line.trim().slice(2, -2)}</h2>);
          else out.push(<p key={`p${out.length}`}>{inline(line)}</p>);
        }
        flush();
        return <Fragment key={bi}>{out}</Fragment>;
      })}
    </div>
  );
}
