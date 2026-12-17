import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { asset } from "../lib/assets";

export function PageHead({ title, lead, crumb }: { title: string; lead: string; crumb: string }) {
  return (
    <section className="relative isolate overflow-clip pb-16 pt-24">
      <div aria-hidden="true" className="absolute -top-[40%] right-[20%] -z-10 h-[160%] w-[70%] [mask-image:linear-gradient(to_bottom,black_55%,transparent_80%)] bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--color-heat-3)_32%,transparent),transparent)]" />
      <div className="wrap">
        <p className="mb-6 text-sm text-muted"><Link to="/" className="text-ink-2">Nnwom</Link> / {crumb}</p>
        <h1 className="max-w-[16ch] text-display-s">{title}</h1>
        <p className="mt-4 max-w-[52ch] text-lead text-ink-2">{lead}</p>
      </div>
    </section>
  );
}

export type TocItem = { id: string; label: string };

function Toc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const io = new IntersectionObserver(
      (list) => list.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-20% 0px -70% 0px" },
    );
    items.forEach((i) => { const el = document.getElementById(i.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [items]);
  return (
    <nav aria-label="On this page" className="flex flex-wrap gap-4 text-sm lg:sticky lg:top-24 lg:grid lg:gap-0.5 lg:border-l lg:border-rule lg:pl-4">
      {items.map((i) => (
        <a
          key={i.id}
          href={`#${i.id}`}
          onClick={(e) => { e.preventDefault(); document.getElementById(i.id)?.scrollIntoView({ behavior: "smooth" }); }}
          className={`py-2 no-underline transition-colors duration-200 hover:text-ink ${active === i.id ? "text-ink underline decoration-accent decoration-2 underline-offset-[0.45em]" : "text-muted"}`}
        >{i.label}</a>
      ))}
    </nav>
  );
}

export function DocLayout({ toc, children }: { toc: TocItem[]; children: ReactNode }) {
  return (
    <div className="wrap grid items-start gap-16 pb-[120px] lg:grid-cols-[3fr_9fr]">
      <Toc items={toc} />
      <article className="min-w-0 text-ink-2 [&_ol]:m-0 [&_ol]:mt-4 [&_ol]:grid [&_ol]:list-decimal [&_ol]:max-w-[65ch] [&_ol]:gap-2 [&_ol]:pl-5 [&_li::marker]:text-accent [&_strong]:font-medium [&_strong]:text-ink">
        {children}
      </article>
    </div>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="border-b border-rule py-10 first:pt-0 last:border-0">
      <h2 className="mb-4 text-[2.441rem] leading-tight">{title}</h2>
      <div className="grid gap-4 [&>p]:max-w-[65ch]">{children}</div>
    </section>
  );
}

export function Figure({ src, alt, caption, className = "" }: { src: string; alt: string; caption: string; className?: string }) {
  return (
    <figure className={`m-0 max-w-[760px] ${className}`}>
      <img src={asset(src)} alt={alt} loading="lazy" decoding="async" className="w-full rounded-well border border-rule shadow-card" />
      <figcaption className="mt-3 text-sm text-muted">{caption}</figcaption>
    </figure>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-[65ch] rounded-well border border-rule bg-paper-2 px-6 py-4">
      <span aria-hidden="true" className="mb-3 block size-3 rounded-sm bg-accent" />
      <p className="text-ink-2">{children}</p>
    </div>
  );
}

export function Table({ head, rows }: { head: [string, string]; rows: [ReactNode, ReactNode][] }) {
  return (
    <table className="w-full max-w-[760px] border-collapse text-sm">
      <thead><tr>{head.map((h) => <th key={h} className="border-b border-rule py-3 pr-4 text-left align-top font-medium text-muted">{h}</th>)}</tr></thead>
      <tbody>{rows.map(([a, b], i) => (
        <tr key={i}><td className="w-[34%] border-b border-rule py-3 pr-4 align-top text-ink">{a}</td><td className="border-b border-rule py-3 pr-4 align-top text-ink-2">{b}</td></tr>
      ))}</tbody>
    </table>
  );
}
