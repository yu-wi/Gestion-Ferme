import { Fragment, useState, useEffect, useMemo, useCallback } from 'react';
import { addMonths, addWeeks, format, getISOWeek, startOfYear, parseISO } from 'date-fns';
import { fr as locale } from 'date-fns/locale';
import PageHeader, { PageIcon, type PageIconName } from '../components/PageHeader';
import { ActionButton } from '../components/ActionButton';
import { load, type Data } from '../planning/data';
import {
  today,
  iso,
  blank,
  fr,
  days,
  diff,
  state,
  localTime,
  clear,
  matches,
  workshops,
  kinds,
  statuses,
  type EventItem,
  type Filters,
} from '../planning/model';
import Editor from '../planning/Editor';
import Occupation from '../planning/Occupation';
import '../planning/style.css';
const themes: Record<string, [PageIconName, string]> = {
  Réception: ['lots', '#15803d'],
  Vaccination: ['vaccin', '#7c3aed'],
  Livraison: ['livraison', '#2563eb'],
  Vente: ['vente', '#2563eb'],
  'Analyse sanitaire': ['produit', '#c65d06'],
  Traitement: ['goutte', '#087f99'],
  Inventaire: ['stock', '#a16207'],
  Administratif: ['releve', '#a16207'],
  Alerte: ['alerte', '#dc2626'],
  'Entretien et maintenance': ['reglages', '#475569'],
  Récolte: ['recolte', '#15803d'],
  Plantation: ['plante', '#15803d'],
  'Vide sanitaire': ['historique', '#b45309'],
  'Nettoyage et désinfection': ['goutte', '#b45309'],
};
const label = (d: Date, pattern = 'MMMM yyyy') => format(d, pattern, { locale });
const title = (e: EventItem) => e.title + (e.lotLabel ? ' · Lot ' + e.lotLabel : '');
const describe = (e: EventItem) => [e.workshop, e.building, e.equipment].filter(Boolean).join(' · ');
const modes = ['Mois', 'Semaine', 'Agenda', 'Année'];
const empty: Data = { events: [], lots: [], errors: [], rules: {}, rows: [] };
export default function Planning() {
  const [time, clock] = useState(localTime);
  const [now, tick] = useState(today),
    [date, setDate] = useState(() => parseISO(now)),
    [mode, view] = useState(() => (window.matchMedia('(max-width:680px)').matches ? 'Agenda' : 'Mois'));
  const [data, set] = useState(empty),
    [loading, wait] = useState(true),
    [version, refresh] = useState(0),
    [filter, change] = useState(clear),
    [selected, open] = useState<EventItem>(),
    [panel, toggle] = useState(true),
    [range, limit] = useState(30);
  const [query, search] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState('');
  const reload = useCallback(() => refresh((x) => x + 1), []);
  useEffect(() => {
    const timer = setInterval(() => {
      tick(today());
      clock(localTime());
    }, 30000);
    window.addEventListener('focus', reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);
  const year = date.getFullYear();
  useEffect(() => {
    let stale = false;
    load(year)
      .then((result) => {
        if (!stale) {
          set(result);
          if (!version && location.search) {
            const target = result.events.find(
              (e) => e.id === new URLSearchParams(location.search).get('event'),
            );
            if (target) {
              open(target);
              setDate(parseISO(target.iso));
              history.replaceState(history.state, '', location.pathname);
            }
          }
        }
      })
      .catch(() => {
        if (!stale) set((old) => ({ ...old, errors: ['chargement du planning'] }));
      })
      .finally(() => {
        if (!stale) wait(false);
      });
    return () => {
      stale = true;
    };
  }, [version, now, year]);
  const buildings = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...Object.keys(data.rules),
            ...data.events.map((x) => x.building),
            ...data.lots.map((l) => l.building),
          ].filter(Boolean),
        ),
      ).sort(),
    [data],
  );
  const events = useMemo(
    () => data.events.filter((e) => matches(e, filter, now, time)),
    [data, filter, now, time],
  );
  const grouped = useMemo(() => {
    const map = new Map<string, EventItem[]>();
    for (const e of events) {
      if (!map.has(e.iso)) map.set(e.iso, []);
      map.get(e.iso)!.push(e);
    }
    return map;
  }, [events]);
  const pending = events.filter((e) => !e.archived && !['Réalisé', 'Annulé'].includes(e.status));
  const overdue = pending.filter((e) => state(e, now, time) === 'En retard');
  const upcoming = pending.filter(
    (e) => state(e, now, time) !== 'En retard' && (!range || diff(e.iso, now) <= range),
  );
  const linked = new Set(data.events.filter((e) => e.status === 'Réalisé' && e.match).map((e) => e.match));
  const past = data.events
    .filter(
      (e) =>
        !linked.has(e.id) &&
        matches(e, { ...filter, status: '' }, now) &&
        e.status === 'Réalisé' &&
        (!from || e.done >= from) &&
        (!to || (e.done && e.done <= to)) &&
        [title(e), describe(e), e.note, e.kind].join(' ').toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => b.done.localeCompare(a.done));
  const dates = days(date, mode);
  function move(n: number) {
    setDate(mode === 'Semaine' ? addWeeks(date, n) : addMonths(date, n * (mode === 'Année' ? 12 : 1)));
  }
  function add(d: string) {
    open({
      ...blank(d),
      workshop: filter.workshop || 'Volailles',
      building: filter.building,
      kind: filter.kind || 'Autre',
    });
  }
  function select(key: keyof Filters, all: string, list: string[]) {
    return (
      <select
        aria-label={all}
        value={filter[key]}
        onChange={(v) => change({ ...filter, [key]: v.target.value })}
      >
        <option value="">{all}</option>
        {list.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    );
  }
  function chip(e: EventItem, full = false) {
    const status = state(e, now, time),
      [icon, color] = themes[e.kind] || ['calendrier', '#475569'],
      n = diff(e.iso, now);
    return (
      <button
        key={e.id}
        aria-label={[title(e), status, fr(e.iso), e.time].filter(Boolean).join(' · ')}
        className={'pl-chip ' + (full ? 'full' : '')}
        data-state={status}
        style={{ '--tone': color } as React.CSSProperties}
        title={[title(e), e.kind, fr(e.iso), e.time, describe(e), status, e.note].filter(Boolean).join(' · ')}
        onClick={() => open(e)}
      >
        <PageIcon name={icon} />
        <span>
          <b>
            {e.time} {title(e)}
          </b>
          {full && (
            <small>
              {[fr(e.iso), describe(e)].filter(Boolean).join(' · ')}{' '}
              {e.archived
                ? '· Lot clôturé'
                : e.status === 'Réalisé' || e.status === 'Annulé'
                  ? ''
                  : n === 0
                    ? '· Aujourd’hui'
                    : n < 0
                      ? '· Retard de ' + -n + ' j'
                      : '· Dans ' + n + ' j'}
            </small>
          )}
          {(full || status !== 'Prévu') && (
            <em>
              {status === 'Réalisé' && <PageIcon name="valide" />}
              {status}
            </em>
          )}
        </span>
      </button>
    );
  }
  const list = (items: EventItem[]) => items.map((e) => chip(e, true));
  return (
    <div className="pl">
      <PageHeader
        icon="calendrier"
        title="Planning de l'exploitation"
        subtitle="Organisation et suivi des échéances de l'exploitation"
      >
        <ActionButton icon="add" label="Ajouter un événement" className="primary" onClick={() => add(now)} />
      </PageHeader>
      {data.errors.length > 0 && (
        <p role="alert">
          Données partielles · {data.errors.join(', ')} <button onClick={reload}>Réessayer</button>
        </p>
      )}
      <section className="pl-card">
        <div className="pl-row">
          <div className="pl-tools">
            <button aria-label="Période précédente" onClick={() => move(-1)}>
              <PageIcon name="chevron" />
            </button>
            <strong>
              {mode === 'Année'
                ? date.getFullYear()
                : mode === 'Semaine'
                  ? 'S' +
                    getISOWeek(date) +
                    ' · ' +
                    label(dates[0], 'd MMM') +
                    ' – ' +
                    label(dates[6], 'd MMM yyyy')
                  : label(date)}
            </strong>
            <button aria-label="Période suivante" onClick={() => move(1)}>
              <PageIcon name="chevron" />
            </button>
            <button onClick={() => setDate(parseISO(now))}>Aujourd’hui</button>
          </div>
          <div className="pl-tools modes">
            {modes.map((m) => (
              <button key={m} aria-pressed={mode === m} onClick={() => view(m)}>
                {m}
              </button>
            ))}
            <button aria-expanded={panel} onClick={() => toggle(!panel)}>
              <PageIcon name="taches" />
              Échéances
            </button>
          </div>
        </div>
        <details className="pl-filters" open={window.innerWidth > 680}>
          <summary>Filtres · {events.length}</summary>
          <div className="pl-tools">
            {select('workshop', 'Tous les ateliers', workshops)}
            {select('kind', 'Tous les événements', kinds)}
            {select('building', 'Tous les bâtiments', buildings)}
            {select('status', 'Tous les statuts', statuses)}
            <button
              onClick={() => {
                change(clear);
                search('');
                start('');
                end('');
              }}
            >
              Réinitialiser
            </button>
          </div>
        </details>
      </section>
      {loading ? (
        <p>Chargement du planning…</p>
      ) : (
        <>
          <div className={'pl-main ' + (panel ? 'split' : '')}>
            <section className="pl-card calendar">
              {mode === 'Mois' ? (
                <div className="pl-month">
                  {['S.', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((x) => (
                    <strong key={x}>{x}</strong>
                  ))}
                  {dates.map((d, i) => {
                    const key = iso(d),
                      items = grouped.get(key) || [];
                    return (
                      <Fragment key={key}>
                        {i % 7 === 0 && <small>{getISOWeek(d)}</small>}
                        <div
                          className={
                            key === now ? 'today' : d.getMonth() !== date.getMonth() ? 'outside' : ''
                          }
                        >
                          <button
                            className="pl-date"
                            aria-label={'Ajouter le ' + fr(key)}
                            onClick={() => add(key)}
                          >
                            {d.getDate()}
                          </button>
                          {items.slice(0, 3).map((e) => chip(e))}
                          {items.length > 3 && (
                            <button
                              className="more"
                              onClick={() => {
                                setDate(d);
                                view('Semaine');
                              }}
                            >
                              +{items.length - 3} autres
                            </button>
                          )}
                        </div>
                      </Fragment>
                    );
                  })}
                </div>
              ) : mode === 'Année' ? (
                <div className="pl-year">
                  {Array.from({ length: 12 }, (_, i) => {
                    const d = addMonths(startOfYear(date), i),
                      items = events.filter((e) => e.iso.startsWith(iso(d).slice(0, 7)));
                    return (
                      <button
                        key={i}
                        onClick={() => {
                          setDate(d);
                          view('Mois');
                        }}
                      >
                        <strong>{label(d, 'MMMM')}</strong>
                        <small>{items.length} événement(s)</small>
                        {Array.from(new Set(items.map((x) => x.kind))).map((k) => (
                          <span key={k}>
                            {k} · {items.filter((x) => x.kind === k).length}
                          </span>
                        ))}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="pl-agenda">
                  {dates.map((d) => {
                    const key = iso(d),
                      items = grouped.get(key) || [];
                    return mode === 'Agenda' && !items.length ? null : (
                      <article key={key} className={key === now ? 'today' : ''}>
                        <button onClick={() => add(key)}>
                          <PageIcon name="plus" />
                          {label(d, 'EEEE d MMMM')}
                        </button>
                        <div>{list(items)}</div>
                      </article>
                    );
                  })}
                  {mode === 'Agenda' && !dates.some((d) => grouped.has(iso(d))) && (
                    <p>Aucun événement ce mois-ci.</p>
                  )}
                </div>
              )}
            </section>
            {panel && (
              <aside className="pl-card">
                <div className="pl-row">
                  <h2>Prochaines échéances</h2>
                  <button aria-label="Replier les échéances" onClick={() => toggle(false)}>
                    <PageIcon name="chevron" />
                  </button>
                </div>
                <select
                  aria-label="Horizon des échéances"
                  value={range}
                  onChange={(v) => limit(+v.target.value)}
                >
                  {[7, 15, 30, 60, 0].map((n) => (
                    <option key={n} value={n}>
                      {n ? n + ' prochains jours' : 'Toutes les échéances'}
                    </option>
                  ))}
                </select>
                <div className="pl-scroll">
                  {!!overdue.length && (
                    <>
                      <h3>En retard · {overdue.length}</h3>
                      {list(overdue)}
                    </>
                  )}
                  <h3>À venir · {upcoming.length}</h3>
                  {list(upcoming)}
                  {!upcoming.length && <p>Aucune échéance à venir.</p>}
                </div>
              </aside>
            )}
          </div>
          <div className="pl-tools legend">
            {Object.entries(themes)
              .slice(0, 9)
              .map(([k, [icon, color]]) => (
                <span key={k}>
                  <i style={{ color }}>
                    <PageIcon name={icon} />
                  </i>
                  {k === 'Alerte' ? 'Retard / alerte' : k}
                </span>
              ))}
          </div>
          <Occupation data={data} now={now} open={open} />
          <details className="pl-card">
            <summary>Historique des événements réalisés · {past.length}</summary>
            <div className="pl-tools">
              <input
                type="search"
                placeholder="Rechercher"
                value={query}
                onChange={(v) => search(v.target.value)}
              />
              <label>
                Du <input type="date" value={from} onChange={(v) => start(v.target.value)} />
              </label>
              <label>
                au <input type="date" value={to} onChange={(v) => end(v.target.value)} />
              </label>
            </div>
            <p>
              Les filtres d’atelier, bâtiment et type du planning s’appliquent aussi à cet historique. Période
              de réalisation effective.
            </p>
            <div className="pl-table">
              <table>
                <thead>
                  <tr>
                    {[
                      'Prévu',
                      'Réalisé',
                      'Événement',
                      'Atelier',
                      'Lot',
                      'Bâtiment',
                      'Statut',
                      'Observations',
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {past.map((e) => (
                    <tr key={e.id}>
                      <td>{fr(e.iso)}</td>
                      <td>{fr(e.done)}</td>
                      <td>
                        <button onClick={() => open(e)}>{e.title}</button>
                      </td>
                      <td>{e.workshop}</td>
                      <td>{e.lotLabel}</td>
                      <td>{e.building}</td>
                      <td>{e.status}</td>
                      <td>
                        {[e.note, e.match && data.events.find((x) => x.id === e.match)?.note]
                          .filter(Boolean)
                          .join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!past.length && <p>Aucun événement réalisé.</p>}
          </details>
        </>
      )}
      {selected && (
        <Editor
          item={selected}
          data={data}
          now={now}
          time={time}
          buildings={buildings}
          close={() => open(undefined)}
          reload={reload}
        />
      )}
    </div>
  );
}
