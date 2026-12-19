import BilansAnnuels from './BilansAnnuels';
import type { PhotoBilan } from './bilansAnnuels';
import PageHeader from '../components/PageHeader';
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { formatMontant, formatNombre } from "../outils/formatNombre";
import { chargerPages } from "./chargerPages";
import "./Archives.css";

type Lot = { id: string; label: string; kind: "sica" | "direct"; poultry_closed_on: string };
type Ligne = { category: string; label: string; quantity: number; price: number | null; amount: number | null };
type Photo = { year: number; items: Ligne[]; total: number | null };
const anneeLocale = () => Number(new Intl.DateTimeFormat("fr-FR", {
  year: "numeric", timeZone: "America/Martinique"
}).format(new Date()));

export default function Archives() {
  const [params, setParams] = useSearchParams();
  const [courante, setCourante] = useState(anneeLocale);
  const [donnees, setDonnees] = useState<{lots: Lot[]; photos: Photo[]}>();
  const [bilans, setBilans] = useState<PhotoBilan[] | null>();
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    let actif = true;
    const timer = setInterval(() => setCourante(anneeLocale()), 30000);
    chargerPages<PhotoBilan>((a,b) => supabase.from("poultry_year_reports")
      .select("year,version,captured_at,lots,prices,rates").order("year",{ascending:false}).range(a,b))
      .then(rows => { if (actif) setBilans(rows); })
      .catch(() => { if (actif) setBilans(null); });
    Promise.all([
      chargerPages<Lot>((a,b) => supabase.from("poultry_archives").select("*")
        .order("poultry_closed_on", {ascending:false}).order("kind").order("id").range(a,b)),
      chargerPages<Photo>((a,b) => supabase.from("poultry_year_inventory").select("year,items,total").order("year").range(a,b))
    ]).then(([lots,photos]) => {
      if (actif) setDonnees({lots,photos});
    }).catch(() => { if (actif) setErreur(true); });
    return () => { actif = false; clearInterval(timer); };
  }, [courante]);

  if (erreur) return <p role="alert">Archives indisponibles. Vérifiez la connexion et l’installation de supabase/archives-volailles.sql.</p>;
  if (!donnees) return <p>Chargement des archives…</p>;
  const annees = new Set([courante-1, ...(bilans ?? []).map(b => b.year), ...donnees.photos.map(p => p.year),
    ...donnees.lots.map(l => Number(l.poultry_closed_on.slice(0,4)))]);
  const choix = Number(params.get("annee"));
  const annee = annees.has(choix) ? choix : courante-1;
  const lots = donnees.lots.filter(l => l.poultry_closed_on.startsWith(String(annee)));
  const photo = donnees.photos.find(p => p.year === annee);
  return <div className="inventory-page poultry-archives">
    <PageHeader icon="archives" title="Archives" subtitle="Situation au 31 décembre · Martinique">
      <label>
        Année{" "}
        <select value={annee} onChange={(e) => setParams({ annee: e.target.value })}>
          {[...annees]
            .sort((a, b) => b - a)
            .map((y) => (
              <option key={y}>{y}</option>
            ))}
        </select>
      </label>
    </PageHeader>
    <section className="direct-sale-panel">
      <h2>Lots clôturés</h2>
      {!lots.length && <p>Aucune clôture datée pour cette année.</p>}
      {lots.map(l => <Link className="archive-row" key={l.kind+l.id} to={l.kind==="sica"
        ? "/volailles/sica/historique/"+l.id+"/analyse"
        : "/volailles/vente-directe/historique?fiche="+l.id}>
        <div><strong>{l.label}</strong><small>{l.kind==="sica"?"SICA Madras":"Vente directe"} · {l.poultry_closed_on.split("-").reverse().join("/")}</small></div>
        <b>Voir la fiche →</b>
      </Link>)}
    </section>
    <section className="direct-sale-panel">
      <h2>Inventaire</h2>
      {!photo ? <p>Aucune photographie de fin d’année disponible pour {annee}.</p> : <>
        <p>Valeurs estimées figées au 31/12/{annee}.</p>
        {!photo.items.length && <p>Stock nul.</p>}
        {photo.items.map((l,i) => <div key={i} className="archive-row">
          <div><strong>{l.label}</strong><small>{l.category} · {formatNombre(l.quantity,l.category==="Aliments"?2:0)}
            {l.category==="Aliments"?" sacs":" sujets"} × {l.price==null?"tarif indisponible":l.price.toLocaleString("fr-FR",{maximumFractionDigits:8})+" €"}</small></div>
          <b>{l.amount==null?"—":formatMontant(l.amount)}</b>
        </div>)}
        <div className="archive-row"><strong>Total</strong><strong>{photo.total==null?"Valorisation incomplète":formatMontant(photo.total)}</strong></div>
      </>}
    </section>
    <BilansAnnuels key={annee} annee={annee} photos={bilans} />
  </div>;
}
