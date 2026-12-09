"use client";

import { useId, useRef, useState } from "react";
import styles from "./saCreuDetails.module.css";

type Figure = { src: string; caption: string; alt: string };
type Property = { key: string; name: string; label: string; summary: string; plot: Figure | null; plans: Figure[] };
type Table = { title: string; columns: string[]; rows: string[][]; note: string };
type Card = { title: string; body: string };
type Metric = { value: string; label: string };
type Bar = { label: string; prior: number; conditional: number };
type Source = { label: string; href: string };
type Section = { id: string; title: string; eyebrow: string; lead: string; paragraphs: string[]; metrics: Metric[]; tables: Table[]; bars: Bar[]; items: Card[]; sources: Source[]; figures: Figure[] };
const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const rasterData = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const asRecord = (x: unknown): Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {};
const str = (x: unknown, limit = 3000): string => typeof x === "string" ? x.trim().slice(0, limit) : "";
const list = (x: unknown, limit: number): unknown[] => Array.isArray(x) ? x.slice(0, limit) : [];
const slug = (x: unknown): string => { const id = str(x, 64); return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(id) ? id : ""; };
const unique = <T,>(values: T[], key: (value: T) => string) => values.filter((value, i) => values.findIndex((other) => key(other) === key(value)) === i);
function validFigure(x: unknown, fallback: string): Figure | null {
  const d = asRecord(x);
  const src = d.src;
  if (typeof src !== "string" || src.length > 1_500_000 || !rasterData.test(src)) return null;
  const caption = str(d.caption, 240) || fallback;
  return { src, caption, alt: str(d.alt, 400) || caption };
}
function asProperty(x: unknown): Property | null {
  const d = asRecord(x);
  const key = slug(d.key);
  const name = str(d.name, 120);
  if (!key || !name) return null;
  const plot = validFigure(d.plot, name + " plot");
  const plans = list(d.plans, 8).flatMap((v, i) => {
    const plan = validFigure(v, name + " · plan " + (i + 1));
    return plan ? [plan] : [];
  });
  return plot || plans.length ? { key, name, label: str(d.label, 150), summary: str(d.summary), plot, plans } : null;
}
function asTable(x: unknown): Table | null {
  const d = asRecord(x);
  const columns = list(d.columns, 8).map((v) => str(v, 120));
  const rows = list(d.rows, 32).flatMap((v) => {
    if (!Array.isArray(v) || v.length !== columns.length) return [];
    return [v.map((v) => str(v, 1200))];
  });
  return columns.length >= 2 && columns.every(Boolean) && rows.length ? { columns, rows, title: str(d.title, 150), note: str(d.note) } : null;
}
function asSection(x: unknown): Section | null {
  const d = asRecord(x);
  const id = slug(d.id), title = str(d.title, 140);
  if (!id || !title) return null;
  const validBar = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e12;
  return {
    id, title, eyebrow: str(d.eyebrow, 100), lead: str(d.lead),
    paragraphs: list(d.paragraphs, 18).map((v) => str(v)).filter(Boolean),
    metrics: list(d.metrics, 12).map(asRecord).map((v) => ({ value: str(v.value, 40), label: str(v.label, 180) })).filter((v) => v.value && v.label),
    tables: list(d.tables, 10).flatMap((v) => { const table = asTable(v); return table ? [table] : []; }),
    items: list(d.items, 18).map(asRecord).map((v) => ({ title: str(v.title, 130), body: str(v.body) })).filter((v) => v.title && v.body),
    bars: list(d.bars, 12).map(asRecord).flatMap((v) => {
      const label = str(v.label, 100), prior = v.prior, conditional = v.conditional;
      return label && validBar(prior) && validBar(conditional) ? [{ label, prior, conditional }] : [];
    }),
    figures: list(d.figures, 6).flatMap((v, i) => {
      const figure = validFigure(v, title + " · figure " + (i + 1));
      return figure ? [figure] : [];
    }),
    sources: list(d.sources, 16).map(asRecord).flatMap((v) => {
      const label = str(v.label, 160);
      if (!label || typeof v.href !== "string" || v.href.length > 1800) return [];
      try {
        const url = new URL(v.href);
        if (url.protocol === "https:" && !url.username && !url.password) return [{ label, href: url.href }];
      } catch { /* An invalid URL cannot become a link. */ }
      return [];
    }),
  };
}

