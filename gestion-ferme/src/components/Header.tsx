import { House } from "lucide-react";
import { PageIcon, type PageIconName } from "./PageHeader";
import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import type { FC } from "react";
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
  icon: PageIconName;
  end?: boolean;
};

const general: NavigationItem[] = [
  { to: "/", label: "Accueil", icon: "accueil", end: true },
  { to: "/planning", label: "Planning", icon: "calendrier" },
  { to: "/sauvegardes", label: "Sauvegardes", icon: "sauvegarde" },
  { to: "/parametres", label: "Paramètres", icon: "reglages" },
  { to: "/journal", label: "Journal des modifications", icon: "historique" },
];
const production: NavigationItem[] = [
  { to: "/volailles", label: "Volailles", icon: "volaille" },
  { to: "/aquaponie", label: "Aquaponie", icon: "poisson" },
  { to: "/ovins", label: "Ovins", icon: "ovins" },
  { to: "/cultures", label: "Cultures", icon: "plante" },
];

function useMedia(query: string) {
  const [matches, setMatches] = useState(
    () => window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function lirePreference(key: string) {
  try {
    return localStorage.getItem(key) === "expanded";
  } catch {
    return false;
  }
}

const Header: FC<HeaderProps> = ({ userEmail, userRole }) => {
  const location = useLocation();
  const isMobile = useMedia("(max-width: 760px)");
  const tablet = useMedia("(max-width: 1024px)");
  const key = tablet ? "ferme.sidebar.tablet" : "ferme.sidebar.desktop";
  const [preferences, setPreferences] = useState(() => ({
    "ferme.sidebar.tablet": lirePreference("ferme.sidebar.tablet"),
    "ferme.sidebar.desktop": lirePreference("ferme.sidebar.desktop"),
  }));
  const compact = !isMobile && !preferences[key];
  const sidebarRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tip, setTip] = useState<{ text: string; top: number } | null>(null);
  const hideTip = () => setTip(null);
  const fermerMenu = () => {
    setMenuOpen(false);
    hideTip();
  };
  useBodyScrollLock(menuOpen && isMobile);
  useEffect(() => {
    fermerMenu();
  }, [location.key, isMobile, tablet]);
  const toggle = () => {
    hideTip();
    setPreferences((prev) => ({ ...prev, [key]: compact }));
    try {
      localStorage.setItem(key, compact ? "expanded" : "compact");
    } catch {
      /* La préférence reste en mémoire pour la session. */
    }
  };
  const tooltip = (text: string) => ({
    "aria-label": text,
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) =>
      showTip(e.currentTarget, text),
    onMouseLeave: hideTip,
    onFocus: (e: React.FocusEvent<HTMLElement>) =>
      showTip(e.currentTarget, text),
    onBlur: hideTip,
  });
  function showTip(el: HTMLElement, text: string) {
    if (!compact) return;
    const rect = el.getBoundingClientRect();
    setTip({
      text,
      top: Math.max(
        28,
        Math.min(window.innerHeight - 28, rect.top + rect.height / 2),
      ),
    });
  }
  const role = userRole === "admin" ? "Administrateur" : "Utilisateur";
  const avatar = userEmail.slice(0, 1).toUpperCase() || "U";

  useEffect(() => {
    if (!menuOpen || !isMobile) return;
    const precedent = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled])",
        ) || [],
      );
    focusables()[0]?.focus();
    const clavier = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
      if (event.key === "Tab") {
        const elements = focusables(),
          premier = elements[0],
          dernier = elements.at(-1);
        if (event.shiftKey && document.activeElement === premier) {
          event.preventDefault();
          dernier?.focus();
        } else if (!event.shiftKey && document.activeElement === dernier) {
          event.preventDefault();
          premier?.focus();
        }
      }
    };
    window.addEventListener("keydown", clavier);
    return () => {
      window.removeEventListener("keydown", clavier);
      precedent?.focus();
    };
  }, [menuOpen, isMobile]);

  const liens = (items: NavigationItem[]) =>
    items.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={fermerMenu}
        {...tooltip(item.label)}
        className={({ isActive }) =>
          `app-nav-link${isActive ? " app-nav-link-active" : ""}`
        }
      >
        <span className="app-nav-icon">
          <PageIcon name={item.icon} />
        </span>
        {!compact && <span>{item.label}</span>}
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
        {isMobile && (
          <NavLink
            to="/"
            end
            aria-label="Accueil"
            className="app-mobile-home"
            onClick={fermerMenu}
          >
            <House size={24} aria-hidden="true" />
          </NavLink>
        )}
      </div>

      {menuOpen && (
        <button
          type="button"
          className="app-sidebar-overlay"
          onClick={fermerMenu}
          aria-label="Fermer le menu"
        />
      )}

      <aside
        ref={sidebarRef}
        id="app-mobile-navigation"
        role={isMobile ? "dialog" : undefined}
        aria-modal={isMobile && menuOpen ? true : undefined}
        aria-label="Menu de La Ferme de Bernard"
        inert={isMobile && !menuOpen}
        aria-hidden={isMobile && !menuOpen ? true : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") hideTip();
        }}
        className={`app-sidebar${menuOpen ? " app-sidebar-open" : ""}${compact ? " is-compact" : ""}`}
      >
        {isMobile && (
          <button
            type="button"
            className="app-sidebar-close"
            aria-label="Fermer le menu"
            onClick={fermerMenu}
          >
            <ActionIcon name="close" />
          </button>
        )}
        <div className="app-brand">
          <div className="app-brand-mark">
            <img src={chickenLogo} alt={compact ? "La Ferme de Bernard" : ""} />
          </div>
          {!compact && (
            <div className="app-brand-copy">
              <div className="app-brand-name">
                La Ferme
                <br />
                de Bernard
              </div>
              <div className="app-brand-subtitle">Gestion agricole</div>
            </div>
          )}
          {!isMobile && (
            <button
              type="button"
              className="sidebar-switch"
              aria-expanded={!compact}
              aria-controls="app-navigation"
              {...tooltip(compact ? "Développer le menu" : "Rétracter le menu")}
              onClick={toggle}
            >
              <ActionIcon name={compact ? "panelOpen" : "panelClose"} />
            </button>
          )}
        </div>
        <nav
          id="app-navigation"
          className="app-navigation"
          aria-label="Navigation principale"
          onScroll={hideTip}
        >
          {liens(
            general.filter(
              (item) => item.to !== "/journal" || userRole === "admin",
            ),
          )}
          <div className="app-nav-section">{!compact && "Production"}</div>
          {liens(production)}
        </nav>
        <div className="app-user-panel">
          {compact ? (
            <button
              type="button"
              className="app-user-avatar"
              {...tooltip(`${userEmail || "Utilisateur"} · ${role}`)}
              onClick={() => {
                toggle();
                sidebarRef.current
                  ?.querySelector<HTMLButtonElement>(".sidebar-switch")
                  ?.focus();
              }}
            >
              {avatar}
            </button>
          ) : (
            <>
              <div className="app-user-avatar">{avatar}</div>
              <div className="app-user-copy">
                <strong>{userEmail || "Utilisateur"}</strong>
                <span>{role}</span>
              </div>
            </>
          )}
          <button
            type="button"
            className="app-logout-button"
            onClick={() => supabase.auth.signOut()}
            {...tooltip("Déconnexion")}
            title={compact ? undefined : "Déconnexion"}
          >
            <ActionIcon name="logout" />
          </button>
        </div>
        {compact && tip && (
          <span role="tooltip" className="sidebar-tip" style={{ top: tip.top }}>
            {tip.text}
          </span>
        )}
      </aside>
    </>
  );
};
export default Header;
