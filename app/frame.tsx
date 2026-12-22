import LinkButton from "./link-button";
import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import {
  ArrowUp,
  ArrowLeft,
  Sun,
  Moon,
  Menu,
  X,
  Settings2,
} from "lucide-react";
import { BrandMark, Stencil } from "./stencil";
const Clay = dynamic(() => import("./clay"), {
  ssr: false,
  loading: () => <div className="sl-fallback" />,
});
const tabs = {
  Compose: "Compose",
  Contacts: "Import",
  Drafts: "Review",
  Sent: "Tracker",
};
export function Masthead({
  tab,
  drafts,
  connected,
}: {
  tab: string;
  drafts: number;
  connected: boolean;
}) {
  const [open, toggle] = useState(false),
    [dark, set] = useState(false);
  useEffect(() => {
    set(localStorage.getItem("sd-tone") === "dark");
  }, []);
  useEffect(() => {
    document.documentElement.dataset.tone = dark ? "dark" : "light";
  }, [dark]);
  return (
    <header
      id="top"
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      <div className="wrap bar">
        <a aria-label="SideDoor home" className="lockup" href="?page=Compose">
          <BrandMark />
          <Stencil text="SideDoor" />
        </a>
        <nav id="pages" data-open={open}>
          {Object.entries(tabs).map(([label, path]) => (
            <a
              href={"?page=" + path}
              key={path}
              aria-current={tab === label ? "page" : undefined}
              className={tab === label ? "active" : ""}
            >
              {label}
              {label === "Drafts" && <b>{drafts}</b>}
            </a>
          ))}
        </nav>
        <div className="actions">
          <button
            aria-label={dark ? "Light mode" : "Dark mode"}
            onClick={() => {
              localStorage.setItem("sd-tone", dark ? "light" : "dark");
              set(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <a
            className="settings primary"
            aria-label={connected ? "Settings" : "Agents"}
            aria-current={tab === "Settings" ? "page" : undefined}
            href="?page=Profile"
          >
            <Settings2 />
            {connected ? "Settings" : "Agents"}
          </a>
          <button
            className="burger"
            aria-expanded={open}
            aria-controls="pages"
            aria-label="Menu"
            onClick={() => toggle(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
export function Hero({
  contacts,
  drafts,
  sent,
}: {
  contacts: number;
  drafts: number;
  sent: number;
}) {
  return (
    <>
      <section className="heroGrid">
        <div className="headline">
          <small>Personal email studio</small>
          <h1 aria-label="Write your outreach">
            <Stencil text="Write your" />
            <Stencil text="outreach" />
          </h1>
          <p>
            Turn your résumé and contact list into individual drafts. Review
            each email before opening Gmail.
          </p>
        </div>
        <div className="object">
          <Clay
            zoom={0.98}
            accent="#ff6a1a"
            label="Clay sculpture"
            hint="Drag to rotate"
          />
        </div>
      </section>
      <div className="counts">
        {[
          ["Contacts", contacts, "#recipients"],
          ["Drafts", drafts, "?page=Review"],
          ["Sent", sent, "?page=Tracker"],
        ].map(([label, n, url]) => (
          <a key={label} href={String(url)}>
            <strong>{String(n).padStart(2, "0")}</strong>
            {label}
          </a>
        ))}
        <LinkButton
          className="primary"
          href={contacts ? "#recipients" : "?page=Import"}
        >
          {contacts ? "Choose recipients" : "Import contacts"}
        </LinkButton>
      </div>
      <div className="spacer" />
    </>
  );
}
export function Title({ tab }: { tab: string }) {
  return (
    <div className="sectionTitle">
      <h1 aria-label={tab}>
        <Stencil text={tab === "Résumé" ? "Resume" : tab} />
      </h1>
      <a href="?page=Compose">
        <ArrowLeft /> Compose
      </a>
    </div>
  );
}
export function Footer() {
  return (
    <footer className="wrap">
      <div className="footline">
        <small>SideDoor / Email studio</small>
        <a href="#workspace">
          Back to top <ArrowUp />
        </a>
      </div>
      <div className="word" aria-hidden="true">
        {Array.from("SIDEDOOR", (c, i) => (
          <div key={i}>
            <Stencil text={c} sw={1.2} />
          </div>
        ))}
      </div>
    </footer>
  );
}