function useImageDialog() {
  const [selected, setSelected] = useState<Figure | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialogTitle = useId();
  function show(figure: Figure, button: HTMLButtonElement) {
    trigger.current = button;
    setSelected(figure);
    dialog.current?.showModal();
  }
  function thumbnail(figure: Figure, eager = false) {
    return <figure className={styles.figure}>
      <button type="button" className={styles.preview} aria-label={"Enlarge " + figure.caption}
        onClick={(event) => show(figure, event.currentTarget)}>
        {/* Raster data URLs are explicitly validated and local to the protected view. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={figure.src} alt={figure.alt} loading={eager ? "eager" : "lazy"} decoding="async" />
        <span aria-hidden="true" className={styles.expand}>↗</span>
      </button>
      <figcaption>{figure.caption}</figcaption>
    </figure>;
  }
  const modal = <dialog ref={dialog} className={styles.dialog} aria-labelledby={dialogTitle}
      onClose={() => { setSelected(null); setZoomed(false); trigger.current?.focus(); }}>
      <div className={styles.dialogHeader}>
        <h3 id={dialogTitle}>{selected?.caption || "Enlarged image"}</h3>
        <div className={styles.dialogActions}>
          <button type="button" aria-pressed={zoomed} onClick={() => setZoomed((value) => !value)}>Actual size</button>
          <button type="button" onClick={() => dialog.current?.close()} autoFocus>Close</button>
        </div>
      </div>
      {selected && <div className={zoomed ? styles.zoomed : styles.fitted} role="region" aria-label="Image preview" tabIndex={zoomed ? 0 : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={selected.src} alt={selected.alt} decoding="async" />
      </div>}
    </dialog>;
  return { thumbnail, modal };
}

function Figures({ properties }: { properties: Property[] }) {
  const { thumbnail, modal } = useImageDialog();
  return <section id="sa-creu-site-plans" aria-labelledby="sa-creu-site-title" className={styles.section}>
    <p className={styles.eyebrow}>The estate</p>
    <h2 id="sa-creu-site-title">Villas, plots &amp; floor plans</h2>
    <p className={styles.lead}>Select a villa, then select an image to enlarge it. Plot lines are indicative and shown for discussion; refer to the current title and survey for legal boundaries.</p>
    <nav className={styles.propertyNav} aria-label="Villas">
      {properties.map((property) => <a key={property.key} href={"#sa-creu-villa-" + property.key}>{property.name}</a>)}
    </nav>
    <div className={styles.properties}>
      {properties.map((property, i) => <article id={"sa-creu-villa-" + property.key} className={styles.property} key={property.key}>
        <header className={styles.propertyHeader}>
          {property.label && <p className={styles.eyebrow}>{property.label}</p>}
          <h3>{property.name}</h3>
          {property.summary && <p>{property.summary}</p>}
        </header>
        {property.plot && thumbnail(property.plot, i === 0)}
        {property.plans.length > 0 && <details className={styles.planGroup}>
          <summary>Floor plans and drawings <span>{property.plans.length} {property.plans.length === 1 ? "sheet" : "sheets"}</span></summary>
          <div className={styles.plans}>
            {property.plans.map((plan, j) => <div key={j}>{thumbnail(plan)}</div>)}
          </div>
        </details>}
      </article>)}
    </div>
    {modal}
  </section>;
}

function Comparison({ bars }: { bars: Bar[] }) {
  const maximum = Math.max(1, ...bars.flatMap((bar) => [bar.prior, bar.conditional]));
  return <figure className={styles.chart} aria-label="Gross revenue comparison in euros">
    <figcaption className={styles.chartKey}>
      <span className={styles.priorKey}>Original scenario</span>
      <span className={styles.conditionalKey}>Conditional scenario</span>
    </figcaption>
    {bars.map((bar, i) => <div className={styles.barGroup} key={i}>
      <strong>{bar.label}</strong>
      {([["Original scenario", bar.prior, "priorBar"], ["Conditional scenario", bar.conditional, "conditionalBar"]] as const).map(([label, amount, css]) =>
        <div className={styles.barLine} key={label}>
          <span className={styles.chartLabel}>{label}</span>
          <div className={styles.track} aria-hidden="true"><div className={styles[css]} style={{ width: (100 * amount / maximum).toFixed(2) + "%" }} /></div>
          <span className={styles.amount}>{euro.format(amount)}</span>
        </div>)}
    </div>)}
  </figure>;
}

function ProductSection({ section }: { section: Section }) {
  const sectionId = "sa-creu-section-" + section.id;
  const { thumbnail, modal } = useImageDialog();
  return <section className={styles.section} id={sectionId} aria-labelledby={sectionId + "-heading"}>
    {section.eyebrow && <p className={styles.eyebrow}>{section.eyebrow}</p>}
    <h2 id={sectionId + "-heading"}>{section.title}</h2>
    {section.lead && <p className={styles.lead}>{section.lead}</p>}
    {section.metrics.length > 0 && <dl className={styles.metrics}>
      {section.metrics.map((m, i) => <div key={i} className={styles.metric}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}
    </dl>}
    {section.bars.length > 0 && <Comparison bars={section.bars} />}
    {section.paragraphs.length > 0 && <div className={styles.prose}>{section.paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>}
    {section.items.length > 0 && <div className={styles.items}>
      {section.items.map((item, i) => <article key={i}><h3>{item.title}</h3><p>{item.body}</p></article>)}
    </div>}
    {section.figures.length > 0 && <div className={styles.sectionFigures}>
      {section.figures.map((figure, i) => <div key={i}>{thumbnail(figure)}</div>)}
      {modal}
    </div>}
    {section.tables.map((table, i) => {
      const name = table.title || section.title + " · Table " + (i + 1);
      return <div key={i} className={styles.tableCard}>
        <div role="region" aria-label={name + " (scroll to see all columns)"} tabIndex={0} className={styles.tableScroll}>
          <table>
            <caption>{name}</caption>
            <thead><tr>{table.columns.map((column, j) => <th scope="col" key={j}>{column}</th>)}</tr></thead>
            <tbody>{table.rows.map((row, j) => <tr key={j}>{row.map((cell, k) => k === 0 ? <th scope="row" key={k}>{cell}</th> : <td key={k}>{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {table.note && <p className={styles.note}>{table.note}</p>}
      </div>;
    })}
    {section.sources.length > 0 && <ul className={styles.sources}>
      {section.sources.map((link, i) => <li key={i}><a href={link.href} target="_blank" rel="noopener noreferrer">{link.label} ↗</a></li>)}
    </ul>}
  </section>;
}

export default function SaCreuDetails({ content }: { content: unknown }) {
  const data = asRecord(content);
  const properties = unique(list(data.properties, 4).flatMap((value) => { const item = asProperty(value); return item ? [item] : []; }), (x) => x.key);
  const sections = unique(list(data.sections, 12).flatMap((value) => { const item = asSection(value); return item ? [item] : []; }), (x) => x.id);
  if (!properties.length && !sections.length) return null;
  const updatedLabel = str(data.updatedLabel, 140);
  return <div className={styles.details} id="sa-creu-details">
    <header className={styles.intro}>
      <p className={styles.eyebrow}>MZS GROUP · Private presentation</p>
      <h2>Explore the project</h2>
      <p>Confidential discussion material. Please do not forward without the sender’s prior permission.</p>
      {updatedLabel && <p className={styles.updated}>{updatedLabel}</p>}
    </header>
    <nav className={styles.navigation} aria-label="Presentation sections">
      {properties.length > 0 && <a href="#sa-creu-site-plans">Villas &amp; plans</a>}
      {sections.map((section) => <a key={section.id} href={"#sa-creu-section-" + section.id}>{section.eyebrow || section.title}</a>)}
    </nav>
    {properties.length > 0 && <Figures properties={properties} />}
    {sections.map((section) => <ProductSection section={section} key={section.id} />)}
  </div>;
}
