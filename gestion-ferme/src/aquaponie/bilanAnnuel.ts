import { couleursEau, type BassinAnalyseEau } from "./analyseEau.ts";
export const metrics = {
  temperature_c: "Température (°C)",
  ph: "pH",
  conductivity: "EC (µS/cm)",
};
export type Metric = keyof typeof metrics;
export type EventRow = {
  id: string;
  day: string;
  kind:
    | "water"
    | "volume"
    | "product"
    | "fish"
    | "start"
    | "end"
    | "harvest"
    | "equipment";
  item: Record<string, string | number | null>;
};
export type Cell = string | number | null;
export type Table = {
  title: string;
  head: string[];
  rows: Cell[][];
  events?: EventRow[];
};
export const months = [
  "Jan",
  "Fév",
  "Mar",
  "Avr",
  "Mai",
  "Juin",
  "Juil",
  "Août",
  "Sep",
  "Oct",
  "Nov",
  "Déc",
];
export const fmt = (n: Cell) =>
  typeof n === "number"
    ? n.toLocaleString("fr-FR", { maximumFractionDigits: 3 })
    : (n ?? "—");
export const local = (d: string) =>
  new Date(d).toLocaleString("fr-FR", {
    timeZone: "America/Martinique",
    dateStyle: "short",
    timeStyle: "short",
  });
const day = (r: EventRow) => r.day.split("-").reverse().join("/");
const when = (r: EventRow) =>
  day(r) +
  " · " +
  String(r.item.measure_time ?? r.item.addition_time ?? "—").slice(0, 5);
