import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatNombre } from '../outils/formatNombre';
import './Courbes.css';

export type Point = { x: number; y: number | null; second?: number | null; texte: string; url?: string };
type Props = { points: Point[]; unite: string; seconde?: string; axeX?: string; moyenne?: number | null };
const date = (x: number) => new Date(x).toLocaleDateString('fr-FR', { timeZone: 'UTC', dateStyle: 'short' });
const tick = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2, notation: 'compact' });
function domaine(valeurs: number[]) {
  const min = Math.min(...valeurs),
    max = Math.max(...valeurs);
  const pad = max === min ? Math.abs(max) * 0.1 || 1 : (max - min) * 0.09;
  return { min: min - pad, max: max + pad };
}
export default function Courbes({ points, unite, seconde, axeX, moyenne }: Props) {
  const [survol, setSurvol] = useState<number | null>(null);
  const serie = points.map((p) => p.y).filter((n): n is number => n != null && Number.isFinite(n));
  if (!serie.length) return <p>Aucune mesure exploitable pour cette sélection.</p>;
  const autres = points.map((p) => p.second).filter((n): n is number => n != null);
  const x = domaine(points.map((p) => p.x)),
    y = domaine(moyenne != null ? [...serie, moyenne] : serie),
    z = autres.length ? domaine(autres) : y;
  const px = (v: number) => (100 * (v - x.min)) / (x.max - x.min);
  const py = (v: number, d = y) => (100 * (d.max - v)) / (d.max - d.min);
  const courbe = (second: boolean) =>
    points
      .map((p, i) => {
        const v = second ? p.second : p.y;
        const last = second ? points[i - 1]?.second : points[i - 1]?.y;
        return v == null ? '' : (last == null ? 'M' : 'L') + px(p.x) + ' ' + py(v, second ? z : y);
      })
      .join(' ');
  const actif = survol === null ? null : points[survol];
  const debut = points[0].x,
    fin = points.at(-1)!.x;
  return (
    <div
      className="ec-plot"
      onMouseLeave={() => setSurvol(null)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setSurvol(null);
      }}
    >
      <div className="ec-area" style={{ marginRight: seconde ? 62 : 32 }}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <div key={t} className="ec-grid" style={{ top: t * 100 + '%' }}>
            <span>
              {tick(y.max - t * (y.max - y.min))} {unite}
            </span>
            {seconde && autres.length > 0 && (
              <b>
                {tick(z.max - t * (z.max - z.min))} {seconde}
              </b>
            )}
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {moyenne != null && (
            <path d={'M0 ' + py(moyenne) + ' H100'} stroke="var(--ferme-planning)" strokeDasharray="5 4" />
          )}
          {!axeX && <path d={courbe(false)} stroke="var(--ferme-action)" />}
          {seconde && <path d={courbe(true)} stroke="var(--ferme-attente)" />}
        </svg>
        {points.map((p, i) => {
          const events = {
            onMouseEnter: () => setSurvol(i),
            onFocus: () => setSurvol(i),
            onBlur: () => setSurvol(null),
            'aria-label': p.texte,
          };
          const style = {
            left: px(p.x) + '%',
            top: py(p.y ?? 0) + '%',
            color: p.y !== null && p.y < 0 ? 'var(--ferme-alerte)' : 'var(--ferme-action)',
          };
          return (
            <span key={i}>
              {p.second != null && (
                <button
                  className="ec-dot"
                  {...events}
                  style={{ left: px(p.x) + '%', top: py(p.second, z) + '%', color: 'var(--ferme-attente)' }}
                  onClick={() => setSurvol(i)}
                />
              )}
              {p.y != null &&
                (p.url ? (
                  <Link className="ec-dot" style={style} to={p.url} {...events} />
                ) : (
                  <button className="ec-dot" style={style} {...events} onClick={() => setSurvol(i)} />
                ))}
            </span>
          );
        })}
        {(debut === fin ? [0] : [0, 0.25, 0.5, 0.75, 1]).map((t) => {
          const v = debut + t * (fin - debut);
          return (
            <small key={t} className="ec-tick" style={{ left: px(v) + '%' }}>
              {axeX ? tick(v) : date(v)}
            </small>
          );
        })}
      </div>
      {axeX && <div style={{ textAlign: 'center' }}>{axeX}</div>}
      {moyenne != null && (
        <small className="ec-mean">
          Moyenne de période · {formatNombre(moyenne, 2)} {unite}
        </small>
      )}
      {actif && (
        <div role="tooltip" className="ec-tooltip" style={px(actif.x) > 50 ? { left: 8 } : { right: 8 }}>
          {actif.texte}
        </div>
      )}
    </div>
  );
}
