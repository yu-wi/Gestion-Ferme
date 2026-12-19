import { sansRappelsSanitaires } from '../outils/evenementsVolailles.ts';
import { especeSica, type LotAvecEspece } from '../volailles/especeSica.ts';
import {
  addDays,
  addMonths,
  format,
  parseISO,
  differenceInCalendarDays,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
} from 'date-fns';
export const workshops = ['Volailles', 'Aquaponie', 'Ovins', 'Cultures', 'Administration', 'Maintenance'];
export const kinds = [
  'Réception',
  'Vaccination',
  'Traitement',
  'Analyse sanitaire',
  'Livraison',
  'Vente',
  'Entretien et maintenance',
  'Inventaire',
  'Autre',
  'Alerte',
  'Nettoyage et désinfection',
  'Vide sanitaire',
  'Administratif',
  'Pesée',
  'Reproduction',
  'Transfert',
  'Plantation',
  'Récolte',
  'Semis',
  'Fertilisation',
  'Mise bas',
  'Rotation des parcelles',
  'Contrôle sanitaire',
  'Rendez-vous',
  'Intervention phytosanitaire',
];
export const statuses = ['Prévu', 'En cours', 'Réalisé', 'En retard', 'Reporté', 'Annulé'];
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Martinique' }).format(new Date());
export const iso = (d: Date) => format(d, 'yyyy-MM-dd');
export const shift = (d: string, n: number) => iso(addDays(parseISO(d), n));
export const diff = (a: string, b: string) => differenceInCalendarDays(parseISO(a), parseISO(b));
export const fr = (d: string) => (d ? d.split('-').reverse().join('/') : '—');
export const week = { weekStartsOn: 1 as const };
export function days(d: Date, mode: string) {
  const first = mode === 'Semaine' ? d : startOfMonth(d),
    last = mode === 'Semaine' ? d : endOfMonth(d);
  return eachDayOfInterval({
    start: mode === 'Agenda' ? first : startOfWeek(first, week),
    end: mode === 'Agenda' ? last : endOfWeek(last, week),
  });
}
export function dates(start: string, frequency: string, step: number, count: number) {
  if (!frequency) return [start];
  if (!Number.isInteger(step) || step < 1 || !Number.isInteger(count) || count < 2 || count > 365)
    throw Error('Vérifiez la fréquence et le nombre d’occurrences (2 à 365).');
  return Array.from({ length: count }, (_, i) => {
    const n = step * i;
    const d = ['jour', 'semaine'].includes(frequency)
      ? shift(start, n * (frequency === 'jour' ? 1 : 7))
      : iso(addMonths(parseISO(start), n * (frequency === 'mois' ? 1 : 12)));
    if (d.length !== 10) throw Error('Date hors limites');
    return d;
  });
}
export type Meta = {
  kind: string;
  workshop: string;
  building: string;
  lot: string;
  status: string;
  done: string;
  note: string;
  time: string;
  until: string;
  move?: string;
  base?: string;
  equipment?: string;
  match?: string;
  series?: string;
};
export type EventItem = Meta & {
  id: string;
  title: string;
  iso: string;
  to?: string;
  source: 'manuel' | 'automatique' | 'tâche';
  locked?: boolean;
  archived?: boolean;
  delivery?: string;
  original?: string;
  lotLabel?: string;
  taskId?: string;
};
export const blank = (date: string): EventItem => ({
  id: '',
  title: '',
  iso: date,
  kind: 'Autre',
  workshop: 'Volailles',
  building: '',
  lot: '',
  status: 'Prévu',
  done: '',
  note: '',
  time: '',
  until: '',
  source: 'manuel',
});
export type Manual = {
  id: string;
  title: string;
  start: string;
  end: string;
  category: string;
  planning?: Meta;
  planning_key?: string;
};
export type Lot = {
  id: string;
  name: string;
  building: string;
  start: string;
  end: string;
  active: boolean;
  direct: boolean;
  sansRappels: boolean;
  to: string;
  forecast: string;
};
export type Sica = LotAvecEspece & {
  id: string;
  nom: string;
  batiment: string | null;
  date_arrivee: string;
  is_active: boolean;
  poultry_closed_on?: string;
};
export type Direct = {
  id: string;
  name: string;
  location: string | null;
  arrival_date: string;
  status: string;
  species: string;
  poultry_closed_on?: string;
};
export const DEFAULT_POULTRY_SETTINGS = {
  sica_analysis_day: 46,
  sica_delivery_day: 70,
  direct_poulet_ready_day: 70,
  direct_pintade_ready_day: 90,
};
export function lotsFor(
  s: Sica[],
  d: Direct[],
  schedules: { lot_id: string; delivery_date: string }[],
  config: typeof DEFAULT_POULTRY_SETTINGS,
  directSales: { lot_id: string; delivery_date: string }[] = [],
) {
  const lastDelivery = new Map<string, string>();
  for (const { lot_id, delivery_date } of directSales) {
    if (delivery_date > (lastDelivery.get(lot_id) ?? '')) lastDelivery.set(lot_id, delivery_date);
  }
  const overrides = new Map(schedules.map((x) => [x.lot_id, x.delivery_date]));
  return [
    ...s.map((l) => ({
      id: 'sica-' + l.id,
      name: l.nom,
      building: l.batiment?.trim() || '',
      start: l.date_arrivee,
      end: l.poultry_closed_on || '',
      active: l.is_active,
      direct: false,
      sansRappels: sansRappelsSanitaires(especeSica(l), l.batiment),
      to: l.is_active ? '/volailles/sica?fiche=' + l.id : '/volailles/sica/historique/' + l.id + '/analyse',
      forecast:
        overrides.get(l.id) || (l.date_arrivee ? shift(l.date_arrivee, config.sica_delivery_day) : ''),
    })),
    ...d.map((l) => ({
      id: 'direct-' + l.id,
      name: l.name,
      building: l.location?.trim() || '',
      start: l.arrival_date,
      end: l.status === 'termine' ? lastDelivery.get(l.id) ?? '' : '',
      active: l.status !== 'termine',
      direct: true,
      sansRappels: sansRappelsSanitaires(l.species, l.location),
      to: '/volailles/vente-directe' + (l.status === 'termine' ? '/historique' : '') + '?fiche=' + l.id,
      forecast: l.arrival_date
        ? shift(
            l.arrival_date,
            l.species === 'pintade' ? config.direct_pintade_ready_day : config.direct_poulet_ready_day,
          )
        : '',
    })),
  ];
}
const formatter = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/Martinique',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const localTime = () => formatter.format(new Date());
export function state(e: EventItem, now: string, time = '') {
  if (['Annulé', 'Réalisé'].includes(e.status)) return e.status;
  const expired = e.iso < now || (e.iso === now && e.time && e.time < time);
  return !e.archived && expired ? 'En retard' : e.status;
}
export function construirePlanning(
  rows: Manual[],
  s: Sica[],
  d: Direct[],
  schedules: { lot_id: string; delivery_date: string }[],
  config: typeof DEFAULT_POULTRY_SETTINGS,
  now = today(),
) {
  const lots = lotsFor(s, d, schedules, config);
  const byId = new Map(lots.map((l) => [l.id, l]));
  const tracking = new Map(rows.filter((r) => r.planning_key).map((r) => [r.planning_key, r.planning]));
  const events: EventItem[] = [];
  for (const row of rows) {
    if (row.planning_key || !row.start) continue;
    const date = row.start.slice(0, 10),
      lot = byId.get(row.planning?.lot || '');
    events.push({
      ...blank(date),
      id: 'manual-' + row.id,
      title: row.title || 'Événement',
      workshop: row.category === 'administratif' ? 'Administration' : 'Volailles',
      kind:
        (
          { alimentation: 'Livraison', sanitaire: 'Alerte', administratif: 'Administratif' } as Record<
            string,
            string
          >
        )[row.category] || 'Autre',
      time: row.start.slice(11, 16),
      until: row.end?.slice(0, 10) > date ? row.end.slice(0, 10) : '',
      ...row.planning,
      ...(lot ? { to: lot.to, lotLabel: lot.name, building: lot.building } : {}),
    });
  }
  for (const l of lots) {
    if (!l.start) continue;
    const rules: [string, string, string, number][] = [
      ['reception', 'Réception', 'Réception', 0],
      ['hydrostart-1', 'Hydrostart', 'Traitement', 0],
      ['hydrostart-2', 'Hydrostart', 'Traitement', 1],
      ['hydrostart-3', 'Hydrostart', 'Traitement', 2],
      ['ronaxan', 'Ronaxan', 'Traitement', 5],
    ];
    if (l.direct) rules.push(['pret-vente', 'Lot prêt à vendre', 'Vente', 0]);
    else
      rules.push(
        ['vaccins-gumboro', 'Vaccins Gumboro - AVINEW - Nobilis', 'Vaccination', 14],
        ['rappel-vaccins', 'Rappel vaccins', 'Vaccination', 21],
        ['analyse', 'Analyse sanitaire', 'Analyse sanitaire', config.sica_analysis_day],
        ['livraison', 'Livraison prévue', 'Livraison', 0],
      );
    for (const [key, title, kind, n] of rules) {
      const id = l.id + '-' + key;
      const m = tracking.get(id);
      // Une réalisation confirmée reste consultable après une correction d’espèce ou de bâtiment.
      if (l.sansRappels && (key.startsWith('hydrostart-') || kind === 'Vaccination' || key === 'analyse')
          && m?.status !== 'Réalisé') continue;
      const base = ['livraison', 'pret-vente'].includes(key) ? l.forecast : shift(l.start, n);
      const reception = key === 'reception',
        received = reception && base <= now;
      if (!l.active && !m && !reception) continue;
      const moved = m?.base === base && m.move && !reception && key !== 'livraison';
      const date = moved ? m.move! : base;
      events.push({
        ...blank(date),
        id,
        title,
        kind,
        lot: l.id,
        lotLabel: l.name,
        building: l.building,
        to: l.to,
        source: 'automatique',
        original: base,
        archived: !l.active,
        locked: reception || !l.active,
        delivery: key === 'livraison' && l.active ? l.id.slice(5) : undefined,
        status: received
          ? 'Réalisé'
          : m?.status === 'Reporté' && m.base !== base
            ? 'Prévu'
            : m?.status || 'Prévu',
        done: received ? base : m?.done || '',
        note: m?.note || '',
        time: m?.time || '',
        match: m?.match,
      });
    }
  }
  return events.sort(compare);
}
export function inventories(snapshots: string[], year: number, now: string) {
  const past = new Set(snapshots);
  const dates = new Set(snapshots);
  // Les rappels ne prouvent pas que pg_cron est installé, seule une capture fait foi.
  for (const y of new Set([year, Number(now.slice(0, 4)), Number(now.slice(0, 4)) + 1])) {
    for (let i = 0; i < 12; i++) {
      const day = iso(new Date(y, i + 1, 0));
      if (day >= now) dates.add(day);
    }
  }
  return [...dates].map((day) => ({
    ...blank(day),
    id: 'inventory-' + day,
    iso: day,
    title: past.has(day) ? 'Inventaire enregistré' : 'Inventaire de fin de mois',
    kind: 'Inventaire',
    source: 'automatique' as const,
    locked: true,
    to: '/volailles/inventaire',
    done: past.has(day) ? day : '',
    status: past.has(day) ? 'Réalisé' : 'Prévu',
  }));
}
export const compare = (a: EventItem, b: EventItem) =>
  (a.iso + a.time).localeCompare(b.iso + b.time) || a.title.localeCompare(b.title);