function stats(list: EventRow[], key: string) {
  let min = Infinity,
    max = -Infinity,
    total = 0,
    n = 0;
  for (const { item } of list) {
    const v = item[key];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    total += v;
    n++;
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  return n ? { mean: total / n, min, max, total, n } : null;
}
function groups(
  list: EventRow[],
  keys: (r: EventRow) => Cell[],
  metric: string,
) {
  const grouped = new Map<string, EventRow[]>();
  for (const r of list) {
    const k = JSON.stringify(keys(r));
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k)!.push(r);
  }
  return Array.from(grouped.values(), (g) => [
    ...keys(g[0]),
    g.length,
    stats(g, metric)?.total ?? null,
  ]);
}
export function annual(
  year: number,
  events: EventRow[],
  sources: BassinAnalyseEau[],
) {
  const rows = events.filter(
    (r) => r.day >= year + "-01-01" && r.day < year + 1 + "-01-01",
  );
  const of = (...k: EventRow["kind"][]) =>
    rows.filter((r) => k.includes(r.kind));
  const water = of("water"),
    products = of("product"),
    volumes = of("volume"),
    fish = of("fish"),
    harvest = of("harvest");
  const target = (r: EventRow) =>
    r.item.target_type === "cuve" ? "cuve:" + r.item.tank_id : r.item.basin_id;
  const points = sources.map((s, i) => ({
    ...s,
    color: couleursEau[i % couleursEau.length],
    list: water.filter((r) => target(r) === s.id),
  }));
  const keys = Object.keys(metrics) as Metric[];
  const monthly = months.map((month, i) => {
    const inMonth = (r: EventRow) => Number(r.day.slice(5, 7)) === i + 1;
    const volume = stats(volumes.filter(inMonth), "quantity")?.total;
    const readings = points.map((p) => {
      const list = p.list.filter(inMonth);
      return Object.fromEntries(keys.map((k) => [k, stats(list, k)]));
    });
    return { month, volume, readings };
  });
  const total = stats(volumes, "quantity")?.total ?? null;
  const cards: [string, Cell][] = [
    ["Relevés d’eau", water.length],
    ["Ajouts de produits", products.length],
    ["Volume ajouté (L)", total],
    ["Récoltes réalisées", harvest.length],
  ];
  const summary: Table[] = [
    {
      title: "Exercice " + year,
      head: ["Indicateur", "Valeur"],
      rows: [
        ...cards,
        ["Ajouts d’eau", volumes.length],
        [
          "Moyenne mensuelle (L sur 12 mois)",
          total === null ? null : total / 12,
        ],
        ["Pesées", fish.length],
        ["Cultures démarrées", of("start").length],
        ["Fins de culture datées", of("end").length || null],
      ],
    },
    {
      title: "Paramètres par point",
      head: [
        "Point",
        "Relevés",
        ...keys.flatMap((k) =>
          ["Moy.", "Min", "Max"].map((v) => v + " " + metrics[k]),
        ),
      ],
      rows: points
        .filter((p) => p.list.length)
        .map((p) => [
          p.name,
          p.list.length,
          ...keys.flatMap((k) => {
            const v = stats(p.list, k);
            return [v?.mean ?? null, v?.min ?? null, v?.max ?? null];
          }),
        ]),
    },
    {
      title: "Produits",
      head: ["Produit", "Unité", "Apports", "Quantité"],
      rows: groups(
        products,
        (r) => [r.item.product_name, r.item.unit],
        "quantity",
      ),
    },
    {
      title: "Apports par destination",
      head: ["Destination", "Produit", "Unité", "Apports", "Quantité"],
      rows: groups(
        products,
        (r) => [r.item.target_label, r.item.product_name, r.item.unit],
        "quantity",
      ),
    },
    {
      title: "Production végétale",
      head: ["Culture", "Identifiant", "Récoltes", "Poids (kg)"],
      rows: groups(
        harvest,
        (r) => [r.item.name ?? "Non liée", r.item.culture_id],
        "weight_kg",
      ),
    },
    {
      title: "Eau ajoutée par mois (L)",
      head: months,
      rows: [monthly.map((m) => m.volume ?? null)],
    },
  ];
  const history: Table[] = [];
  function section(
    title: string,
    head: string[],
    events: EventRow[],
    cells: (r: EventRow, a: EventRow["item"]) => Cell[],
  ) {
    history.push({
      title,
      head,
      events,
      rows: events.map((r) => cells(r, r.item)),
    });
  }
  section(
    "Paramètres eau",
    ["Date / Heure", "Point", ...Object.values(metrics)],
    water,
    (r, a) => [
      when(r),
      points.find((p) => p.id === target(r))?.name ?? "Non attribué",
      ...keys.map((k) => a[k]),
    ],
  );
  section(
    "Ajouts de produits",
    ["Date / Heure", "Produit", "Quantité", "Unité", "Destination", "Notes"],
    products,
    (r, a) => [
      when(r),
      a.product_name,
      a.quantity,
      a.unit,
      a.target_label,
      a.notes,
    ],
  );
  section(
    "Ajouts d’eau",
    ["Date / Heure", "Volume (L)", "Destination", "Notes"],
    volumes,
    (r, a) => [when(r), a.quantity, a.target_label, a.notes],
  );
  section(
    "Suivi des poissons",
    ["Pesée", "Lot", "Bassin", "Effectif observé", "Poids unitaire (g)"],
    fish,
    (r, a) => [day(r), a.name, a.basin_label, a.quantity, a.unit_weight_g],
  );
  section("Alimentation", [], [], () => []);
  section(
    "Cultures et récoltes",
    [
      "Date",
      "Opération",
      "Culture",
      "Quantité plantée",
      "Poids (kg)",
      "Destination",
      "Valeur (€)",
    ],
    of("start", "end", "harvest"),
    (r, a) => [
      day(r),
      r.kind === "start" ? "Plantation" : r.kind === "end" ? "Fin" : "Récolte",
      a.name,
      a.quantity,
      a.weight_kg,
      a.destination,
      a.value_eur,
    ],
  );
  section(
    "Bassins et cuves",
    ["Date / Heure", "Type", "Nom", "Opération", "Champs concernés"],
    of("equipment"),
    (_, a) => [
      local(String(a.at)),
      a.source === "aquaponie_basins" ? "Bassin" : "Cuve",
      a.name,
      (
        {
          INSERT: "Création",
          DELETE: "Suppression",
          UPDATE: "Modification",
        } as Record<string, string>
      )[String(a.operation)],
      a.fields,
    ],
  );
  return { year, summary, history, cards, monthly, points, keys };
}
export type Annual = ReturnType<typeof annual>;
