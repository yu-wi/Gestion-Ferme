import type { ReactNode } from 'react';
import IconeEau, { type NomIconeEau } from '../aquaponie/IconeEau';

const modules = {
  volailles: 'volailles',
  aquaponie: 'aquaponie',
  cultures: 'aquaponie',
  ovins: 'ovins',
  planning: 'planning',
  sauvegardes: 'administration',
  journal: 'administration',
  parametres: 'outils',
} as const;
type Module = (typeof modules)[keyof typeof modules] | 'accueil';

export function moduleDePage(pathname: string): Module {
  const section = pathname.split('/')[1];
  return Object.hasOwn(modules, section) ? modules[section as keyof typeof modules] : 'accueil';
}

// Même grille 24 × 24 et même tracé que les icônes de l'atelier aquaponique.
const traces = {
  mortalite: 'M2 12h5l3-9 4 18 3-9h5',
  livraison: 'M2 17V5h12v12H8M2 17h2m10-9h4l4 5v4h-2m-6 0h2M4 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M16 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  vaccin: 'M15 3l6 6M18 6l-3 3M11 5l8 8M12 6 4 14v6h6l8-8M4 20l-2 2M9 10l2 2M6 13l2 2',
  aliment: 'M5 10h14l-2 10H7zM12 10V6M12 8C8 8 6 6 6 3q6 0 6 5ZM12 8q0-5 6-5 0 5-6 5Z',
  valide: 'M4 12l5 5L20 6',
  accueil: 'M3 10 12 3l9 7v11h-7v-7h-4v7H3z',
  volaille:
    'M17 7c1-3 5-1 4 2l2 2-3 1c0 5-4 7-9 7S3 16 3 12L1 8l6 2c5 3 5-3 10-3ZM17 7c-2-3 0-5 2-3 2-2 4 0 2 3M18 9h.1M9 19v3m5-3v3',
  ovins:
    'M6 9C1 5 1 13 6 13m12-4c5-4 5 4 0 4M6 9a3 3 0 0 1 2-5 5 5 0 0 1 8 0 3 3 0 0 1 2 5c-1 1-3 1-4 0a3 3 0 0 1-4 0c-1 1-3 1-4 0Zm0 1 1 7a5 5 0 0 0 10 0l1-7m-9 3h.1m5.9 0h.1M11 17l1 1 1-1',
  lots: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  vente: 'M3 10l2-7h14l2 7a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM5 13v8h14v-8M10 21v-5h4v5',
  analyse: 'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  historique: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
  archives: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  stock: 'm3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 4l9 5',
  reglages: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
  cuve: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  recolte: 'M2 10h20l-3 11H5zM6 10l4-7m8 7-4-7M9 14v3m6-3v3',
  sauvegarde: 'M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8',
  eclaircies:
    'M6 11a5 5 0 1 1 9-3M10 1v2M2 9h2M4 3l2 2M16 3l-2 2M7 21a4 4 0 1 1 1-8 6 6 0 0 1 11 1 3.5 3.5 0 0 1 0 7Z',
  brume: 'M3 6h13M6 10h15M3 14h15M8 18h13',
  bruine: 'M6 14a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6ZM6 18h.1M12 20h.1M18 18h.1',
  soleil:
    'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  nuage: 'M7 17a5 5 0 1 1 1-10 6 6 0 0 1 11 3 4 4 0 0 1-1 7z',
  pluie: 'M6 14a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6M9 14l-2 5m7-5-3 8m7-5-1 3',
  orage: 'M6 14a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6M13 10l-4 6h6l-4 6',
  taches: 'M3 6l2 2 4-4M3 16l2 2 4-4M12 7h9m-9 10h9',
};
export type PageIconName = keyof typeof traces | NomIconeEau;

export function PageIcon({ name }: { name: PageIconName }) {
  if (!(name in traces)) return <IconeEau nom={name as NomIconeEau} />;
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={traces[name as keyof typeof traces]} />
    </svg>
  );
}

type PageHeaderProps = {
  title: ReactNode;
  subtitle: ReactNode;
  icon: PageIconName;
  module?: Module;
  details?: ReactNode;
  children?: ReactNode;
};

// Le module est hérité de la route. Les enfants sont les commandes de la page.
export default function PageHeader({ title, subtitle, icon, module, details, children }: PageHeaderProps) {
  return (
    <header className="page-header" data-module={module}>
      <div className="page-heading">
        <span className="page-symbol">
          <PageIcon name={icon} />
        </span>
        <div className="page-copy">
          <h1>{title}</h1>
          <p>{subtitle}</p>
          {details && <div className="page-details">{details}</div>}
        </div>
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}
