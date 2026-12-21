import { Apercu, Stats, Historique, type Actions } from "./SuiviEau";
import { ChartLine } from "lucide-react";
import { periodesEau, type PeriodeEau } from "./analyseEau";
import IconeEau from "./IconeEau";
import { capturerGraphiqueEau } from "./capturerGraphiqueEau";
import { preparerRapportEau } from "./rapportEau";
import { reperesProduits, type AjoutProduitEau } from "./ajoutsProduits";
import { useRef, useState } from "react";
import {
  CartesianGrid,
  ResponsiveContainer,
  ReferenceLine,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { dateMartinique } from "./heureMesure";
import {
  analyserEau,
  sourcesAnalyseEau,
  couleursEau,
  type MesureAnalyseEau,
  type BassinAnalyseEau,
  type MetriqueEau,
} from "./analyseEau";
const heure = (instant: number) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: "America/Martinique",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
const jour = (instant: number) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: "America/Martinique",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(instant));
const nombre = (v: number) =>
  v.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
function graduations(debut: number, fin: number, compact: boolean) {
  const jourMs = 86400000;
  const jours = (fin - debut) / jourMs;
  if (jours === 1)
    return Array.from({ length: 7 }, (_, i) => debut + i * 4 * 3600000);
  if (compact) return Array.from({ length: 8 }, (_, i) => debut + i * jourMs);
  const n = Math.min(8, jours);
  return Array.from(
    { length: n },
    (_, i) => debut + Math.round((i * (jours - 1)) / (n - 1)) * jourMs,
  );
}
export default function AnalyseEau({
  onMesure,
  controleProduit,
  controleEau,
  mesures,
  bassins,
  cuves = [],
  onModifier,
  onSupprimer,
  onAjouterProduit,
  compact = false,
  ajouts = [],
  ajoutsEau = [],
  onAjouterEau,
}: Actions & {
  onAjouterEau?: () => void;
  ajoutsEau?: AjoutProduitEau[];
  compact?: boolean;
  ajouts?: AjoutProduitEau[];
  mesures: MesureAnalyseEau[];
  bassins: BassinAnalyseEau[];
  cuves?: { id: string; name: string }[];
  onModifier?: (id: string) => void;
  onSupprimer?: (id: string) => void;
  onAjouterProduit?: () => void;
}) {
  const [metrique, setMetrique] = useState<MetriqueEau>("conductivity");
  const [date, setDate] = useState(dateMartinique);

  const [periode, setPeriode] = useState<PeriodeEau>("semaine");
  const [start, setStart] = useState(date);
  const [expanded, setExpanded] = useState(false);
  type PointLecture = {
    id: string;
    instant: number;
    valeur: number;
    bassin: string;
  };
  const [lecture, setLecture] = useState<{
    metrique: MetriqueEau;
    date: string;
    periode: string;
    point: PointLecture;
  } | null>(null);
  const [masques, setMasques] = useState<string[]>([]);
  const disponibles = sourcesAnalyseEau(bassins, cuves, mesures);
  const selection = disponibles
    .filter((b) => !masques.includes(b.id))
    .map((b) => b.id);
  const dateValide =
    (periode !== "personnalisee" || (!!start && start <= date)) &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(`${date}T00:00:00-04:00`));
  const donnees = dateValide
    ? analyserEau(
        mesures,
        disponibles,
        selection,
        metrique,
        date,
        periode,
        start,
      )
    : null;
  const seriesGraphique =
    donnees?.series.map((serie, index) =>
      compact && index === 0 ? { ...serie, couleur: "#0d9488" } : serie,
    ) ?? [];
  const [produitChoisi, setProduitChoisi] = useState<string | null>(null);
  const reperes = donnees
    ? reperesProduits(ajouts, selection, donnees.debut, donnees.fin)
    : [];
  const reperesEau = donnees
    ? reperesProduits(ajoutsEau, selection, donnees.debut, donnees.fin)
    : [];
  const [eauChoisie, setEauChoisie] = useState<string | null>(null);
  const eau = reperesEau.find((a) => a.id === eauChoisie);
  const produit = reperes.find((a) => a.id === produitChoisi);
  const detailsProduit = produit
    ? reperes.filter((a) => a.instant === produit.instant)
    : [];
  const detailsEau = eau
    ? reperesEau.filter((a) => a.instant === eau.instant)
    : [];
  const nom =
    metrique === "ph"
      ? "pH"
      : metrique === "temperature_c"
        ? "Température (°C)"
        : "EC (µS/cm)";
  const zoneGraphique = useRef<HTMLDivElement>(null);
  const [exportEnCours, setExportEnCours] = useState(false);
  const [erreurExport, setErreurExport] = useState("");
  const exporter = async (format: "excel" | "pdf") => {
    if (compact || !donnees || !selection.length || exportEnCours) return;
    const rapport = preparerRapportEau(
      donnees,
      reperes,
      metrique === "conductivity"
        ? "EC"
        : metrique === "ph"
          ? "pH"
          : "Température (°C)",
      periode,
      reperesEau,
    );
    setExportEnCours(true);
    setErreurExport("");
    try {
      const graphique = await capturerGraphiqueEau(
        zoneGraphique.current?.querySelector("svg.recharts-surface") || null,
        donnees.series,
        reperesEau.length > 0,
      );
      const module = await import("./exportEau");
      if (format === "excel") await module.exporterEauExcel(rapport, graphique);
      else module.exporterEauPdf(rapport, graphique);
    } catch {
      setErreurExport("L’export a échoué. Réessayez.");
    } finally {
      setExportEnCours(false);
    }
  };
  const lectureVisible =
    lecture &&
    lecture.metrique === metrique &&
    lecture.date === date &&
    lecture.periode === periode &&
    donnees?.series.some((s) =>
      s.points.some((p) => p.id === lecture.point.id),
    );

  return (
    <>
      {!compact && (
        <Apercu
          sources={disponibles}
          mesures={mesures}
          onMesure={onMesure}
          onAjouterProduit={onAjouterProduit}
          onAjouterEau={onAjouterEau}
        />
      )}
      <section
        className={
          compact ? "water-analysis water-analysis-compact" : "we-box we-chart"
        }
        aria-label="Analyse des paramètres d’eau"
      >
        {!compact && (
          <>
            <div className="we-tools">
              <h2>
                <ChartLine />
                Évolution des paramètres de l’eau
              </h2>
              <div
                className="we-tools"
                role="group"
                aria-label="Exporter les données filtrées"
              >
                <button
                  type="button"
                  disabled={
                    !donnees ||
                    !selection.length ||
                    exportEnCours ||
                    (!donnees.releves.length &&
                      !reperes.length &&
                      !reperesEau.length)
                  }
                  onClick={() => void exporter("excel")}
                >
                  <IconeEau nom="export" /> Exporter Excel
                </button>
                <button
                  type="button"
                  disabled={
                    !donnees ||
                    !selection.length ||
                    exportEnCours ||
                    (!donnees.releves.length &&
                      !reperes.length &&
                      !reperesEau.length)
                  }
                  onClick={() => void exporter("pdf")}
                >
                  <IconeEau nom="export" /> Exporter PDF
                </button>
                {exportEnCours && (
                  <span role="status">Préparation de l’export…</span>
                )}
              </div>
              {erreurExport && <p role="alert">{erreurExport}</p>}
            </div>
            <button
              className="we-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              Filtres du graphique
            </button>
            <div className={expanded ? "we-filter open" : "we-filter"}>
              <div className="we-tools">
                {(
                  [
                    ["temperature_c", "Température"],
                    ["ph", "pH"],
                    ["conductivity", "EC"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    aria-pressed={metrique === k}
                    onClick={() => setMetrique(k)}
                  >
                    {label}
                  </button>
                ))}
                <select
                  aria-label="Période"
                  value={periode}
                  onChange={(e) => setPeriode(e.target.value as PeriodeEau)}
                >
                  {(
                    [
                      "semaine",
                      "15",
                      "30",
                      "90",
                      "personnalisee",
                      "jour",
                      "mois",
                    ] as const
                  ).map((k) => (
                    <option key={k} value={k}>
                      {periodesEau[k]}
                    </option>
                  ))}
                </select>
                {periode === "personnalisee" && (
                  <label>
                    Début
                    <input
                      type="date"
                      value={start}
                      onChange={(e) => setStart(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  {periode === "mois" ? "Mois de la date" : "Fin"}
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <fieldset className="we-tools">
                <legend>Bassins et cuves à comparer</legend>
                {disponibles.map((b, i) => (
                  <label key={b.id}>
                    <input
                      type="checkbox"
                      checked={!masques.includes(b.id)}
                      onChange={(e) =>
                        setMasques((ancien) =>
                          e.target.checked
                            ? ancien.filter((id) => id !== b.id)
                            : [...ancien, b.id],
                        )
                      }
                    />
                    <span
                      style={{
                        background:
                          donnees?.series.find((s) => s.id === b.id)?.couleur ||
                          couleursEau[i % couleursEau.length],
                      }}
                      aria-hidden="true"
                    />
                    {b.name}
                  </label>
                ))}
              </fieldset>
              <div className="we-tools">
                <button type="button" onClick={() => setMasques([])}>
                  Tout afficher
                </button>
                <button
                  type="button"
                  onClick={() => setMasques(disponibles.map((b) => b.id))}
                >
                  Tout masquer
                </button>
              </div>
            </div>
            <small>{nom} · Heures de Martinique</small>
            {donnees &&
              !!(
                donnees.sansHeure ||
                donnees.sansValeur ||
                donnees.generales
              ) && (
                <p>
                  Relevés hors courbes · {donnees.sansHeure} sans heure ·{" "}
                  {donnees.sansValeur} sans valeur · {donnees.generales}{" "}
                  généraux
                </p>
              )}
          </>
        )}
        <div className={compact ? "water-analysis-layout" : undefined}>
          <div className={compact ? "water-analysis-main" : undefined}>
            {compact && (
              <div className="water-compact-heading">
                <small>7 derniers jours · {nom}</small>
                <div
                  className="water-metric-tabs"
                  role="group"
                  aria-label="Paramètre du résumé"
                >
                  {(
                    [
                      ["conductivity", "Conductivité (EC)"],
                      ["ph", "pH"],
                      ["temperature_c", "Température"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={metrique === key}
                      onClick={() => setMetrique(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {detailsEau.map((eau) => (
              <div
                key={eau.id}
                className="water-selected-reading water-selected-addition"
                role="status"
              >
                <strong>Ajout d’eau · {nombre(Number(eau.quantity))} L</strong>
                <span>
                  {jour(eau.instant)} à {heure(eau.instant)}
                </span>
                {eau.notes && <p>{eau.notes}</p>}
                <button
                  type="button"
                  aria-label="Fermer le détail de l’ajout d’eau"
                  onClick={() => setEauChoisie(null)}
                >
                  ×
                </button>
              </div>
            ))}
            {!dateValide ? (
              <p role="status">Choisissez une date valide.</p>
            ) : !disponibles.length ? (
              <p role="status">Aucun bassin ni cuve à comparer.</p>
            ) : !selection.length ? (
              <p role="status">Sélectionnez au moins un bassin ou une cuve.</p>
            ) : !donnees ||
              (!donnees.nbPoints && !reperes.length && !reperesEau.length) ? (
              <p className="aquaponie-empty">
                Aucun relevé de {nom} avec une heure connue pour la sélection et
                la période choisies.
              </p>
            ) : (
              <>
                {!donnees?.nbPoints && (
                  <p role="status">
                    {compact ? (
                      "Aucune mesure exploitable pour ce paramètre. Seuls les ajouts sont affichés à leur heure réelle."
                    ) : (
                      <>
                        Aucun relevé de {nom} exploitable : seuls les ajouts
                        sont positionnés à leur heure réelle, sans valeur de{" "}
                        {nom} associée.
                      </>
                    )}
                  </p>
                )}
                <div
                  ref={zoneGraphique}
                  className="water-time-chart"
                  role="group"
                  aria-label={`Comparaison du ${nom} par bassin et cuve avec les heures réelles des relevés`}
                >
                  {/* Sans relevé, les bornes du domaine maintiennent les repères Recharts sans tracer de série. */}
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart
                      data={
                        donnees.nbPoints
                          ? undefined
                          : [
                              {
                                instant: donnees.debut,
                                valeur: donnees.domaine[0],
                              },
                              {
                                instant: donnees.fin,
                                valeur: donnees.domaine[1],
                              },
                            ]
                      }
                      margin={{ top: 16, right: 16, bottom: 20, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        type="number"
                        dataKey="instant"
                        domain={[donnees.debut, donnees.fin]}
                        ticks={graduations(donnees.debut, donnees.fin, compact)}
                        tickFormatter={(v) =>
                          donnees.fin - donnees.debut === 86400000
                            ? v === donnees.fin
                              ? "24:00"
                              : heure(v)
                            : jour(v)
                        }
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis
                        tick={!donnees.nbPoints ? false : { fontSize: 12 }}
                        tickLine={!!donnees.nbPoints}
                        axisLine={!!donnees.nbPoints}
                        type="number"
                        dataKey="valeur"
                        domain={donnees.domaine}
                        tickFormatter={nombre}
                        width={!donnees.nbPoints ? 0 : 58}
                      />
                      {reperes
                        .filter(
                          (a, i, l) =>
                            l.findIndex((b) => b.instant === a.instant) === i,
                        )
                        .map((a) => (
                          <ReferenceLine
                            key={a.id}
                            x={a.instant}
                            stroke="#b45309"
                            strokeDasharray="5 4"
                            label={(props: unknown) => {
                              const { viewBox } = props as {
                                viewBox?: { x: number; y: number };
                              };
                              return viewBox ? (
                                <g
                                  transform={`translate(${viewBox.x},${viewBox.y + 12})`}
                                  tabIndex={0}
                                  role="button"
                                  aria-label={`Voir l’ajout de ${a.product_name} à ${heure(a.instant)}`}
                                  style={{ cursor: "pointer" }}
                                  onClick={() => setProduitChoisi(a.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      setProduitChoisi(a.id);
                                    }
                                  }}
                                >
                                  <circle
                                    r={11}
                                    fill="#ffa21a"
                                    stroke="white"
                                  />
                                  <g transform="translate(-7,-7)" color="white">
                                    <svg
                                      width="14"
                                      height="14"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="white"
                                      strokeWidth="2"
                                    >
                                      <path d="M9 3h6M10 3v7L4 20h16l-6-10V3M7 16h10" />
                                    </svg>
                                  </g>
                                </g>
                              ) : (
                                <g />
                              );
                            }}
                          />
                        ))}
                      {reperesEau
                        .filter(
                          (a, i, l) =>
                            l.findIndex((b) => b.instant === a.instant) === i,
                        )
                        .map((a) => (
                          <ReferenceLine
                            key={`eau-${a.id}`}
                            x={a.instant}
                            stroke="#0284c7"
                            strokeDasharray="3 4"
                            label={(props: unknown) => {
                              const { viewBox } = props as {
                                viewBox?: { x: number; y: number };
                              };
                              return viewBox ? (
                                <g
                                  transform={`translate(${viewBox.x},${viewBox.y + 38})`}
                                  tabIndex={0}
                                  role="button"
                                  aria-label={`Ajout d’eau : ${a.quantity} L, ${jour(a.instant)} à ${heure(a.instant)}`}
                                  style={{ cursor: "pointer" }}
                                  onClick={() => setEauChoisie(a.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      setEauChoisie(a.id);
                                    }
                                  }}
                                >
                                  <circle
                                    r={11}
                                    fill="#0284c7"
                                    stroke="white"
                                  />
                                  <svg
                                    x={-7}
                                    y={-7}
                                    width={14}
                                    height={14}
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="white"
                                    strokeWidth={2}
                                  >
                                    <path d="M12 3C10 7 5 12 5 16a7 7 0 0 0 14 0c0-4-5-9-7-13Z" />
                                  </svg>
                                </g>
                              ) : (
                                <g />
                              );
                            }}
                          />
                        ))}
                      <Tooltip
                        cursor={{ strokeDasharray: "3 3" }}
                        content={({ active, payload }) => {
                          const point = payload?.[0]?.payload as
                            | {
                                bassin: string;
                                instant: number;
                                valeur: number;
                              }
                            | undefined;
                          return active &&
                            point &&
                            (!compact || donnees.nbPoints) ? (
                            <div className="water-point-tooltip">
                              <strong>{point.bassin}</strong>
                              <span>
                                {jour(point.instant)} à {heure(point.instant)}
                              </span>
                              <b>
                                {nom} :{" "}
                                {point.valeur.toLocaleString("fr-FR", {
                                  maximumFractionDigits: 20,
                                })}
                              </b>
                            </div>
                          ) : null;
                        }}
                      />
                      {seriesGraphique.flatMap((serie) =>
                        serie.segments.map((points, i) => (
                          <Scatter
                            key={`${serie.id}-${i}`}
                            name={serie.name}
                            data={points}
                            fill={serie.couleur}
                            shape={(props: unknown) => {
                              const { cx, cy, payload } = props as {
                                cx: number;
                                cy: number;
                                payload: PointLecture;
                              };
                              const choisir = () =>
                                setLecture({
                                  metrique,
                                  date,
                                  periode,
                                  point: payload,
                                });
                              return (
                                <circle
                                  className="water-chart-point"
                                  cx={cx}
                                  cy={cy}
                                  r={6}
                                  fill={serie.couleur}
                                  stroke="#fff"
                                  strokeWidth={1.5}
                                  tabIndex={0}
                                  role="button"
                                  aria-label={`${payload.bassin}, ${jour(payload.instant)} à ${heure(payload.instant)}, ${nom} ${nombre(payload.valeur)}`}
                                  onPointerDown={choisir}
                                  onClick={choisir}
                                  onFocus={choisir}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      choisir();
                                    }
                                  }}
                                />
                              );
                            }}
                            line={
                              points.length > 1
                                ? { stroke: serie.couleur, strokeWidth: 2 }
                                : false
                            }
                            lineType="joint"
                            isAnimationActive={false}
                          />
                        )),
                      )}
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                {detailsProduit.map((produit) => (
                  <div
                    key={produit.id}
                    className="water-selected-reading"
                    role="status"
                  >
                    <strong>
                      {produit.product_name} · {produit.target_label}
                    </strong>
                    <span>
                      {jour(produit.instant)} à {heure(produit.instant)} ·{" "}
                      {produit.quantity} {produit.unit}
                    </span>
                    <button
                      type="button"
                      aria-label="Fermer le détail du produit"
                      onClick={() => setProduitChoisi(null)}
                    >
                      ×
                    </button>
                  </div>
                ))}
                {lectureVisible && lecture && (
                  <div className="water-selected-reading" role="status">
                    <strong>
                      {lecture.point.bassin} · {jour(lecture.point.instant)} à{" "}
                      {heure(lecture.point.instant)}
                    </strong>
                    <b>
                      {nom} :{" "}
                      {lecture.point.valeur.toLocaleString("fr-FR", {
                        maximumFractionDigits: 20,
                      })}
                    </b>
                    <button
                      type="button"
                      aria-label="Fermer le détail du relevé"
                      onClick={() => setLecture(null)}
                    >
                      ×
                    </button>
                  </div>
                )}
                <div className="water-chart-legend">
                  {seriesGraphique
                    .filter((s) => !compact || s.points.length)
                    .map((s) => (
                      <span key={s.id}>
                        <i style={{ background: s.couleur }} />
                        {s.name}
                      </span>
                    ))}
                </div>
                {
                  <div className="water-compact-product-legend">
                    <span>
                      <IconeEau nom="produit" /> Ajout de produit
                    </span>
                    <span>
                      <IconeEau nom="goutte" /> Ajout d’eau
                    </span>
                  </div>
                }
              </>
            )}
          </div>
        </div>

        {!compact && donnees && <Stats data={donnees} nom={nom} />}
      </section>
      {!compact && (
        <Historique
          mesures={mesures}
          sources={disponibles}
          data={donnees}
          selection={selection}
          ajouts={ajouts}
          ajoutsEau={ajoutsEau}
          controleProduit={controleProduit}
          controleEau={controleEau}
          onModifier={onModifier}
          onSupprimer={onSupprimer}
        />
      )}
    </>
  );
}
