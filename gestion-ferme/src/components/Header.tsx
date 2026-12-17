import { PageIcon } from './PageHeader';
import {ongletsAquaponie,ongletAquaponie} from '../aquaponie/navigationAquaponie';
import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import type { FC, ReactNode } from "react";
import chickenLogo from "../assets/chicken.svg";
import { supabase } from "../supabaseClient";
import useBodyScrollLock from "./useBodyScrollLock";
import { ActionIcon } from "./ActionButton";
import type { UserRole } from "../auth/userProfile";

type HeaderProps = {
  userEmail: string;
  userRole?: UserRole;
};

type NavigationItem = {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
};

const production: NavigationItem[] = [
  { to: "/cultures", label: "Cultures", icon: <PageIcon name="plante" /> },
  { to: "/ovins", label: "Ovins", icon: <PageIcon name="ovins" /> },
];

const estDansProductionVolailles = (pathname: string) =>
  pathname === "/volailles" ||
  pathname.startsWith("/volailles/sica") ||
  pathname.startsWith("/volailles/vente-directe") ||
  pathname.startsWith("/volailles/alimentation") ||
  pathname.startsWith("/volailles/saisie-quotidienne") ||
  pathname.startsWith("/volailles/historique") ||
  pathname.startsWith("/volailles/analyse") ||
  pathname.startsWith("/volailles/inventaire") ||
  pathname.startsWith("/volailles/archives");

