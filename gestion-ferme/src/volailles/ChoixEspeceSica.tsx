import type {EspeceSica} from './especeSica';

export function ChoixEspeceSica({valeur, changer, facultatif=false}:{
  valeur: EspeceSica | ''; changer:(v:EspeceSica|'')=>void; facultatif?:boolean;
}) {
  return <label>Espèce
    <select value={valeur} required={!facultatif} onChange={e=>changer(e.target.value as EspeceSica|'')}>
      <option value="" disabled={!facultatif}>{facultatif?'Non renseignée':'Choisir une espèce'}</option>
      <option value="poulet">Poulets</option>
      <option value="pintade">Pintades</option>
    </select>
  </label>;
}

export function FiltreEspeceSica({valeur, changer}:{valeur:string;changer:(v:string)=>void}) {
  return <select aria-label="Espèce" value={valeur} onChange={e=>changer(e.target.value)}>
    <option value="">Toutes espèces</option>
    <option value="poulet">Poulets</option>
    <option value="pintade">Pintades</option>
    <option value="inconnue">Non renseignée</option>
  </select>;
}
