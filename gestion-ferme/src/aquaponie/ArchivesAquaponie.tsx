import { useEffect, useMemo, useState } from "react";
import {
  Droplet,
  Droplets,
  FlaskConical,
  Sprout,
  FileSpreadsheet,
  FileText,
  LockKeyhole,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import toast from "react-hot-toast";
import { supabase } from "../supabaseClient";
import { chargerPages } from "../volailles/chargerPages";
import ActionModal, { ModalActions } from "../components/ActionModal";
import {
  annual,
  fmt,
  local,
  metrics,
  type EventRow,
  type Metric,
  type Table,
  type Annual,
} from "./bilanAnnuel";
import type { BassinAnalyseEau } from "./analyseEau";
import "./ArchivesAquaponie.css";

type Closed = { year: number; closed_at: string; records: number };
const fields: Record<string, string[]> = {
  water: Object.keys(metrics),
  product: ["quantity"],
  volume: ["quantity"],
  fish: ["quantity", "unit_weight_g"],
  start: ["quantity"],
  harvest: ["weight_kg", "value_eur"],
};
const names: Record<string, string> = {
  ...metrics,
  quantity: "Quantité",
  unit_weight_g: "Poids (g)",
  weight_kg: "Poids (kg)",
  value_eur: "Valeur (€)",
};
function Correction({
  event,
  close,
  refresh,
}: {
  event: EventRow;
  close: () => void;
  refresh: () => void;
}) {
  const [field, setField] = useState(fields[event.kind][0]),
    [value, setValue] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    if (!value.trim() || !Number.isFinite(Number(value)) || !reason.trim())
      return toast.error("Saisissez une valeur et un motif.");
    if (
      !confirm(
        "Déverrouiller cette ligne, appliquer la correction et reverrouiller immédiatement ?",
      )
    )
      return;
    setBusy(true);
    try {
      const expected = { ...event.item };
      if (event.kind === "fish" || event.kind === "harvest")
        delete expected.name;
      const { error } = await supabase.rpc("correct_aqua_event", {
        p_kind: event.kind,
        p_id: event.id,
        p_field: field,
        p_expected: expected,
        p_value: Number(value),
        p_reason: reason.trim(),
      });
      if (error) throw error;
      toast.success("Correction enregistrée et exercice reverrouillé.");
      refresh();
    } catch {
      toast.error(
        "Correction refusée. Vérifiez la valeur, vos droits et la version de la ligne.",
      );
      setBusy(false);
    }
  }
  return (
    <ActionModal
      title="Correction exceptionnelle"
      subtitle={event.day + " · Déverrouillage limité à une ligne"}
      icon={<LockKeyhole />}
      accent="warning"
      onClose={close}
      saving={busy}
    >
      <label>
        Champ
        <select
          value={field}
          onChange={(e) => {
            setField(e.target.value);
            setValue("");
          }}
        >
          {fields[event.kind].map((k) => (
            <option key={k} value={k}>
              {names[k]}
            </option>
          ))}
        </select>
      </label>
      <p>
        Valeur enregistrée · {fmt(event.item[field])} {event.item.unit}
      </p>
      <label>
        Nouvelle valeur
        <input
          type="number"
          step="any"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <label>
        Motif de la correction
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <ModalActions
        onCancel={close}
        saving={busy}
        onSave={save}
        label="Déverrouiller et corriger"
      />
    </ActionModal>
  );
}
function Grid({ t, edit }: { t: Table; edit?: (e: EventRow) => void }) {
  const [page, setPage] = useState(0);
  if (!t.rows.length)
    return (
      <p>
        {t.title === "Alimentation"
          ? "Aucune distribution enregistrée. Les rations conseillées ne sont pas des distributions."
          : "Aucun enregistrement disponible."}
      </p>
    );
  const canEdit = edit && t.events?.some((e) => fields[e.kind]);
  return (
    <>
      <div className="aa-scroll">
        <table>
          <thead>
            <tr>
              {t.head.map((h) => (
                <th key={h}>{h}</th>
              ))}
              {canEdit && <th>Administration</th>}
            </tr>
          </thead>
          <tbody>
            {t.rows.slice(page * 25, page * 25 + 25).map((row, i) => {
              const event = t.events?.[page * 25 + i];
              return (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>{fmt(v)}</td>
                  ))}
                  {canEdit && (
                    <td>
                      {event && fields[event.kind] && (
                        <button onClick={() => edit(event)}>Corriger</button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {t.rows.length > 25 && (
        <div className="aa-bar">
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Précédent
          </button>
          {page + 1} / {Math.ceil(t.rows.length / 25)}
          <button
            disabled={(page + 1) * 25 >= t.rows.length}
            onClick={() => setPage(page + 1)}
          >
            Suivant
          </button>
        </div>
      )}
    </>
  );
}
function Charts({ b }: { b: Annual }) {
  const [key, setKey] = useState<Metric>("conductivity"),
    [hidden, setHidden] = useState<string[]>([]);
  const data = b.monthly.map((m) => ({
    month: m.month,
    ...Object.fromEntries(m.readings.map((s, i) => ["p" + i, s[key]?.mean])),
  }));
  return (
    <section className="ar-panel">
      <h2>Évolution annuelle des paramètres d’eau</h2>
      <div className="aa-bar">
        {b.keys.map((k) => (
          <button key={k} aria-pressed={key === k} onClick={() => setKey(k)}>
            {metrics[k]}
          </button>
        ))}
        <button onClick={() => setHidden([])}>Tout afficher</button>
        <button onClick={() => setHidden(b.points.map((p) => p.id))}>
          Tout masquer
        </button>
      </div>
      <div className="aa-bar">
        {b.points.map((p) => (
          <label key={p.id}>
            <input
              type="checkbox"
              checked={!hidden.includes(p.id)}
              style={{ accentColor: p.color }}
              onChange={(e) =>
                setHidden(
                  e.target.checked
                    ? hidden.filter((x) => x !== p.id)
                    : [...hidden, p.id],
                )
              }
            />
            <i style={{ background: p.color }} />
            {p.name}
          </label>
        ))}
      </div>
      <p>
        Moyennes mensuelles · {metrics[key]} · Survolez un point pour afficher
        les extrêmes.
      </p>
      {b.points.some(
        (p, i) =>
          !hidden.includes(p.id) && b.monthly.some((m) => m.readings[i][key]),
      ) ? (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" />
            <YAxis width={48} domain={["auto", "auto"]} />
            <Tooltip
              content={({ active, label }) => {
                const m = b.monthly.find((x) => x.month === label);
                return active && m ? (
                  <div className="ar-panel">
                    <b>
                      {label} · {metrics[key]}
                    </b>
                    {b.points.map((p, i) => {
                      const s = m.readings[i][key];
                      return (
                        s &&
                        !hidden.includes(p.id) && (
                          <p key={p.id}>
                            {p.name} · {fmt(s.mean)} · min {fmt(s.min)} · max{" "}
                            {fmt(s.max)} ({s.n})
                          </p>
                        )
                      );
                    })}
                  </div>
                ) : null;
              }}
            />
            {b.points.map(
              (p, i) =>
                !hidden.includes(p.id) && (
                  <Line
                    key={p.id}
                    dataKey={"p" + i}
                    name={p.name}
                    stroke={p.color}
                    isAnimationActive={false}
                  />
                ),
            )}
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <p>Aucune valeur pour la sélection.</p>
      )}
      <h2>Évolution des ajouts d’eau</h2>
      {b.monthly.some((m) => m.volume != null) ? (
        <ResponsiveContainer width="100%" height={205}>
          <BarChart data={b.monthly}>
            <XAxis dataKey="month" />
            <YAxis width={48} />
            <Tooltip />
            <Bar
              dataKey="volume"
              name="Volume (L)"
              fill="#0284c7"
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p>Aucun volume renseigné.</p>
      )}
    </section>
  );
}
export default function ArchivesAquaponie({
  sources,
  chosen,choose,
  admin,
  refresh,
}: {
  sources: BassinAnalyseEau[];
  chosen?:number; choose:(y:number)=>void;
  admin: boolean;
  refresh: () => void;
}) {
  const [years, setYears] = useState<Closed[]>(),

    [loaded, setLoaded] = useState<{ year: number; events: EventRow[] }>(),
    [failed, fail] = useState(false),
    [editing, edit] = useState<EventRow>(),
    [busy, setBusy] = useState(false);
  const closed = years?.find((c) => c.year === chosen) ?? years?.[0];
  const year = closed?.year;
  useEffect(() => {
    let alive = true;
    chargerPages<Closed>((a, z) =>
      supabase
        .from("aquaponie_exercises")
        .select("*")
        .order("year", { ascending: false })
        .range(a, z),
    )
      .then((v) => {
        if (alive) setYears(v);
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!year) return;
    let alive = true;
    chargerPages<EventRow>((a, z) =>
      supabase
        .from("aquaponie_events")
        .select("*")
        .gte("day", year + "-01-01")
        .lt("day", year + 1 + "-01-01")
        .order("day", { ascending: false })
        .order("kind")
        .order("id")
        .range(a, z),
    )
      .then((events) => {
        if (alive) setLoaded({ year, events });
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
    };
  }, [year]);
  const b = useMemo(
    () =>
      loaded && loaded.year === year
        ? annual(year, loaded.events, sources)
        : null,
    [loaded, year, sources],
  );
  if (failed)
    return (
      <p role="alert">
        Archives indisponibles. Vérifiez la connexion, les droits et
        l’installation de archives-aquaponie.sql.{" "}
        <button onClick={refresh}>Réessayer</button>
      </p>
    );
  if (years && !years.length) return <p>Aucun exercice archivé disponible.</p>;
  if (!closed || !b) return <p role="status">Chargement des archives…</p>;
  const date = local(closed.closed_at);
  return (
    <div key={year} className="aqua-resume ar aa">
      <section className="ar-panel aa-bar">
        <label>
          Exercice{" "}
          <select value={year} onChange={(e) => choose(Number(e.target.value))}>
            {years?.map((y) => <option key={y.year}>{y.year}</option>)}
          </select>
        </label>
        <b>Archivé · Lecture seule</b> 01/01/{year} – 31/12/{year} · Clôture le{" "}
        {date} (Martinique) · {closed.records} enregistrements à la clôture
      </section>
      {loaded?.events.length!==Number(closed.records)&&<p role="alert">Le nombre de lignes accessibles diffère de la clôture. Vérifiez le journal et les droits avant d’utiliser ce bilan.</p>}
      <div className="ar-grid ar-kpis">
        {b.cards.map(([label, n], i) => {
          const Icon = [Droplet, FlaskConical, Droplets, Sprout][i];
          return (
            <article key={label}>
              <Icon
                style={{
                  color: ["#0d9488", "#d97706", "#0284c7", "#15803d"][i],
                  background: "color-mix(in srgb,currentColor 10%,white)",
                }}
              />
              <div>
                <small>{label}</small>
                <strong>{fmt(n)}</strong>
              </div>
            </article>
          );
        })}
      </div>
      <section className="ar-panel">
        <h2>Bilan annuel aquaponique</h2>
        <p>
          Les tirets indiquent une donnée indisponible. Les pesées ne permettent
          pas de déduire les mouvements de poissons. Seules les fins de culture
          datées dans le journal sont comptées.
        </p>
        <div className="aa-bar">
          {b.summary[0].rows.slice(4).map(([k, v]) => (
            <span key={k}>
              {k} <b>{fmt(v)}</b>
            </span>
          ))}
        </div>
        {b.summary
          .slice(1)
          .filter((t) => t.rows.length)
          .map((t) => (
            <div key={t.title}>
              <h3>{t.title}</h3>
              <Grid t={t} />
            </div>
          ))}
      </section>
      <Charts b={b} />
      {b.history.map((t) => (
        <details key={t.title} className="ar-panel">
          <summary>
            {t.title} ({t.rows.length})
          </summary>
          <Grid t={t} edit={admin ? edit : undefined} />
        </details>
      ))}
      <section className="vr-actions aa-exports">
        {(
          [
            ["Excel", FileSpreadsheet],
            ["PDF", FileText],
          ] as const
        ).map(([label, Icon]) => (
          <button
            key={label}
            disabled={busy}
            className="vr-delivery"
            onClick={async () => {
              setBusy(true);
              try {
                await (
                  await import("./exportAnnuel")
                ).exportAnnual(b, label, date);
              } catch {
                toast.error("Export impossible.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <span className="vr-icon">
              <Icon />
            </span>
            <span>
              <strong>Exporter {label}</strong>
              <small>Exercice {year} · Bilan et historiques</small>
            </span>
          </button>
        ))}
      </section>
      {editing && (
        <Correction
          event={editing}
          close={() => edit(undefined)}
          refresh={refresh}
        />
      )}
    </div>
  );
}
