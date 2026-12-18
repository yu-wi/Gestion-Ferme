import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { read } from './data';
import type { Rule } from './model';
import toast from 'react-hot-toast';
export default function BuildingSettings() {
  const [rules, set] = useState<Record<string, Rule>>({}),
    [ready, enable] = useState(false),
    [name, choose] = useState(''),
    [busy, wait] = useState(false);
  useEffect(() => {
    Promise.all([
      read('lots_volailles', 'id,batiment'),
      read('direct_sale_lots', 'id,location'),
      supabase.from('app_settings').select('value').eq('key', 'planning_buildings').maybeSingle(),
    ])
      .then(([s, d, r]) => {
        if (r.error) throw r.error;
        const names = [...s.map((l) => l.batiment), ...d.map((l) => l.location)].filter(Boolean);
        set({
          ...Object.fromEntries(names.map((x) => [x.trim(), {}])),
          ...JSON.parse(r.data?.value || '{}'),
        });
        enable(true);
      })
      .catch(() => toast.error('Paramètres des bâtiments indisponibles.'));
  }, []);
  return (
    <section className="settings-panel">
      <h2>Planning · Occupation des bâtiments</h2>
      <p>
        Jours complets de vide sanitaire après la fin d’occupation. Laissez vide si la durée est inconnue.
      </p>
      {Object.entries(rules).map(([key, r]) => (
        <div className="pl-setting" key={key}>
          <strong>{key}</strong>
          <label>
            Jours{' '}
            <input
              type="number"
              min="0"
              value={r.days ?? ''}
              onChange={(v) =>
                set({ ...rules, [key]: { ...r, days: v.target.value === '' ? undefined : +v.target.value } })
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!r.exclusive}
              onChange={(v) => set({ ...rules, [key]: { ...r, exclusive: v.target.checked } })}
            />{' '}
            Cohabitation interdite
          </label>
        </div>
      ))}
      <div className="pl-setting">
        <input placeholder="Autre bâtiment" value={name} onChange={(v) => choose(v.target.value)} />
        <button
          disabled={!ready || !name.trim() || Object.hasOwn(rules, name.trim())}
          onClick={() => {
            set({ ...rules, [name.trim()]: {} });
            choose('');
          }}
        >
          Ajouter
        </button>
        <button
          disabled={!ready || busy}
          onClick={async () => {
            if (
              Object.values(rules).some(
                (r) =>
                  r.days !== undefined &&
                  (!Number.isSafeInteger(r.days) ||
                    r.days < 0 ||
                    !Number.isFinite(new Date(Date.now() + r.days * 86400000).getTime())),
              )
            )
              return toast.error('Durée invalide.');
            wait(true);
            const { error } = await supabase
              .from('app_settings')
              .upsert(
                {
                  key: 'planning_buildings',
                  value: JSON.stringify(rules),
                  category: 'planning',
                  label: 'Occupation des bâtiments',
                },
                { onConflict: 'key' },
              );
            wait(false);
            if (error) toast.error('Erreur de sauvegarde');
            else toast.success('Paramètres enregistrés');
          }}
        >
          Enregistrer les bâtiments
        </button>
      </div>
    </section>
  );
}
