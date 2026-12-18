import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { addMonths, parseISO, startOfMonth, eachWeekOfInterval, getISOWeek, format } from 'date-fns';
import { fr as locale } from 'date-fns/locale';
import { iso, diff, fr, occupation, week, type EventItem } from './model';
import type { Data } from './data';
export default function Occupation({
  data,
  now,
  open,
}: {
  data: Data;
  now: string;
  open: (x: EventItem) => void;
}) {
  const [first, move] = useState(() => startOfMonth(parseISO(now))),
    [span, change] = useState(3);
  const start = iso(first),
    last = addMonths(first, span),
    end = iso(last),
    length = diff(end, start);
  const bars = useMemo(() => occupation(data.lots, data.events, data.rules, now), [data, now]);
  const buildings = Array.from(new Set([...Object.keys(data.rules), ...bars.map((b) => b.building)])).sort();
  const pos = (date: string) => (100 * diff(date, start)) / length + '%';
  const line = now >= start && now < end ? <i className="pl-now" style={{ left: pos(now) }} /> : null;
  return (
    <details className="pl-card">
      <summary>Occupation des bâtiments</summary>
      <div className="pl-tools">
        <button onClick={() => move(addMonths(first, -span))}>Précédent</button>
        <button onClick={() => move(startOfMonth(parseISO(now)))}>Aujourd’hui</button>
        <button onClick={() => move(last)}>Suivant</button>
        <select aria-label="Horizon d’occupation" value={span} onChange={(v) => change(+v.target.value)}>
          {[1, 3, 6, 12].map((x) => (
            <option key={x} value={x}>
              {x} mois
            </option>
          ))}
        </select>
        <Link to="/parametres">Paramètres des bâtiments</Link>
      </div>
      <p>
        Bleu · SICA · Vert · Vente directe · Orange · Entretien / vide sanitaire · Violet · Mise en place ·
        Rouge · Conflit
      </p>
      <p>
        Hachures · Prévision · Gris · Disponible selon les informations enregistrées. Les dates de clôture
        servent de fin d’occupation. Une fin inconnue ne garantit aucune disponibilité.
      </p>
      <div className="pl-table">
        <div style={{ minWidth: 150 + span * 320 }}>
          <div className="pl-track">
            <strong>Bâtiment</strong>
            <div style={{ height: 52 }}>
              {Array.from({ length: span }, (_, i) => {
                const d = addMonths(first, i);
                return (
                  <b key={i} style={{ left: pos(iso(d)) }}>
                    {format(d, 'MMMM yyyy', { locale })}
                  </b>
                );
              })}
              {eachWeekOfInterval({ start: first, end: last }, week).map(
                (d) =>
                  iso(d) < end && (
                    <small key={iso(d)} style={{ left: pos(iso(d) < start ? start : iso(d)) }}>
                      S{getISOWeek(d)}
                    </small>
                  ),
              )}
              {line}
            </div>
          </div>
          {buildings.map((building) => {
            const all = bars.filter((b) => b.building === building);
            const visible = all.filter(
              (b) =>
                b.start &&
                b.start < end &&
                (b.end || (b.lot?.active && b.start <= now ? now : b.start)) >= start,
            );
            const lanes: string[] = [];
            return (
              <div key={building} className="pl-track">
                <strong>
                  {building || 'À renseigner'}
                  <small>
                    Vide sanitaire ·{' '}
                    {data.rules[building]?.days !== undefined
                      ? data.rules[building].days + ' j'
                      : 'À renseigner'}
                  </small>
                  {all
                    .filter((b) => b.issue || !b.end)
                    .map((b) => (
                      <small key={b.id} className={b.issue !== 'À renseigner' ? 'danger' : ''}>
                        {b.name} · {b.issue || 'À renseigner'}
                      </small>
                    ))}
                </strong>
                <div>
                  {visible
                    .sort((a, b) => a.start.localeCompare(b.start))
                    .map((b) => {
                      const a = b.start < start ? start : b.start,
                        z = b.end || (b.lot?.active && b.start <= now ? now : b.start);
                      let row = lanes.findIndex((x) => x < a);
                      if (row < 0) row = lanes.length;
                      lanes[row] = z;
                      const conflict = b.issue && b.issue !== 'À renseigner';
                      const style = {
                        left: pos(a),
                        width: (100 * Math.max(1, Math.min(diff(end, a), diff(z, a) + 1))) / length + '%',
                        top: 6 + row * 32,
                        backgroundColor: conflict ? '#dc2626' : b.color,
                      };
                      const attrs = {
                        title: [
                          b.name,
                          fr(b.start),
                          b.end ? fr(b.end) : 'Fin à renseigner',
                          b.lot?.active && !b.lot.direct && b.end
                            ? 'Livraison prévue ' + fr(b.lot.forecast)
                            : '',
                          b.issue,
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        style,
                        className: 'pl-bar' + (b.forecast ? ' planned' : ''),
                      };
                      return b.event ? (
                        <button key={b.id} {...attrs} onClick={() => open(b.event!)}>
                          {b.name}
                        </button>
                      ) : (
                        <Link key={b.id} {...attrs} to={b.lot!.to}>
                          {b.lot?.active && !b.forecast && z > now && (
                            <i
                              className="planned"
                              style={{
                                left:
                                  Math.max(
                                    0,
                                    (100 * (diff(now, a) + 1)) /
                                      Math.max(1, Math.min(diff(end, a), diff(z, a) + 1)),
                                  ) + '%',
                              }}
                            />
                          )}
                          {b.name}
                        </Link>
                      );
                    })}
                  <div style={{ height: Math.max(42, 12 + lanes.length * 32) }} />
                  {line}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {bars.length > 0 && (
        <details className="pl-periods">
          <summary>Consulter les dates par bâtiment</summary>
          <div className="pl-table">
            <table>
              <thead>
                <tr>
                  <th>Bâtiment</th>
                  <th>Lot / intervention</th>
                  <th>Début</th>
                  <th>Livraison prévue</th>
                  <th>Fin constatée</th>
                  <th>Vigilance</th>
                </tr>
              </thead>
              <tbody>
                {bars
                  .filter((b) => !b.start || (b.start < end && (!b.end || b.end >= start)))
                  .map((b) => (
                    <tr key={b.id}>
                      <td>{b.building || 'À renseigner'}</td>
                      <td>
                        {b.lot ? (
                          <Link to={b.lot.to}>{b.name}</Link>
                        ) : (
                          <button onClick={() => open(b.event!)}>{b.name}</button>
                        )}
                      </td>
                      <td>{b.start ? fr(b.start) : 'À renseigner'}</td>
                      <td>{b.lot && !b.lot.direct && !b.clean ? fr(b.lot.forecast) : '—'}</td>
                      <td>
                        {b.lot && !b.clean && !b.lot.active
                          ? fr(b.lot.end)
                          : b.event?.done
                            ? fr(b.event.done)
                            : '—'}
                      </td>
                      <td>{b.issue}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {!buildings.length && <p>Aucun bâtiment renseigné.</p>}
    </details>
  );
}
