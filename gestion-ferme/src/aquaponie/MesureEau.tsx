import { toNumberOrNull } from './situationEau';
import { useState, useRef, type ReactNode } from 'react';
import { supabase } from '../supabaseClient';
import IconeEau from './IconeEau';
import { heureMesureValide, heureMartinique, dateMartinique } from '../aquaponie/heureMesure';
import toast from 'react-hot-toast';
import ModalCloseButton from '../components/ModalCloseButton';
type WaterTargetType = 'bassin' | 'cuve';
export type WaterMeasure = {
  id: string;
  basin_id: string | null;
  tank_id: string | null;
  target_type: WaterTargetType;
  measure_date: string;
  measure_time?: string | null;
  temperature_c: number | null;
  ph: number | null;
  no2: number | null;
  no3: number | null;
  conductivity: number | null;
  oxygen_mg_l: number | null;
  notes: string | null;
};
const emptyMeasureForm = {
  target_type: 'bassin' as WaterTargetType,
  basin_id: '',
  tank_id: '',
  measure_date: dateMartinique(),
  measure_time: '',
  temperature_c: '',
  ph: '',
  conductivity: '',
  notes: '',
};
type Point = { id: string; name: string };
export function MesureEau({
  bassins,
  cuves,
  measure,
  point,
  closeModal,
  onSaved,
}: {
  bassins: Point[];
  cuves: Point[];
  measure?: WaterMeasure;
  point?: { type: WaterTargetType; id: string };
  closeModal: () => void;
  onSaved: (m: WaterMeasure) => void;
}) {
  const editingId = measure?.id;
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const [measureForm, setMeasureForm] = useState(() =>
    measure
      ? {
          target_type: measure.target_type || (measure.tank_id ? 'cuve' : 'bassin'),
          basin_id: measure.basin_id || '',
          tank_id: measure.tank_id || '',
          measure_date: measure.measure_date,
          measure_time: measure.measure_time?.slice(0, 5) || '',
          temperature_c: measure.temperature_c == null ? '' : String(measure.temperature_c),
          ph: measure.ph == null ? '' : String(measure.ph),
          conductivity: measure.conductivity == null ? '' : String(measure.conductivity),
          notes: measure.notes || '',
        }
      : {
          ...emptyMeasureForm,
          measure_date: dateMartinique(),
          measure_time: heureMartinique(),
          target_type: point?.type ?? 'bassin',
          basin_id: point?.type === 'bassin' ? point.id : bassins[0]?.id || '',
          tank_id: point?.type === 'cuve' ? point.id : cuves[0]?.id || '',
        },
  );
  const saveMeasure = async () => {
    if (lock.current) return;
    if (!measureForm.measure_date || !heureMesureValide(measureForm.measure_time)) {
      toast.error('Ajoutez une date et une heure de mesure valides.');
      return;
    }
    lock.current = true;
    setSaving(true);
    try {
      const payload = {
        target_type: measureForm.target_type,
        basin_id: measureForm.target_type === 'bassin' ? measureForm.basin_id || null : null,
        tank_id: measureForm.target_type === 'cuve' ? measureForm.tank_id || null : null,
        measure_date: measureForm.measure_date,
        measure_time: measureForm.measure_time,
        temperature_c: toNumberOrNull(measureForm.temperature_c),
        ph: toNumberOrNull(measureForm.ph),
        conductivity: toNumberOrNull(measureForm.conductivity),
        notes: measureForm.notes.trim() || null,
      };
      const request = editingId
        ? supabase.from('aquaponie_water_measures').update(payload).eq('id', editingId).select().single()
        : supabase.from('aquaponie_water_measures').insert(payload).select().single();
      const { data, error } = await request;

      if (error) {
        toast.error(
          error.code === 'PGRST204' || error.code === '42703'
            ? 'Le champ heure doit être activé : exécutez supabase/aquaponie-heure-mesure.sql dans Supabase SQL Editor.'
            : "La mesure n'a pas pu être enregistrée.",
        );
        return;
      }
      onSaved(data as WaterMeasure);
      toast.success(editingId ? 'Mesure modifiée.' : 'Mesure enregistrée.');
      closeModal();
    } catch {
      toast.error("La mesure n'a pas pu être enregistrée.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  };
  return (
    <AquaModal
      title={editingId ? 'Modifier la mesure' : 'Enregistrer une mesure'}
      icon={<IconeEau nom="goutte" />}
      disabled={saving}
      onClose={closeModal}
    >
      <div className="aquaponie-form-grid">
        <label>
          Catégorie
          <select
            value={measureForm.target_type}
            onChange={(event) =>
              setMeasureForm({ ...measureForm, target_type: event.target.value as WaterTargetType })
            }
          >
            <option value="bassin">Bassin</option>
            <option value="cuve">Cuve</option>
          </select>
        </label>
        {measureForm.target_type === 'bassin' ? (
          <label>
            Bassin
            <select
              value={measureForm.basin_id}
              onChange={(event) => setMeasureForm({ ...measureForm, basin_id: event.target.value })}
            >
              <option value="">Tous les bassins</option>
              {bassins.map((bassin) => (
                <option key={bassin.id} value={bassin.id}>
                  {bassin.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Cuve
            <select
              value={measureForm.tank_id}
              onChange={(event) => setMeasureForm({ ...measureForm, tank_id: event.target.value })}
            >
              <option value="">Toutes les cuves</option>
              {cuves.map((cuve) => (
                <option key={cuve.id} value={cuve.id}>
                  {cuve.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Date
          <input
            type="date"
            value={measureForm.measure_date}
            onChange={(event) => setMeasureForm({ ...measureForm, measure_date: event.target.value })}
          />
        </label>
        <label>
          Heure de mesure (Martinique)
          <input
            type="time"
            value={measureForm.measure_time}
            onChange={(event) => setMeasureForm({ ...measureForm, measure_time: event.target.value })}
          />
        </label>
        <label>
          Température (°C)
          <input
            type="number"
            step="0.1"
            value={measureForm.temperature_c}
            onChange={(event) => setMeasureForm({ ...measureForm, temperature_c: event.target.value })}
          />
        </label>
        <label>
          pH
          <input
            type="number"
            step="0.1"
            value={measureForm.ph}
            onChange={(event) => setMeasureForm({ ...measureForm, ph: event.target.value })}
          />
        </label>
        <label>
          Conductivité
          <input
            type="number"
            step="0.01"
            value={measureForm.conductivity}
            onChange={(event) => setMeasureForm({ ...measureForm, conductivity: event.target.value })}
          />
        </label>
      </div>
      <ModalActions onSave={saveMeasure} onCancel={closeModal} saving={saving} />
    </AquaModal>
  );
}
export function AquaModal({
  title,
  subtitle,
  icon,
  disabled,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  disabled?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="poultry-modal-backdrop">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="poultry-modal poultry-modal-medium aquaponie-modal"
      >
        <ModalCloseButton onClick={onClose} disabled={disabled} />
        <div className="poultry-modal-header">
          <span className="poultry-modal-icon">{icon}</span>
          <div>
            <h2>{title}</h2>
            <p>{subtitle ?? 'Complétez les informations de suivi aquaponique.'}</p>
          </div>
        </div>
        {children}
      </section>
    </div>
  );
}

export function ModalActions({
  onSave,
  onCancel,
  saving,
}: {
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
}) {
  return (
    <div className="poultry-modal-actions">
      <button type="button" className="poultry-modal-primary" onClick={onSave} disabled={saving}>
        {saving ? 'Enregistrement...' : 'Enregistrer'}
      </button>
      <button type="button" className="poultry-modal-secondary" onClick={onCancel} disabled={saving}>
        Annuler
      </button>
    </div>
  );
}
