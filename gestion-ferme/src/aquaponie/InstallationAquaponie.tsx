import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../supabaseClient';
import {
  capacites,
  fonctions,
  lireInstallation,
  lignesInstallation,
  type Installation,
} from './installation';

export default function InstallationAquaponie() {
  const [form, setForm] = useState<Installation>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    let actif = true;
    async function charger() {
      const { data, error } = await supabase
        .from('app_settings')
        .select('key,value')
        .eq('category', 'aquaponie');
      if (!actif) return;
      if (error) setError('Impossible de lire les paramètres de l’installation.');
      else setForm(lireInstallation(data ?? []));
    }
    void charger();
    return () => {
      actif = false;
    };
  }, [retry]);
  async function enregistrer() {
    if (lock.current || !form) return;
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      const rows = lignesInstallation(form);
      const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
      if (error) throw new Error('Enregistrement impossible. Vérifiez la connexion et les droits d’accès.');
      setForm(lireInstallation(rows));
      toast.success('Installation AP-01 enregistrée.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  return (
    <div>
      <h3>Installation AP-01</h3>
      {error && (
        <p role="alert">
          {error}{' '}
          {!form && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setRetry((n) => n + 1);
              }}
            >
              Réessayer
            </button>
          )}
        </p>
      )}
      {!form && !error && <p role="status">Chargement de l’installation…</p>}
      {form && (
        <form
          className="settings-form settings-form-compact"
          onSubmit={(e) => {
            e.preventDefault();
            void enregistrer();
          }}
        >
          {[...capacites, ...fonctions].map((c) => (
            <label key={c.key}>
              {'label' in c ? c.label : 'Fonction du bassin ' + c.code}
              <input
                {...('label' in c
                  ? { type: 'number', min: 0, step: 1, required: true }
                  : { type: 'text', placeholder: 'Non renseigné' })}
                disabled={saving}
                value={form[c.key]}
                onChange={(e) => setForm({ ...form, [c.key]: e.target.value })}
              />
            </label>
          ))}
          <div className="settings-form-actions">
            <button type="submit" disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer l’installation'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