export type Filters = { workshop: string; kind: string; building: string; status: string };
export const clear: Filters = { workshop: '', kind: '', building: '', status: '' };
export function matches(e: EventItem, f: Filters, now: string, time = '') {
  return (
    (!f.workshop || e.workshop === f.workshop) &&
    (!f.kind || e.kind === f.kind) &&
    (!f.building || e.building === f.building) &&
    (!f.status || state(e, now, time) === f.status)
  );
}
export type Rule = { days?: number; exclusive?: boolean };
export type Bar = {
  id: string;
  name: string;
  building: string;
  start: string;
  end: string;
  forecast: boolean;
  color: string;
  issue?: string;
  event?: EventItem;
  lot?: Lot;
  block?: boolean;
  clean?: boolean;
};
export function occupation(lots: Lot[], events: EventItem[], rules: Record<string, Rule>, now: string) {
  const bars: Bar[] = [];
  const cancelled = new Set(events.filter((e) => e.delivery && e.status === 'Annulé').map((e) => e.lot));
  for (const lot of lots) {
    const { id, building, start, name } = lot;
    const end =
      lot.active && !lot.direct && !cancelled.has(id) && lot.forecast >= now
        ? lot.forecast
        : lot.active
          ? ''
          : lot.end;
    const forecast = start > now;
    const b: Bar = {
      id,
      building,
      start,
      name,
      lot,
      forecast,
      color: forecast ? '#7c3aed' : lot.direct ? '#15803d' : '#2563eb',
      end,
    };
    if (!start || (!end && !(lot.direct && lot.active)) || !building) b.issue = 'À renseigner';
    if (start && ((end && end < start) || (lot.active && !lot.direct && lot.forecast < start)))
      b.issue = 'Dates incohérentes';
    bars.push(b);
    const duration = rules[building]?.days;
    if (duration && end && end >= start && building)
      bars.push({
        id: id + '-vide',
        name: 'Vide sanitaire · ' + name,
        building,
        start: shift(end, 1),
        end: shift(end, duration),
        color: '#d97706',
        forecast: true,
        lot,
        clean: true,
        block: true,
      });
  }
  for (const e of events) {
    if (e.source !== 'manuel' || e.status === 'Annulé' || !e.building) continue;
    const reception = e.kind === 'Réception';
    if (reception && e.lot && lots.some((l) => l.id === e.lot && l.start === e.iso)) continue;
    if (
      !reception &&
      !['Nettoyage et désinfection', 'Vide sanitaire', 'Entretien et maintenance'].includes(e.kind)
    )
      continue;
    const start = e.done || e.iso;
    if (
      e.kind === 'Vide sanitaire' &&
      bars.some(
        (b) => b.clean && b.building === e.building && b.start === start && b.end === (e.until || start),
      )
    )
      continue;
    bars.push({
      id: e.id,
      name: e.lotLabel || e.title,
      building: e.building,
      start,
      end: e.until || start,
      event: e,
      color: reception ? '#7c3aed' : '#d97706',
      forecast: e.status !== 'Réalisé',
      block: !reception,
      clean: e.kind !== 'Entretien et maintenance' && !reception,
      issue: e.until && e.until < start ? 'Dates incohérentes' : undefined,
    });
  }
  for (const [i, a] of bars.entries())
    for (const b of bars.slice(i + 1)) {
      if (
        !a.building ||
        a.building !== b.building ||
        !a.start ||
        !b.start ||
        (a.block && b.block) ||
        (a.lot && a.lot === b.lot)
      )
        continue;
      const last = (x: Bar) => x.end || (x.lot?.active && x.start <= now ? now : x.start);
      if (last(a) < b.start || last(b) < a.start) continue;
      if (a.block || b.block || rules[a.building]?.exclusive) {
        const issue =
          a.clean || b.clean
            ? 'Conflit sanitaire'
            : a.block || b.block
              ? 'Conflit de maintenance'
              : 'Lots incompatibles';
        a.issue = b.issue = issue;
      }
    }
  return bars;
}
