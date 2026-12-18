import { useEffect, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { REPO } from "../data/site";
import { Button } from "./Button";
import { Mark } from "./icons";
import { ThemeToggle } from "./ThemeToggle";

export type ScrollState = { scroll?: string } | null;

/** A link to a page that also scrolls to one of its sections. */
export function GoTo({ to, section, children, className }: { to: string; section: string; children: ReactNode; className?: string }) {
  return <Link to={to} state={{ scroll: section }} className={className}>{children}</Link>;
}

function useScrollOnNavigate() {
  const { pathname, state } = useLocation();
  const target = (state as ScrollState)?.scroll;
  useEffect(() => {
    if (!target) { window.scrollTo(0, 0); return; }
    const t = setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: "smooth" }), 60);
    return () => clearTimeout(t);
  }, [pathname, target]);
}

const link = "text-sm text-ink-2 no-underline transition-colors duration-200 hover:text-ink";

function Nav() {
  const active = ({ isActive }: { isActive: boolean }) =>
    `${link} ${isActive ? "!text-ink underline decoration-accent decoration-2 underline-offset-[0.5em]" : ""}`;
  return (
    <header className="sticky top-0 z-[300] border-b border-rule bg-paper/80 backdrop-blur-[14px]">
      <div className="wrap flex min-h-[72px] items-center justify-between gap-6">
        <Link to="/" aria-label="Nnwom home" className="inline-flex items-center gap-3 font-display text-[1.5625rem] tracking-[-0.02em] no-underline">
          <Mark /> Nnwom
        </Link>
        <nav aria-label="Main">
          <ul className="m-0 flex list-none items-center gap-6 p-0 md:gap-8">
            <li className="hidden md:block"><GoTo to="/" section="features" className={link}>Features</GoTo></li>
            <li className="hidden md:block"><NavLink to="/quick-start" className={active}>Quick start</NavLink></li>
            <li className="hidden md:block"><NavLink to="/ai-assistant" className={active}>AI Assistant</NavLink></li>
            <li className="hidden md:block"><NavLink to="/support" className={active}>Support</NavLink></li>
            <li><ThemeToggle /></li>
            <li><Button to="/download" small>Download</Button></li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

const colHead = "mb-3 text-sm font-medium text-muted";
const colLink = "text-sm text-ink-2 no-underline hover:text-ink hover:underline";

function Footer() {
  return (
    <footer className="border-t border-rule pb-10 pt-24">
      <div className="wrap grid grid-cols-2 gap-8 md:grid-cols-[5fr_2fr_2fr_2fr]">
        <div className="col-span-2 md:col-span-1">
          <Link to="/" className="mb-4 inline-flex items-center gap-3 font-display text-[1.5625rem] no-underline"><Mark /> Nnwom</Link>
          <p className="text-sm text-muted">Lyrics and media on the projector, built for churches everywhere. Free for Windows, Mac and Linux.</p>
        </div>
        <div>
          <h4 className={colHead}>Product</h4>
          <ul className="m-0 grid list-none gap-2 p-0">
            <li><GoTo to="/" section="features" className={colLink}>Features</GoTo></li>
            <li><Link to="/download" className={colLink}>Download</Link></li>
            <li><GoTo to="/download" section="releases" className={colLink}>What is new</GoTo></li>
          </ul>
        </div>
        <div>
          <h4 className={colHead}>Learn</h4>
          <ul className="m-0 grid list-none gap-2 p-0">
            <li><Link to="/quick-start" className={colLink}>Quick start</Link></li>
            <li><Link to="/ai-assistant" className={colLink}>AI Assistant</Link></li>
            <li><Link to="/support" className={colLink}>Support</Link></li>
          </ul>
        </div>
        <div>
          <h4 className={colHead}>Project</h4>
          <ul className="m-0 grid list-none gap-2 p-0">
            <li><a href={REPO} className={colLink}>Source on GitHub</a></li>
            <li><a href={`${REPO}/issues`} className={colLink}>Report a problem</a></li>
            <li><a href={`${REPO}/releases`} className={colLink}>All releases</a></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  useScrollOnNavigate();
  return (
    <>
      <a href="#main" className="absolute -top-24 left-4 z-[500] rounded-full bg-accent px-4 py-2 text-accent-ink focus:top-4">Skip to content</a>
      <Nav />
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