const Header: FC<HeaderProps> = ({ userEmail, userRole }) => {
  const location = useLocation();
  const dansAquaponie=location.pathname==='/aquaponie';
  const [aquaponieOpen,setAquaponieOpen]=useState(dansAquaponie);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 1024px)').matches);
  const sidebarRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [volaillesOpen, setVolaillesOpen] = useState(
    estDansProductionVolailles(location.pathname)
  );

  useBodyScrollLock(menuOpen && isMobile);
  useEffect(()=>{if(location.pathname==='/aquaponie')setAquaponieOpen(true);},[location.pathname,location.search]);

  const fermerMenu = () => setMenuOpen(false);

  useEffect(() => {
    if (estDansProductionVolailles(location.pathname)) {
      setVolaillesOpen(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1024px)');
    const changer = () => { setIsMobile(media.matches); if (!media.matches) setMenuOpen(false); };
    media.addEventListener('change', changer);
    return () => media.removeEventListener('change', changer);
  }, []);

  useEffect(() => {
    if (!menuOpen || !isMobile) return;
    const precedent = document.activeElement as HTMLElement | null;
    const focusables = () => Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') || []);
    focusables()[0]?.focus();
    const clavier = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
      if (event.key === 'Tab') {
        const elements = focusables(), premier = elements[0], dernier = elements.at(-1);
        if (event.shiftKey && document.activeElement === premier) { event.preventDefault(); dernier?.focus(); }
        else if (!event.shiftKey && document.activeElement === dernier) { event.preventDefault(); premier?.focus(); }
      }
    };
    window.addEventListener('keydown', clavier);
    return () => { window.removeEventListener('keydown', clavier); precedent?.focus(); };
  }, [menuOpen, isMobile]);

  const liens = (items: NavigationItem[]) =>
    items.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={fermerMenu}
        className={({ isActive }) =>
          `app-nav-link${isActive ? " app-nav-link-active" : ""}`
        }
      >
        <span className="app-nav-icon">{item.icon}</span>
        <span>{item.label}</span>
      </NavLink>
    ));

  return (
    <>
      <div className="app-mobile-header">
        <button
          type="button"
          className="app-menu-button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
          aria-expanded={menuOpen}
          aria-controls="app-mobile-navigation"
        >
          <ActionIcon name={menuOpen ? "close" : "menu"} />
        </button>
        <div>
          <div className="app-mobile-brand">La Ferme de Bernard</div>
          <div className="app-mobile-subtitle">Gestion agricole</div>
        </div>
      </div>

      {menuOpen && (
        <button
          type="button"
          className="app-sidebar-overlay"
          onClick={fermerMenu}
          aria-label="Fermer le menu"
        />
      )}

      <aside ref={sidebarRef} id="app-mobile-navigation" inert={isMobile && !menuOpen} aria-hidden={isMobile && !menuOpen ? true : undefined} className={`app-sidebar${menuOpen ? " app-sidebar-open" : ""}`}>
        <button type="button" className="app-sidebar-close" aria-label="Fermer le menu" onClick={fermerMenu}><ActionIcon name="close" /></button>
        <div className="app-brand">
          <div className="app-brand-mark">
            <img src={chickenLogo} alt="" />
          </div>
          <div>
            <div className="app-brand-name">La Ferme<br />de Bernard</div>
            <div className="app-brand-subtitle">Gestion agricole</div>
          </div>
        </div>

        <nav className="app-navigation" aria-label="Navigation principale">
          <NavLink
            to="/"
            end
            onClick={fermerMenu}
            className={({ isActive }) =>
              `app-nav-link${isActive ? " app-nav-link-active" : ""}`
            }
          >
            <span className="app-nav-icon"><PageIcon name="accueil" /></span>
            <span>Accueil</span>
          </NavLink>

          <NavLink
            to="/planning"
            onClick={fermerMenu}
            className={({ isActive }) =>
              `app-nav-link${isActive ? " app-nav-link-active" : ""}`
            }
          >
            <span className="app-nav-icon"><PageIcon name="calendrier" /></span>
            <span>Planning</span>
          </NavLink>

          <NavLink
            to="/sauvegardes"
            onClick={fermerMenu}
            className={({ isActive }) =>
              `app-nav-link${isActive ? " app-nav-link-active" : ""}`
            }
          >
            <span className="app-nav-icon"><PageIcon name="sauvegarde" /></span>
            <span>Sauvegardes</span>
          </NavLink>

          <NavLink
            to="/parametres"
            onClick={fermerMenu}
            className={({ isActive }) =>
              `app-nav-link${isActive ? " app-nav-link-active" : ""}`
            }
          >
            <span className="app-nav-icon"><PageIcon name="reglages" /></span>
            <span>Paramètres</span>
          </NavLink>

          {userRole === "admin" && <NavLink to="/journal" onClick={fermerMenu} className={({isActive}) => `app-nav-link${isActive ? " app-nav-link-active" : ""}`}><span className="app-nav-icon"><PageIcon name="historique" /></span><span>Journal des modifications</span></NavLink>}
          <div className="app-nav-section">Production</div>
          <div className="app-nav-group">
            <div
              className={`app-nav-group-row${
                estDansProductionVolailles(location.pathname)
                  ? " app-nav-group-active"
                  : ""
              }`}
            >
              <NavLink
                to="/volailles"
                end
                onClick={fermerMenu}
                className="app-nav-parent-link"
              >
                <span className="app-nav-icon">
                  <PageIcon name="volaille" />
                </span>
                <span>Volailles</span>
              </NavLink>
              <button
                type="button"
                className="app-nav-toggle"
                onClick={() => setVolaillesOpen((open) => !open)}
                aria-label={
                  volaillesOpen
                    ? "Replier le menu Volailles"
                    : "Déplier le menu Volailles"
                }
                aria-expanded={volaillesOpen}
              >
                <PageIcon name="chevron" />
              </button>
            </div>

            {volaillesOpen && (
              <div className="app-nav-submenu">
                <NavLink
                  to="/volailles"
                  end
                  onClick={fermerMenu}
                  className={({ isActive }) =>
                    `app-nav-sublink${isActive ? " app-nav-sublink-active" : ""}`
                  }
                >
                  <span aria-hidden="true" className="nav-dot" />
                  Résumé
                </NavLink>
                <NavLink to="/volailles/saisie-quotidienne" onClick={fermerMenu} className={({ isActive }) => `app-nav-sublink${isActive ? " app-nav-sublink-active" : ""}`}><span aria-hidden="true" className="nav-dot" />Saisie quotidienne</NavLink>
                <NavLink
                  to="/volailles/alimentation"
                  onClick={fermerMenu}
                  className={({ isActive }) =>
                    `app-nav-sublink${isActive ? " app-nav-sublink-active" : ""}`
                  }
                >
                  <span aria-hidden="true" className="nav-dot" />
                  Alimentation
                </NavLink>
                <NavLink
                  to="/volailles/sica"
                  onClick={fermerMenu}
                  className={({ isActive }) =>
                    `app-nav-sublink${isActive || location.pathname.startsWith("/volailles/historique") ? " app-nav-sublink-active" : ""}`
                  }
                >
                  <span aria-hidden="true" className="nav-dot" />
                  Lots SICA Madras
                </NavLink>

                <NavLink
                  to="/volailles/vente-directe"
                  onClick={fermerMenu}
                  className={({ isActive }) =>
                    `app-nav-sublink${isActive ? " app-nav-sublink-active" : ""}`
                  }
                >
                  <span aria-hidden="true" className="nav-dot" />
                  Vente directe
                </NavLink>

                <NavLink
                  to="/volailles/analyse"
                  onClick={fermerMenu}
                  className={({ isActive }) =>
                    `app-nav-sublink${isActive ? " app-nav-sublink-active" : ""}`
                  }
                >
                  <span aria-hidden="true" className="nav-dot" />
                  Analyse
                </NavLink>

                <NavLink
                  to="/volailles/inventaire"
                  onClick={fermerMenu}
                  className={({ isActive }) =>
                    `app-nav-sublink${isActive ? " app-nav-sublink-active" : ""}`
                  }
                >
                  <span aria-hidden="true" className="nav-dot" />
                  Inventaire
                </NavLink>

                <NavLink
                  to="/volailles/archives"
                  onClick={fermerMenu}
                  className={({ isActive }) =>
                    `app-nav-sublink${isActive ? " app-nav-sublink-active" : ""}`
                  }
                >
                  <span aria-hidden="true" className="nav-dot" />
                  Archives
                </NavLink>
              </div>
            )}
          </div>
          <div className="app-nav-group">
            <div className={`app-nav-group-row${dansAquaponie?' app-nav-group-active':''}`}>
              <NavLink to="/aquaponie" onClick={fermerMenu} className="app-nav-parent-link"><span className="app-nav-icon"><PageIcon name="poisson" /></span><span>Aquaponie</span></NavLink>
              <button type="button" className="app-nav-toggle" onClick={()=>setAquaponieOpen(o=>!o)} aria-label={aquaponieOpen?'Replier le menu Aquaponie':'Déplier le menu Aquaponie'} aria-expanded={aquaponieOpen} aria-controls="aquaponie-sidebar-submenu"><PageIcon name="chevron" /></button>
            </div>
            {aquaponieOpen&&<div className="app-nav-submenu" id="aquaponie-sidebar-submenu">{ongletsAquaponie.map(o=>{const actif=dansAquaponie&&ongletAquaponie(location.search)===o.id;return <NavLink key={o.id} to={o.id==='resume'?'/aquaponie':`/aquaponie?onglet=${o.id}`} onClick={fermerMenu} aria-current={actif?'page':false} className={`app-nav-sublink${actif?' app-nav-sublink-active':''}`}><span aria-hidden="true" className="nav-dot" />{o.label}</NavLink>;})}</div>}
          </div>
          {liens(production)}
        </nav>

        <div className="app-user-panel">
          <div className="app-user-avatar">
            {userEmail.slice(0, 1).toUpperCase() || "U"}
          </div>
          <div className="app-user-copy">
            <strong>{userEmail || "Utilisateur"}</strong>
            <span>{userRole === "admin" ? "Administrateur" : "Utilisateur"}</span>
          </div>
          <button
            type="button"
            className="app-logout-button"
            onClick={() => supabase.auth.signOut()}
            title="Déconnexion"
          >
            ↪
          </button>
        </div>
      </aside>
    </>
  );
};

export default Header;
