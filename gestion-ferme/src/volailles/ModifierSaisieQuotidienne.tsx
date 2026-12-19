import { PageIcon } from '../components/PageHeader';
import { useRef, useState } from 'react';
import ActionModal from '../components/ActionModal';
import { corrigerMouvementQuotidien } from './correctionQuotidienneService';
import type { MouvementQuotidien } from './correctionQuotidienne';
import type { LotQuotidien } from './saisieQuotidienne';

export type EditionQuotidienne = { lot: LotQuotidien; type: 'aliment' | 'mortalite'; mouvements: MouvementQuotidien[] };
export default function ModifierSaisieQuotidienne({ edition, aliments, onClose, onSaved }: { edition: EditionQuotidienne; aliments: string[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [id, setId] = useState(edition.mouvements[0].id);
  const mouvement = edition.mouvements.find(m => m.id === id)!;
  const [date, setDate] = useState(mouvement.date);
  const [quantite, setQuantite] = useState(String(edition.type === 'aliment' ? mouvement.quantite / 25 : mouvement.quantite));
  const [aliment, setAliment] = useState(mouvement.aliment || '');
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState('');
  const verrou = useRef(false);
  const panneau = useRef<HTMLDivElement>(null);

  const estAliment = edition.type === 'aliment';
  const choisir = (valeur: string) => {
    const m = edition.mouvements.find(item => item.id === valeur)!;
    setId(valeur); setDate(m.date); setQuantite(String(estAliment ? m.quantite / 25 : m.quantite)); setAliment(m.aliment || ''); setErreur('');
  };
  const enregistrer = async () => {
    if (verrou.current) return;
    verrou.current = true; setSaving(true); setErreur('');
    try {
      if (await corrigerMouvementQuotidien(edition.lot, edition.type, mouvement, date, Number(quantite) * (estAliment ? 25 : 1), aliment)) await onSaved();
    } catch (error) { setErreur(error instanceof Error ? error.message : 'La modification n’a pas pu être enregistrée. Réessayez.'); }
    finally { verrou.current = false; setSaving(false); panneau.current?.focus({ preventScroll: true }); }
  };
  const types = [...new Set([...aliments, ...edition.mouvements.flatMap(m => m.aliment ? [m.aliment] : [])])];
  return <ActionModal panelRef={panneau} saving={saving} onClose={onClose}
    title={estAliment?'Modifier la consommation':'Modifier la mortalité'}
    subtitle={<>Lot {edition.lot.nom} · {edition.lot.source==='sica'?'SICA Madras':'Vente directe'}</>}
    icon={<PageIcon name={estAliment?'aliment':'mortalite'}/>}
    accent={estAliment?'poultry':'danger'} size={estAliment?'wide':'compact'}
    onSave={enregistrer} label="Enregistrer la modification" >
    {erreur && <p className="daily-alert" role="alert">{erreur}</p>}
    <fieldset className="poultry-form-stack daily-edit-fields" disabled={saving}>
      {edition.mouvements.length > 1 && <label>Saisie à modifier<select value={id} onChange={e => choisir(e.target.value)}>{edition.mouvements.map((m, i) => <option key={m.id} value={m.id}>{i + 1} · {m.aliment || 'Mortalité'} · {estAliment ? `${m.quantite / 25} sacs` : `${m.quantite} sujets`}</option>)}</select></label>}
      <label>Date<input type="date" min={edition.lot.arrivee} max={new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Martinique' }).format(new Date())} value={date} onChange={e => setDate(e.target.value)}/></label>
      {estAliment && <label>Aliment<select value={aliment} onChange={e => setAliment(e.target.value)}>{types.map(type => <option key={type}>{type}</option>)}</select></label>}
      <label>{estAliment ? 'Nombre de sacs de 25 kg' : 'Nombre de mortalités'}<input type="number" inputMode={estAliment ? 'decimal' : 'numeric'} min={estAliment ? '0.01' : '1'} step={estAliment ? 'any' : '1'} value={quantite} onChange={e => setQuantite(e.target.value)}/></label>
    </fieldset>
  </ActionModal>;
}
