/** Question-and-answer list on native <details>, so it works without JavaScript and with the keyboard. */
export function FaqList({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((f) => (
        <details key={f.q} className="group rounded-3xl bg-card px-5 open:pb-4">
          <summary className="cursor-pointer list-none font-serif text-[17px] [&::-webkit-details-marker]:hidden">
            <span className="flex min-h-14 items-center justify-between gap-3">
              {f.q}
              <span aria-hidden="true" className="text-xl text-primary transition-transform group-open:rotate-45">
                +
              </span>
            </span>
          </summary>
          <p className="text-[16px] leading-7 text-foreground/85">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
