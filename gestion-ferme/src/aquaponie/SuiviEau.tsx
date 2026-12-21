import { useState, type RefObject } from "react";
import {
  Droplet,
  Droplets,
  FlaskConical,
  Pencil,
  Trash2,
  Zap,
  History,
  ClipboardList,
} from "lucide-react";
import {
  couleursEau,
  type analyserEau,
  type BassinAnalyseEau,
  type MesureAnalyseEau,
} from "./analyseEau";
import type { ControleAjout, AjoutProduitEau } from "./ajoutsProduits";
import "./SuiviEau.css";

type Sources = { mesures: MesureAnalyseEau[]; sources: BassinAnalyseEau[] };
type Analyse = ReturnType<typeof analyserEau>;
export type Actions = {
  onMesure?: () => void;
  controleProduit?: RefObject<ControleAjout | null>;
  controleEau?: RefObject<ControleAjout | null>;
};
const cible = (m: MesureAnalyseEau) =>
  m.target_type === "cuve" ? "cuve:" + m.tank_id : m.basin_id;
const dateHeure = (d: string, h?: string | null) =>
  d.split("-").reverse().join("/") +
  " · " +
  (h?.slice(0, 5) || "Heure inconnue");
const fmt = (n?: number | null, ec = false) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("fr-FR", {
        minimumFractionDigits: ec ? 3 : 0,
        maximumFractionDigits: 3,
      });
