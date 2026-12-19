import useBodyScrollLock from '../components/useBodyScrollLock';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageIcon } from '../components/PageHeader';
import { fr, kinds, state, statuses, workshops, type EventItem } from './model';
import { save, type Data } from './data';
export default function Editor({
  item,
  now,
  time,
  buildings,
  data,
  close,
  reload,
}: {
  item: EventItem;
  now: string;
  time: string;
  buildings: string[];
  data: Data;
  close: () => void;
  reload: () => void;
}) {
  useBodyScrollLock(true);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [e, set] = useState(item),
    [mode, edit] = useState(item.id ? 'view' : 'edit'),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const [freq, repeat] = useState(''),
    [step, interval] = useState(1),
    [count, times] = useState(2);
  const auto = item.source === 'automatique',
    status = state(item, now, time);
  function patch(v: Partial<EventItem>) {
    set((old) => ({ ...old, ...v }));
  }
  function action(status: string) {
    patch({ status, done: status === 'Réalisé' ? now : '', match: undefined });
    edit('edit');
  }
  const candidates = data.events.filter(
    (x) =>
      !item.locked &&
      !x.match &&
      x.id !== item.id &&
      item.lot &&
      item.lot === x.lot &&
      x.status === 'Réalisé' &&
      x.kind === item.kind &&
      !data.events.some((y) => y.id !== item.id && y.match === x.id),
  );
  const observation = mode === 'note';
  const associated = data.events.find((x) => x.id === item.match || (!!item.id && x.match === item.id));
  return (
    <dialog
      aria-label="Événement du planning"
      ref={ref}
      className={'pl-dialog '+(mode==='view'?'':'pl-action')}
      onCancel={(ev) => {
        ev.preventDefault();
        if (!busy) close();
      }}
      onClick={(ev) => {
        if (ev.target === ref.current && !busy) close();
      }}
    >
      <div className="pl">
        <header className="pl-row">
          <span className="poultry-modal-icon"><PageIcon name="calendrier"/></span><h2>{item.title || 'Ajouter un événement'}</h2>
          <button className="action-close" aria-label="Fermer" disabled={busy} onClick={close}>
            ×
          </button>
        </header>
        {mode === 'view' ? (
          <>
            <dl>
              {Object.entries({
                Type: e.kind,
                Atelier: e.workshop,
                Lot: e.lotLabel,
                Bâtiment: e.building,
                Équipement: e.equipment,
                'Date prévue': fr(e.iso),
                Heure: e.time,
                Fin: fr(e.until),
                Réalisation: fr(e.done),
                Statut: status,
                Origine: e.source,
                Observations: e.note,
                Rapprochement: associated ? associated.title + ' · ' + fr(associated.done) : '',
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v || '—'}</dd>
                </div>
              ))}
            </dl>
            {item.locked && <p>Les dates et le statut proviennent de la fiche source.</p>}
            <div className="pl-tools">
              {!item.locked && (
                <>
                  <button onClick={() => edit('edit')}>
                    <PageIcon name="modifier" />
                    Modifier
                  </button>
                  {status !== 'Réalisé' && status !== 'Annulé' && (
                    <>
                      <button onClick={() => action('Réalisé')}>Marquer comme réalisé</button>
                      <button onClick={() => action('Reporté')}>Reporter</button>
                      {!e.taskId && <button onClick={() => action('Annulé')}>Annuler l’événement</button>}
                    </>
                  )}
                </>
              )}
              <button onClick={() => edit('note')}>Ajouter une observation</button>
              {e.to && <Link to={e.to}>{e.lot ? 'Fiche du lot' : 'Ouvrir la source'}</Link>}
            </div>
          </>
        ) : (
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              if (busy) return;
              if (e.status === 'Reporté' && item.status !== 'Reporté' && (e.iso <= item.iso || e.iso < now))
                return fail('Choisissez une date ultérieure.');
              if (!observation && e.delivery && e.iso < (data.lots.find((l) => l.id === e.lot)?.start || ''))
                return fail('La livraison précède la réception.');
              wait(true);
              try {
                await save(
                  e,
                  item.id ? item : undefined,
                  data,
                  e.status === 'Prévu' ? freq : '',
                  step,
                  count,
                );
                close();
                reload();
              } catch (ex) {
                wait(false);
                fail(
                  ex instanceof Error
                    ? ex.message
                    : 'Échec de l’enregistrement. Vérifiez vos droits et le script planning-operationnel.sql.',
                );
              }
            }}
          >
            {!observation && (
              <>
                <label>
                  Intitulé
                  <input
                    required
                    disabled={auto}
                    value={e.title}
                    onChange={(v) => patch({ title: v.target.value })}
                  />
                </label>
                <div className="pl-pair">
                  <label>
                    Atelier
                    <select
                      aria-label="Atelier"
                      disabled={auto}
                      value={e.workshop}
                      onChange={(v) => patch({ workshop: v.target.value, lot: '', building: '' })}
                    >
                      <option value="">Non renseigné</option>
                      {workshops.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Type
                    <select
                      aria-label="Type"
                      disabled={auto}
                      value={e.kind}
                      onChange={(v) => patch({ kind: v.target.value, match: undefined })}
                    >
                      {kinds.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {e.workshop === 'Volailles' && (
                  <label>
                    Lot
                    <select
                      disabled={auto}
                      value={e.lot}
                      onChange={(v) => {
                        const l = data.lots.find((l) => l.id === v.target.value);
                        patch({ lot: v.target.value, building: l?.building || '', match: undefined });
                      }}
                    >
                      <option value="">Sans lot</option>
                      {data.lots.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} · {l.direct ? 'Vente directe' : 'SICA'} · {l.building}{' '}
                          {!l.active ? '(clôturé)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="pl-pair">
                  <label>
                    Bâtiment
                    <input
                      aria-label="Bâtiment"
                      list="pl-buildings"
                      disabled={auto || !!e.lot}
                      value={e.building}
                      onChange={(v) => patch({ building: v.target.value })}
                    />
                    <datalist id="pl-buildings">
                      {buildings.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </datalist>
                  </label>
                  {!auto && (
                    <label>
                      Équipement
                      <input
                        value={e.equipment || ''}
                        onChange={(v) => patch({ equipment: v.target.value })}
                      />
                    </label>
                  )}
                  <label>
                    Date prévue
                    <input
                      type="date"
                      required
                      value={e.iso}
                      onChange={(v) => patch({ iso: v.target.value })}
                    />
                  </label>
                  <label>
                    Heure
                    <input type="time" value={e.time} onChange={(v) => patch({ time: v.target.value })} />
                  </label>
                  {!auto && (
                    <label>
                      Fin incluse
                      <input
                        type="date"
                        min={e.iso}
                        value={e.until}
                        onChange={(v) => patch({ until: v.target.value })}
                      />
                    </label>
                  )}
                  <label>
                    Statut
                    <select aria-label="Statut" value={e.status} onChange={(v) => action(v.target.value)}>
                      {statuses
                        .filter(
                          (s) =>
                            s !== 'En retard' &&
                            (!e.taskId || s !== 'Annulé') &&
                            (item.id || s !== 'Reporté'),
                        )
                        .map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                    </select>
                  </label>
                  {e.status === 'Réalisé' && (
                    <label>
                      Date effective
                      <input
                        required
                        type="date"
                        max={now}
                        value={e.done}
                        onChange={(v) => patch({ done: v.target.value, match: '' })}
                      />
                    </label>
                  )}
                </div>
                {auto && (
                  <small>
                    {e.delivery
                      ? 'La date de livraison sera synchronisée avec le lot SICA.'
                      : 'Un report adapte cette échéance sans changer le protocole du lot.'}
                  </small>
                )}
                {e.status === 'Réalisé' && candidates.length > 0 && (
                  <label>
                    Rapprocher avec une saisie existante
                    <select
                      value={e.match || ''}
                      onChange={(v) => {
                        const x = candidates.find((x) => x.id === v.target.value);
                        patch({ match: x?.id, done: x?.done || now });
                      }}
                    >
                      <option value="">Aucune</option>
                      {candidates.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.title} · {fr(x.done)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!item.id && e.status === 'Prévu' && (
                  <>
                    <label>
                      Répétition
                      <select aria-label="Répétition" value={freq} onChange={(v) => repeat(v.target.value)}>
                        <option value="">Aucune</option>
                        {['jour', 'semaine', 'mois', 'an'].map((x) => (
                          <option key={x} value={x}>
                            Par {x}
                          </option>
                        ))}
                      </select>
                    </label>
                    {freq && (
                      <div className="pl-pair">
                        <label>
                          Intervalle ({freq})
                          <input
                            type="number"
                            min="1"
                            required
                            value={step}
                            onChange={(v) => interval(+v.target.value)}
                          />
                        </label>
                        <label>
                          Occurrences
                          <input
                            type="number"
                            min="2"
                            max="365"
                            required
                            value={count}
                            onChange={(v) => times(+v.target.value)}
                          />
                        </label>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
            {observation && <label>
              Observation
              <textarea rows={4} value={e.note} onChange={(v) => patch({ note: v.target.value })} />
            </label>}
            {error && <p role="alert">{error}</p>}
            <footer className="poultry-modal-actions"><button type="button" className="poultry-modal-secondary" onClick={close} disabled={busy}>Annuler</button><button disabled={busy} className="primary poultry-modal-primary">
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button></footer>
          </form>
        )}
      </div>
    </dialog>
  );
}
