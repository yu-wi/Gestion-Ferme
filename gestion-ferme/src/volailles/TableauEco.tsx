import { Link } from 'react-router-dom';
import { minimiser, bilan, indicateurs, type Indice, type LotEco } from './economieSica';
import { afficher, dateFr, urlLot } from './mesuresEco';

export function TableauEco({
  groupes,
  colonnes,
  individuel = false,
  classement = false,
}: {
  groupes: { titre: string; lots: LotEco[]; climat?: string[] }[];
  colonnes: Indice[];
  individuel?: boolean;
  classement?: boolean;
}) {
  const lignes = groupes.map((g) => ({ ...g, b: bilan(g.lots) }));
  const bornes = colonnes.map((k) => {
    const valeurs = lignes.map((l) => l.b[k]).filter((n): n is number => n !== null);
    return [Math.min(...valeurs), Math.max(...valeurs)];
  });
  return (
    <div className="eco-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th>{individuel ? 'Lot · Bâtiment' : 'Groupe'}</th>
            {!individuel && <th>Lots</th>}
            {groupes[0]?.climat && (
              <>
                <th>Température</th>
                <th>Humidité</th>
              </>
            )}
            {colonnes.map((k) => (
              <th key={k}>{indicateurs[k]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map(({ titre, lots, b, climat }) => (
            <tr key={individuel ? lots[0].id : titre}>
              <td>
                {individuel ? (
                  <>
                    <Link to={urlLot(lots[0])}>{titre}</Link>
                    <small>
                      {lots[0].batiment} · {lots[0].espece || 'Espèce inconnue'}
                    </small>
                    <small>
                      {dateFr(lots[0].date)} – {dateFr(lots[0].dateFin)}
                    </small>
                  </>
                ) : (
                  titre
                )}
                {lots.some((l) => l.incomplet) && <small>Charges incomplètes</small>}
                {lots.some((l) => l.estime) && <small>Estimation</small>}
              </td>
              {!individuel && <td>{lots.length}</td>}
              {climat?.map((t, i) => (
                <td key={i}>{t}</td>
              ))}
              {colonnes.map((k, i) => {
                const v = b[k],
                  [min, max] = bornes[i];
                const rank =
                  classement && min < max && (v === min || v === max)
                    ? (v === min) === minimiser.includes(k)
                      ? 'best'
                      : 'worst'
                    : undefined;
                return (
                  <td
                    key={k}
                    data-rank={rank}
                    title={
                      rank === 'best' ? 'Meilleure valeur' : rank ? 'Valeur la moins favorable' : undefined
                    }
                  >
                    {afficher(k, v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
