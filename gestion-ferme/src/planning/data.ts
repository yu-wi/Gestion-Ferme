import { supabase } from '../supabaseClient';
import { chargerPages } from '../volailles/chargerPages';
import {
  inventories,
  blank,
  compare,
  construirePlanning,
  dates,
  DEFAULT_POULTRY_SETTINGS,
  diff,
  lotsFor,
  shift,
  today,
  type EventItem,
  type Manual,
  type Meta,
  type Rule,
  type Lot,
} from './model';
export async function read(table: string, fields = '*') {
  return chargerPages((a, b) =>
    supabase
      .from(table)
      .select(fields as '*')
      .order(table === 'app_settings' ? 'key' : 'id')
      .range(a, b),
  );
}
type Crop = {
  id: string;
  name: string;
  location: string;
  status: string;
  expected_harvest_at: string;
  planted_at: string;
};
type Order = { id: string; lot_id: string; delivery_date: string; status: string };
export function forecasts(crops: Crop[], orders: Order[], lots: Lot[]) {
  const events: EventItem[] = [];
  for (const c of crops)
    if (c.expected_harvest_at && c.status !== 'recolte')
      events.push({
        ...blank(c.expected_harvest_at),
        id: 'crop-' + c.id,
        source: 'automatique',
        locked: true,
        title: 'Récolte · ' + c.name,
        kind: 'Récolte',
        workshop: 'Aquaponie',
        building: c.location || '',
        to: '/aquaponie?onglet=cultures',
      });
  for (const o of orders)
    if (['a_preparer', 'prete'].includes(o.status)) {
      const lot = lots.find((l) => l.id === 'direct-' + o.lot_id);
      events.push({
        ...blank(o.delivery_date),
        id: 'order-' + o.id,
        source: 'automatique',
        locked: true,
        title: 'Commande vente directe',
        kind: 'Livraison',
        lot: lot?.id || '',
        lotLabel: lot?.name,
        building: lot?.building || '',
        to: lot?.to || '/volailles/vente-directe',
      });
    }
  return events;
}
export async function load(year: number) {
  const errors: string[] = [];
  const get = async (table: string, fields = '*') =>
    await read(table, fields).catch(() => {
      errors.push(table);
      return [];
    });
  const [
    rows,
    s,
    d,
    schedules,
    settings,
    tasks,
    sicaSales,
    directSales,
    orders,
    crops,
    harvests,
    fish,
    weights,
    water,
    inventory,
    products,
  ] = await Promise.all([
    get('evenements'),
    get('lots_volailles'),
    get('direct_sale_lots'),
    get('sica_delivery_schedule'),
    supabase
      .from('app_settings')
      .select('key,value')
      .in('category', ['volailles', 'planning'])
      .then(({ data, error }) => {
        if (error) errors.push('app_settings');
        return data || [];
      }),
    get('dashboard_tasks'),
    get('livraisons_volailles', 'id,lot_id,date'),
    get('direct_sale_deliveries', 'id,lot_id,delivery_date,order_id'),
    get('direct_sale_orders', 'id,lot_id,delivery_date,status'),
    get('aquaponie_cultures'),
    get('aquaponie_harvests'),
    get('aquaponie_fish_lots'),
    get('aquaponie_fish_observations'),
    get('aquaponie_water_measures', 'id,measure_date'),
    get('monthly_inventory_snapshots', 'id,snapshot_date'),
    get('aquaponie_product_additions'),
  ]);
  const config = { ...DEFAULT_POULTRY_SETTINGS };
  let rules: Record<string, Rule> = {};
  for (const { key, value } of settings) {
    if (Object.hasOwn(config, key) && Number.isFinite(Number(value)))
      config[key as keyof typeof config] = Number(value);
    if (key === 'planning_buildings') rules = JSON.parse(value);
  }
  const lots = lotsFor(s, d, schedules, config);
  const events = construirePlanning(rows, s, d, schedules, config);
  for (const task of tasks)
    if (task.due_date)
      events.push({
        ...blank(task.due_date),
        workshop: '',
        ...task.planning,
        title: task.title,
        id: 'task-' + task.id,
        taskId: task.id,
        note: task.description || '',
        source: 'tâche',
        status: task.status === 'done' ? 'Réalisé' : task.planning?.status || 'Prévu',
      });
  events.push(...forecasts(crops, orders, lots));
  if (!errors.includes('monthly_inventory_snapshots'))
    events.push(
      ...inventories(
        inventory.map((x) => x.snapshot_date),
        year,
        today(),
      ),
    );
  function record(
    id: string,
    date: string,
    title: string,
    kind: string,
    lotId = '',
    building = '',
    note = '',
  ) {
    if (!date) return;
    const l = lots.find((l) => l.id === lotId);
    events.push({
      ...blank(date),
      id,
      title,
      source: 'automatique',
      kind,
      locked: true,
      status: 'Réalisé',
      done: date,
      lot: lotId,
      lotLabel: l?.name,
      building: l?.building || building,
      to: l?.to || (lotId ? '/volailles/vente-directe' : '/aquaponie'),
      workshop: lotId ? 'Volailles' : 'Aquaponie',
      note,
    });
  }
  for (const x of sicaSales)
    record('sale-' + x.id, x.date, 'Livraison SICA', 'Livraison', 'sica-' + x.lot_id);
  for (const x of directSales)
    record('direct-sale-' + x.id, x.delivery_date, 'Vente directe', 'Vente', 'direct-' + x.lot_id);
  for (const x of crops)
    record('plant-' + x.id, x.planted_at, 'Plantation · ' + x.name, 'Plantation', '', x.location || '');
  for (const x of harvests)
    record(
      'harvest-' + x.id,
      x.harvest_date,
      'Récolte · ' + (crops.find((c) => c.id === x.culture_id)?.name || 'Aquaponie'),
      'Récolte',
      '',
      '',
      x.notes || '',
    );
  const previousBasin = new Map<string, string>();
  for (const x of weights.sort((a, b) =>
    (a.observed_on + a.created_at).localeCompare(b.observed_on + b.created_at),
  )) {
    const moved = previousBasin.has(x.lot_id) && previousBasin.get(x.lot_id) !== x.basin_id && x.basin_id;
    record(
      'fish-' + x.id,
      x.observed_on,
      (moved ? 'Pesée et changement de bassin · ' : 'Pesée · ') +
        (fish.find((l) => l.id === x.lot_id)?.name || 'Poissons'),
      'Pesée',
      '',
      x.basin_label,
      x.unit_weight_g + ' g',
    );
    if (x.basin_id) previousBasin.set(x.lot_id, x.basin_id);
  }
  for (const x of products)
    events.push({
      ...blank(x.addition_date),
      id: 'product-' + x.id,
      source: 'automatique',
      title: 'Ajout de produit · ' + x.product_name,
      workshop: 'Aquaponie',
      kind: 'Traitement',
      time: x.addition_time.slice(0, 5),
      note: [x.quantity + ' ' + x.unit, x.notes].filter(Boolean).join(' · '),
      equipment: x.target_label,
      to: '/aquaponie?onglet=parametres',
      locked: true,
      status: 'Réalisé',
      done: x.addition_date,
    });
  for (const x of water) record('water-' + x.id, x.measure_date, 'Paramètres de l’eau', 'Contrôle sanitaire');
  const trackingByKey = new Map(rows.map((r) => [r.planning_key, r]));
  for (const e of events)
    if (e.locked) {
      const tracking = trackingByKey.get(e.id);
      if (tracking) e.note = tracking.planning?.note ?? e.note;
    }
  return { events: events.sort(compare), lots, rules, errors, rows: rows as Manual[] };
}
export type Data = Awaited<ReturnType<typeof load>>;
export async function save(
  e: EventItem,
  old: EventItem | undefined,
  data: Data,
  frequency: string,
  step: number,
  count: number,
) {
  const { kind, workshop, building, lot, status, done, note, time, until, equipment, match } = e;
  if (
    !e.title.trim() ||
    !e.iso ||
    (until && until < e.iso) ||
    (status === 'Réalisé' && (!done || done > today()) && old?.status !== 'Réalisé')
  )
    throw Error('Vérifiez le titre et les dates de l’intervention.');
  const meta: Meta = {
    kind,
    workshop,
    building,
    lot,
    status,
    done: status === 'Réalisé' ? done : '',
    note,
    time,
    until,
    equipment,
    match,
  };
  if (e.taskId) {
    const { error } = await supabase
      .from('dashboard_tasks')
      .update({
        planning: meta,
        due_date: e.iso,
        title: e.title,
        description: note,
        status: status === 'Réalisé' ? 'done' : 'todo',
      })
      .eq('id', e.taskId)
      .select('id')
      .single();
    if (error) throw error;
    return;
  }
  const automatic = e.source === 'automatique';
  const existing = data.rows.find((r) => (automatic ? r.planning_key === e.id : 'manual-' + r.id === e.id));
  const series = frequency ? crypto.randomUUID() : existing?.planning?.series;
  const list = dates(e.iso, frequency, step, count).map((date) => {
    const end = until ? shift(date, diff(until, e.iso)) : date;
    const keepTime =
      existing && old && old.iso === date && old.time === time && old.until === until && !automatic;
    const moved = automatic && date !== e.original && !e.locked;
    const schedule = e.delivery && moved ? date : undefined;
    const planning = {
      ...meta,
      series,
      until: until ? end : '',
      base: schedule || e.original,
      move: moved && !schedule ? date : undefined,
      schedule,
    };
    return {
      id: existing?.id || crypto.randomUUID(),
      title: e.title.trim(),
      start: keepTime ? existing.start : date + 'T' + (time || '00:00') + ':00',
      end: keepTime ? existing.end : end + 'T' + (time || '00:00') + ':00',
      category:
        existing?.category || (workshop === 'Administration' ? 'administratif' : workshop.toLowerCase()),
      planning_key: automatic ? e.id : null,
      planning,
    };
  });
  if (
    !old &&
    list.some((row) =>
      data.events.some(
        (event) =>
          event.status !== 'Annulé' &&
          event.iso === row.start.slice(0, 10) &&
          event.time === time &&
          event.workshop === workshop &&
          event.kind === kind &&
          event.lot === lot &&
          event.building === building &&
          event.equipment === equipment &&
          event.title.trim().toLowerCase() === row.title.toLowerCase(),
      ),
    )
  )
    throw Error('Une occurrence identique existe déjà. Vérifiez la date, le lot ou l’heure.');
  if (old && !existing && !automatic) throw Error('Événement introuvable.');
  const { error } = existing
    ? await supabase.from('evenements').update(list[0]).eq('id', existing.id).select('id').single()
    : await supabase.from('evenements').insert(list);
  if (error) throw error;
}