const colonnes = ["Temp. (°C)", "pH", "EC (µS/cm)"];
function Valeurs({ m }: { m?: MesureAnalyseEau }) {
  return (
    <>
      {[m?.temperature_c, m?.ph, m?.conductivity].map((n, i) => (
        <td key={i} data-label={colonnes[i]}>
          {fmt(n, i === 2)}
        </td>
      ))}
    </>
  );
}
function Point({
  sources,
  id,
}: {
  sources: BassinAnalyseEau[];
  id: string | null;
}) {
  const i = sources.findIndex((s) => s.id === id);
  return i < 0 ? (
    <>{id?.startsWith("cuve:") ? "Toutes les cuves" : "Tous les bassins"}</>
  ) : (
    <strong>
      <i style={{ background: couleursEau[i % couleursEau.length] }} />
      {sources[i].name}
    </strong>
  );
}
export function Apercu({
  mesures,
  sources,
  onMesure,
  onAjouterProduit,
  onAjouterEau,
}: Sources &
  Actions & { onAjouterProduit?: () => void; onAjouterEau?: () => void }) {
  return (
    <>
      <section className="we-box we-quick">
        <h2>
          <Zap />
          Actions rapides
        </h2>
        <div>
          {(
            [
              [
                Droplet,
                "Enregistrer une mesure",
                "Température, pH, EC",
                onMesure,
                "#0D9488",
              ],
              [
                FlaskConical,
                "Ajout de produit",
                "Enregistrer un apport",
                onAjouterProduit,
                "#D97706",
              ],
              [
                Droplets,
                "Ajout d’eau",
                "Enregistrer un volume",
                onAjouterEau,
                "#0284C7",
              ],
            ] as const
          ).map(([Icon, title, desc, open, color]) => (
            <button type="button" key={title} onClick={open}>
              <Icon style={{ color }} />
              <span>
                {title}
                <small>{desc}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="we-box">
        <h2>
          <ClipboardList />
          Dernières mesures
        </h2>
        <table>
          <thead>
            <tr>
              {["Bassin / Cuve", "Date / Heure (Martinique)", ...colonnes].map(
                (c) => (
                  <th key={c}>{c}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => {
              const m = mesures.find((m) => cible(m) === s.id);
              return (
                <tr key={s.id}>
                  <td>
                    <Point sources={sources} id={s.id} />
                  </td>
                  <td>
                    {m
                      ? dateHeure(m.measure_date, m.measure_time)
                      : "Aucun relevé"}
                  </td>
                  <Valeurs m={m} />
                </tr>
              );
            })}
          </tbody>
        </table>
        {!sources.length && <p>Aucun bassin ni cuve.</p>}
      </section>
    </>
  );
}
export function Stats({ data, nom }: { data: Analyse; nom: string }) {
  return (
    <div className="we-stats">
      {data.series.map((s) => {
        const vals = s.points.map((p) => p.valeur),
          last = s.points.at(-1),
          ec = nom.startsWith("EC");
        return (
          <article key={s.id} style={{ borderTopColor: s.couleur }}>
            <strong>{s.name}</strong>
            <small>{vals.length} relevé(s) horodaté(s)</small>
            {last && (
              <>
                <b>
                  {fmt(last.valeur, ec)} {nom}
                </b>
                <small>
                  {new Date(last.instant).toLocaleString("fr-FR", {
                    timeZone: "America/Martinique",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </small>
                <span>
                  Min {fmt(Math.min(...vals), ec)} · Max{" "}
                  {fmt(Math.max(...vals), ec)}
                </span>
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
type Props = Sources &
  Actions & {
    data: Analyse | null;
    selection: string[];
    ajouts: AjoutProduitEau[];
    ajoutsEau: AjoutProduitEau[];
    onModifier?: (id: string) => void;
    onSupprimer?: (id: string) => void;
  };
export function Historique({
  mesures,
  sources,
  data,
  selection,
  ajouts,
  ajoutsEau,
  controleEau,
  controleProduit,
  onModifier,
  onSupprimer,
}: Props) {
  const [tab, setTab] = useState(0),
    [scope, setScope] = useState("all"),
    [query, setQuery] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [page, setPage] = useState(1);
  const labels = ["Mesures", "Ajouts de produits", "Ajouts d’eau"];
  const rows = mesures.map((m) => ({
    date: m.measure_date,
    time: m.measure_time,
    id: m.id,
    source: cible(m),
    text: sources.find((s) => s.id === cible(m))?.name || "",
    edit: () => onModifier?.(m.id),
    remove: () => onSupprimer?.(m.id),
    cells: (
      <>
        <td>
          <Point sources={sources} id={cible(m)} />
        </td>
        <Valeurs m={m} />
      </>
    ),
  }));
  function additions(list: AjoutProduitEau[], water: boolean) {
    const ref = water ? controleEau : controleProduit;
    return list.map((a) => ({
      date: a.addition_date,
      time: a.addition_time,
      id: a.id,
      source: a.target_type === "cuve" ? "cuve:" + a.tank_id : a.basin_id,
      text: [a.product_name, a.target_label, a.notes].join(" "),
      edit: () => ref?.current?.ouvrir(a),
      remove: () => ref?.current?.supprimer?.(a),
      cells: (
        <>
          {!water && <td>{a.product_name}</td>}
          <td data-label={water ? "Volume" : "Quantité"}>
            {a.quantity} {a.unit}
          </td>
          <td data-label="Destination">{a.target_label}</td>
          <td data-label="Observation">{a.notes || "—"}</td>
        </>
      ),
    }));
  }
  const groups = [
    rows,
    additions(ajouts, false),
    additions(ajoutsEau, true),
  ].map((group) =>
    group.filter((r) => {
      const t = Date.parse(r.date + "T00:00:00-04:00");
      return (
        (scope === "all" ||
          (data &&
            t >= data.debut &&
            t < data.fin &&
            (scope === "period" ||
              !r.source ||
              selection.includes(r.source)))) &&
        (!from || r.date >= from) &&
        (!to || r.date <= to) &&
        r.text.toLowerCase().includes(query.trim().toLowerCase())
      );
    }),
  );
  const list = groups[tab].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.time || "").localeCompare(a.time || ""),
  );
  const pages = Math.max(1, Math.ceil(list.length / 10)),
    current = Math.min(pages, page);
  const headers = [
    "Date / Heure",
    ...(tab === 0
      ? ["Bassin / Cuve", ...colonnes]
      : [
          ...(tab === 1 ? ["Produit", "Quantité"] : ["Volume"]),
          "Destination",
          "Observation",
        ]),
    "Actions",
  ];
  return (
    <section className="we-box we-history">
      <h2>
        <History />
        Historique du suivi
      </h2>
      <div className="we-tools" onChange={() => setPage(1)}>
        {labels.map((l, i) => (
          <button
            key={l}
            aria-pressed={tab === i}
            onClick={() => {
              setTab(i);
              setPage(1);
            }}
          >
            {l} ({groups[i].length})
          </button>
        ))}
        <select
          aria-label="Portée de l’historique"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="all">Tout l’historique</option>
          <option value="period">Période sélectionnée</option>
          <option value="points">Période et points sélectionnés</option>
        </select>
        <input
          type="search"
          aria-label="Recherche"
          placeholder="Point, produit, observation"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label>
          Du
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Au
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      {from && to && from > to && (
        <p role="alert">La date de début doit précéder la date de fin.</p>
      )}
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.slice((current - 1) * 10, current * 10).map((r) => (
            <tr key={r.id}>
              <td>{dateHeure(r.date, r.time)}</td>
              {r.cells}
              <td>
                <button aria-label={"Modifier " + r.date} onClick={r.edit}>
                  <Pencil />
                </button>
                <button aria-label={"Supprimer " + r.date} onClick={r.remove}>
                  <Trash2 color="#dc2626" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p>Aucun enregistrement.</p>}
      <div className="we-tools">
        <button disabled={current === 1} onClick={() => setPage(current - 1)}>
          Précédent
        </button>
        {current} / {pages}
        <button
          disabled={current === pages}
          onClick={() => setPage(current + 1)}
        >
          Suivant
        </button>
      </div>
    </section>
  );
}
