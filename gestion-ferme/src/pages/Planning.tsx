import PageHeader, { PageIcon } from '../components/PageHeader';
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ActionButton } from "../components/ActionButton";
import toast from "react-hot-toast";
import ModalCloseButton from "../components/ModalCloseButton";
import { supabase } from "../supabaseClient";
import { formatNombre } from "../outils/formatNombre";

type ManualEvent = {
  id: string;
  title: string | null;
  start: string | null;
  end: string | null;
  category: string | null;
};

type SicaLot = {
  id: string;
  nom: string;
  batiment: string | null;
  date_arrivee: string | null;
  is_active: boolean;
};

type DirectLot = {
  id: string;
  name: string;
  species: "poulet" | "pintade";
  location: string | null;
  arrival_date: string | null;
  status: string;
};

type PlanningEventType =
  | "reception"
  | "vaccination"
  | "livraison"
  | "alerte"
  | "soin"
  | "analyse"
  | "manuel";

type PlanningTone = "green" | "violet" | "blue" | "orange" | "red" | "neutral";

type PlanningEvent = {
  id: string;
  title: string;
  detail: string;
  date: Date;
  iso: string;
  type: PlanningEventType;
  tone: PlanningTone;
  icon: string;
  source: "automatique" | "manuel";
  to?: string;
  lotId?: string;
  ruleKey?: string;
  editableDelivery?: boolean;
  deliveryScheduleId?: string;
};

type TrackingRule = {
  key: string;
  title: string;
  offset: number;
  type: PlanningEventType;
  tone: PlanningTone;
  icon: string;
};

type SicaDeliverySchedule = {
  id: string;
  lot_id: string;
  delivery_date: string;
};

type PoultrySettings = {
  sica_analysis_day: number;
  sica_delivery_day: number;
  direct_poulet_ready_day: number;
  direct_pintade_ready_day: number;
};

export const DEFAULT_POULTRY_SETTINGS: PoultrySettings = {
  sica_analysis_day: 46,
  sica_delivery_day: 70,
  direct_poulet_ready_day: 70,
  direct_pintade_ready_day: 90,
};

const MONTH_LABEL_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  month: "long",
  year: "numeric",
});

const DATE_LABEL_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const WEEK_DAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

const POULTRY_TRACKING_RULES: TrackingRule[] = [
  { key: "reception", title: "Réception", offset: 0, type: "reception", tone: "green", icon: "▣" },
  { key: "hydrostart-1", title: "Hydrostart", offset: 0, type: "soin", tone: "blue", icon: "💧" },
  { key: "hydrostart-2", title: "Hydrostart", offset: 1, type: "soin", tone: "blue", icon: "💧" },
  { key: "hydrostart-3", title: "Hydrostart", offset: 2, type: "soin", tone: "blue", icon: "💧" },
  { key: "ronaxan", title: "Ronaxan", offset: 5, type: "soin", tone: "blue", icon: "✚" },
  { key: "vaccins-gumboro", title: "Vaccins Gumboro - AVINEW - Nobilis", offset: 14, type: "vaccination", tone: "violet", icon: "💉" },
  { key: "rappel-vaccins", title: "Rappel vaccins", offset: 21, type: "vaccination", tone: "violet", icon: "💉" },
  { key: "analyse", title: "Analyse sanitaire", offset: 46, type: "analyse", tone: "orange", icon: "⌕" },
  { key: "livraison", title: "Livraison prévue", offset: 70, type: "livraison", tone: "blue", icon: "🚚" },
];

const DIRECT_POULET_RULES: TrackingRule[] = [
  { key: "reception", title: "Réception", offset: 0, type: "reception", tone: "green", icon: "▣" },
  { key: "hydrostart-1", title: "Hydrostart", offset: 0, type: "soin", tone: "blue", icon: "💧" },
  { key: "hydrostart-2", title: "Hydrostart", offset: 1, type: "soin", tone: "blue", icon: "💧" },
  { key: "hydrostart-3", title: "Hydrostart", offset: 2, type: "soin", tone: "blue", icon: "💧" },
  { key: "ronaxan", title: "Ronaxan", offset: 5, type: "soin", tone: "blue", icon: "✚" },
  { key: "pret-vente", title: "Lot prêt à vendre", offset: 70, type: "livraison", tone: "blue", icon: "🚚" },
];

const DIRECT_PINTADE_RULES: TrackingRule[] = [
  { key: "reception", title: "Réception", offset: 0, type: "reception", tone: "green", icon: "▣" },
  { key: "hydrostart-1", title: "Hydrostart", offset: 0, type: "soin", tone: "blue", icon: "💧" },
  { key: "hydrostart-2", title: "Hydrostart", offset: 1, type: "soin", tone: "blue", icon: "💧" },
  { key: "hydrostart-3", title: "Hydrostart", offset: 2, type: "soin", tone: "blue", icon: "💧" },
  { key: "ronaxan", title: "Ronaxan", offset: 5, type: "soin", tone: "blue", icon: "✚" },
  { key: "pret-vente", title: "Lot prêt à vendre", offset: 90, type: "livraison", tone: "blue", icon: "🚚" },
];

function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function addDays(isoDate: string, offset: number) {
  const date = new Date(`${isoDate}T00:00:00`);
  date.setDate(date.getDate() + offset);
  return date;
}

function toIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readIsoDate(value: string | null | undefined) {
  if (!value) return null;
  const iso = value.slice(0, 10);
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysBetween(from: Date, to: Date) {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86400000);
}

function sameMonth(date: Date, month: Date) {
  return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
}

function buildCalendarDays(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const startOffset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - startOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function getIsoWeek(date: Date) {
  const current = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNumber = current.getUTCDay() || 7;
  current.setUTCDate(current.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(current.getUTCFullYear(), 0, 1));
  return Math.ceil(((current.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function relativeLabel(eventDate: Date, today: Date) {
  const days = daysBetween(today, eventDate);
  if (days < 0) return "En retard";
  if (days === 0) return "Aujourd'hui";
  if (days === 1) return "Demain";
  return `Dans ${days} jours`;
}

function eventTypeLabel(type: PlanningEventType) {
  if (type === "reception") return "Réceptions";
  if (type === "vaccination") return "Vaccinations";
  if (type === "livraison") return "Livraisons";
  if (type === "analyse") return "Analyses";
  if (type === "soin") return "Soins";
  if (type === "alerte") return "Alertes";
  return "Autres";
}

function manualEventMeta(category: string | null | undefined): Pick<PlanningEvent, "type" | "tone" | "icon"> {
  if (category === "volailles") return { type: "manuel", tone: "green", icon: "□" };
  if (category === "alimentation") return { type: "livraison", tone: "blue", icon: "🚚" };
  if (category === "sanitaire") return { type: "alerte", tone: "red", icon: "!" };
  return { type: "manuel", tone: "neutral", icon: "•" };
}

export default function Planning() {
  const [manualEvents, setManualEvents] = useState<ManualEvent[]>([]);
  const [sicaLots, setSicaLots] = useState<SicaLot[]>([]);
  const [directLots, setDirectLots] = useState<DirectLot[]>([]);
  const [deliverySchedules, setDeliverySchedules] = useState<SicaDeliverySchedule[]>([]);
  const [poultrySettings, setPoultrySettings] = useState<PoultrySettings>(DEFAULT_POULTRY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<PlanningEventType | "all" | "autres">("all");
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<PlanningEvent | null>(null);
  const [deliveryDateEdit, setDeliveryDateEdit] = useState("");
  const [saving, setSaving] = useState(false);
  const [newEvent, setNewEvent] = useState({
    title: "",
    date: toIsoDate(new Date()),
    category: "volailles",
  });

  useEffect(() => {
    const loadPlanning = async () => {
      setLoading(true);
      const [eventsResult, sicaResult, directResult, schedulesResult, settingsResult] = await Promise.all([
        supabase.from("evenements").select("id, title, start, end, category"),
        supabase
          .from("lots_volailles")
          .select("id, nom, batiment, date_arrivee, is_active")
          .eq("is_active", true)
          .order("date_arrivee", { ascending: false }),
        supabase
          .from("direct_sale_lots")
          .select("id, name, species, location, arrival_date, status")
          .neq("status", "termine")
          .order("arrival_date", { ascending: false }),
        supabase
          .from("sica_delivery_schedule")
          .select("id, lot_id, delivery_date")
          .order("delivery_date", { ascending: true }),
        supabase
          .from("app_settings")
          .select("key, value")
          .eq("category", "volailles"),
      ]);

      if (eventsResult.error) console.error("Erreur planning :", eventsResult.error);
      if (sicaResult.error) console.error("Erreur lots SICA :", sicaResult.error);
      if (directResult.error && directResult.error.code !== "42P01") {
        console.error("Erreur lots vente directe :", directResult.error);
      }
      if (schedulesResult.error && schedulesResult.error.code !== "42P01" && schedulesResult.error.code !== "PGRST205") {
        console.error("Erreur dates livraison SICA :", schedulesResult.error);
      }
      if (settingsResult.error && settingsResult.error.code !== "42P01" && settingsResult.error.code !== "PGRST205") {
        console.error("Erreur paramètres volailles :", settingsResult.error);
      }

      setManualEvents((eventsResult.data || []) as ManualEvent[]);
      setSicaLots((sicaResult.data || []) as SicaLot[]);
      setDirectLots((directResult.data || []) as DirectLot[]);
      setDeliverySchedules((schedulesResult.data || []) as SicaDeliverySchedule[]);
      if (!settingsResult.error) {
        const nextSettings = { ...DEFAULT_POULTRY_SETTINGS };
        (settingsResult.data || []).forEach((setting) => {
          const key = String(setting.key || "") as keyof PoultrySettings;
          const value = Number(setting.value);
          if (key in nextSettings && Number.isFinite(value)) nextSettings[key] = value;
        });
        setPoultrySettings(nextSettings);
      }
      setLoading(false);
    };

    loadPlanning();
  }, []);

  useEffect(() => {
    if (selectedEvent?.editableDelivery) {
      setDeliveryDateEdit(toIsoDate(selectedEvent.date));
    } else {
      setDeliveryDateEdit("");
    }
  }, [selectedEvent]);

  const allEvents = useMemo<PlanningEvent[]>(() => {
    return construirePlanning(manualEvents, sicaLots, directLots, deliverySchedules, poultrySettings);
  }, [deliverySchedules, directLots, manualEvents, poultrySettings, sicaLots]);

  const saveSicaDeliveryDate = async () => {
    if (!selectedEvent?.editableDelivery || !selectedEvent.lotId || !deliveryDateEdit) {
      toast.error("Choisis une date de livraison.");
      return;
    }

    setSaving(true);
    const existing = deliverySchedules.find((item) => item.lot_id === selectedEvent.lotId);
    const payload = {
      lot_id: selectedEvent.lotId,
      delivery_date: deliveryDateEdit,
    };
    const request = existing
      ? supabase.from("sica_delivery_schedule").update(payload).eq("id", existing.id).select("id, lot_id, delivery_date").single()
      : supabase.from("sica_delivery_schedule").insert(payload).select("id, lot_id, delivery_date").single();
    const { data, error } = await request;
    setSaving(false);

    if (error) {
      console.error("Erreur date livraison SICA :", error);
      toast.error("La date de livraison n'a pas pu être enregistrée.");
      return;
    }

    const saved = data as SicaDeliverySchedule;
    setDeliverySchedules((current) =>
      existing
        ? current.map((item) => item.id === existing.id ? saved : item)
        : [saved, ...current]
    );
    const nextDate = readIsoDate(saved.delivery_date) || selectedEvent.date;
    setSelectedEvent((current) =>
      current
        ? {
            ...current,
            date: nextDate,
            iso: toIsoDate(nextDate),
            detail: current.detail.includes("·")
              ? `${DATE_LABEL_FORMAT.format(nextDate)} · ${current.detail.split("·").slice(1).join("·").trim()}`
              : DATE_LABEL_FORMAT.format(nextDate),
            deliveryScheduleId: saved.id,
          }
        : current
    );
    toast.success("Date de livraison mise à jour.");
  };

  const filteredEvents = useMemo(() => {
    if (filter === "all") return allEvents;
    if (filter === "autres") {
      return allEvents.filter((event) =>
        ["alerte", "soin", "analyse", "manuel"].includes(event.type)
      );
    }
    return allEvents.filter((event) => event.type === filter);
  }, [allEvents, filter]);

  const today = useMemo(() => startOfDay(new Date()), []);
  const monthEvents = useMemo(
    () => filteredEvents.filter((event) => sameMonth(event.date, currentMonth)),
    [currentMonth, filteredEvents]
  );
  const calendarDays = useMemo(() => buildCalendarDays(currentMonth), [currentMonth]);
  const upcomingEvents = useMemo(
    () =>
      filteredEvents
        .filter((event) => daysBetween(today, event.date) >= 0)
        .slice(0, 8),
    [filteredEvents, today]
  );

  const reminders = useMemo(
    () =>
      allEvents
        .filter((event) => {
          const diff = daysBetween(today, event.date);
          return diff >= 0 && diff <= 31 && event.type !== "reception";
        })
        .slice(0, 3),
    [allEvents, today]
  );

  const stats = useMemo(() => {
    const currentMonthEvents = allEvents.filter((event) => sameMonth(event.date, currentMonth));
    return {
      receptions: currentMonthEvents.filter((event) => event.type === "reception").length,
      vaccinations: currentMonthEvents.filter((event) => event.type === "vaccination").length,
      livraisons: currentMonthEvents.filter((event) => event.type === "livraison").length,
      alertes: allEvents.filter((event) => {
        const diff = daysBetween(today, event.date);
        return diff >= 0 && diff <= 7 && ["alerte", "analyse"].includes(event.type);
      }).length,
    };
  }, [allEvents, currentMonth, today]);

  const saveManualEvent = async () => {
    if (!newEvent.title.trim()) {
      toast.error("Ajoute un titre pour l'événement.");
      return;
    }

    setSaving(true);
    const payload = {
      id: crypto.randomUUID(),
      title: newEvent.title.trim(),
      start: `${newEvent.date}T09:00:00`,
      end: `${newEvent.date}T09:00:00`,
      category: newEvent.category,
    };
    const { error } = await supabase.from("evenements").insert(payload);
    setSaving(false);

    if (error) {
      console.error("Erreur ajout événement :", error);
      toast.error("L'événement n'a pas pu être enregistré.");
      return;
    }

    setManualEvents((current) => [payload, ...current]);
    setNewEvent({ title: "", date: toIsoDate(new Date()), category: "volailles" });
    setModalOpen(false);
    toast.success("Événement ajouté au planning.");
  };

  if (loading) {
    return <div className="dashboard-loading">Chargement du planning...</div>;
  }

  return (
    <div className="planning-page">
      <PageHeader
        icon="calendrier"
        title="Planning de l'exploitation"
        subtitle="Visualisez et gérez tous les événements à venir."
      >
        <ActionButton
          icon="add"
          label="Ajouter un événement"
          className="planning-add-button"
          onClick={() => setModalOpen(true)}
        />
      </PageHeader>

      <section className="planning-kpis">
        <PlanningKpi icon="▣" label="Réceptions" value={stats.receptions} detail="Ce mois-ci" tone="green" />
        <PlanningKpi icon="💉" label="Vaccinations" value={stats.vaccinations} detail="Ce mois-ci" tone="violet" />
        <PlanningKpi icon="🚚" label="Livraisons" value={stats.livraisons} detail="Ce mois-ci" tone="blue" />
        <PlanningKpi icon="!" label="Alertes" value={stats.alertes} detail="À traiter" tone="red" />
      </section>

      <section className="planning-toolbar">
        <div className="planning-month-nav">
          <button
            type="button"
            aria-label="Mois précédent"
            onClick={() => setCurrentMonth((month) => new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            ‹
          </button>
          <h2>{MONTH_LABEL_FORMAT.format(currentMonth)}</h2>
          <button
            type="button"
            aria-label="Mois suivant"
            onClick={() => setCurrentMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            ›
          </button>
        </div>
        <div className="planning-filter-tabs" aria-label="Filtrer le planning">
          <button type="button" className={filter === "all" ? "planning-filter-active" : ""} onClick={() => setFilter("all")}>
            ▦ Tous les événements
          </button>
          <button type="button" className={filter === "reception" ? "planning-filter-active" : ""} onClick={() => setFilter("reception")}>
            ▣ Réceptions
          </button>
          <button type="button" className={filter === "vaccination" ? "planning-filter-active" : ""} onClick={() => setFilter("vaccination")}>
            💉 Vaccinations
          </button>
          <button type="button" className={filter === "livraison" ? "planning-filter-active" : ""} onClick={() => setFilter("livraison")}>
            🚚 Livraisons
          </button>
          <button type="button" className={filter === "autres" ? "planning-filter-active" : ""} onClick={() => setFilter("autres")}>
            Autres
          </button>
        </div>
      </section>

      <section className="planning-main-grid">
        <article className="planning-calendar-card">
          <p className="mobile-scroll-hint">Faites glisser le calendrier pour voir toute la semaine.</p>
          <div className="planning-calendar-grid">
            <div className="planning-calendar-weekday planning-calendar-week-label">Sem.</div>
            {WEEK_DAYS.map((day) => (
              <div key={day} className="planning-calendar-weekday">{day}</div>
            ))}
            {calendarDays.map((day, index) => {
              const iso = toIsoDate(day);
              const dayEvents = monthEvents.filter((event) => event.iso === iso);
              return (
                <Fragment key={`day-${iso}`}>
                  {index % 7 === 0 && (
                    <div key={`week-${iso}`} className="planning-calendar-week-number">
                      S{getIsoWeek(day)}
                    </div>
                  )}
                  <div
                    key={iso}
                    className={[
                      "planning-calendar-day",
                      sameMonth(day, currentMonth) ? "" : "planning-calendar-day-muted",
                      iso === toIsoDate(today) ? "planning-calendar-day-today" : "",
                    ].filter(Boolean).join(" ")}
                  >
                    <span>{day.getDate()}</span>
                    <div className="planning-calendar-events">
                      {dayEvents.slice(0, 2).map((event) => (
                        <PlanningEventChip
                          key={event.id}
                          event={event}
                          onOpen={() => setSelectedEvent(event)}
                        />
                      ))}
                      {dayEvents.length > 2 && (
                        <small className="planning-calendar-more">+{dayEvents.length - 2}</small>
                      )}
                    </div>
                  </div>
                </Fragment>
              );
            })}
          </div>
        </article>

        <aside className="planning-upcoming-card">
          <div className="planning-panel-heading">
            <span><PageIcon name="calendrier" /></span>
            <div>
              <h2>Prochains événements</h2>
              <p>{formatNombre(upcomingEvents.length)} événement(s) à venir</p>
            </div>
          </div>
          <div className="planning-upcoming-list">
            {upcomingEvents.length === 0 ? (
              <p className="planning-empty">Aucun événement à venir avec le filtre sélectionné.</p>
            ) : (
              upcomingEvents.map((event) => (
                <PlanningUpcomingItem
                  key={event.id}
                  event={event}
                  today={today}
                  onOpen={() => setSelectedEvent(event)}
                />
              ))
            )}
          </div>
          <Link to="/volailles" className="planning-panel-link">
            Voir le résumé volailles <span>→</span>
          </Link>
        </aside>
      </section>

      <section className="planning-reminders-card">
        <div className="planning-panel-heading">
          <span><PageIcon name="releve" /></span>
          <div>
            <h2>Rappels à venir</h2>
            <p>Les échéances importantes des 31 prochains jours.</p>
          </div>
        </div>
        <div className="planning-reminders-grid">
          {reminders.length === 0 ? (
            <p className="planning-empty">Aucun rappel prévu pour le moment.</p>
          ) : (
            reminders.map((event) => (
              <button
                key={event.id}
                type="button"
                className={`planning-reminder planning-event-${event.tone}`}
                onClick={() => setSelectedEvent(event)}
                title={`${event.title} - ${event.detail}`}
              >
                <span>{event.icon}</span>
                <div>
                  <strong>{event.title}</strong>
                  <b>{relativeLabel(event.date, today)}</b>
                  <small>{DATE_LABEL_FORMAT.format(event.date)}</small>
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      {selectedEvent && (
        <div className="poultry-modal-backdrop" role="dialog" aria-modal="true">
          <section className="poultry-modal poultry-modal-small planning-event-modal">
            <ModalCloseButton onClick={() => setSelectedEvent(null)} />
            <div className="poultry-modal-header">
              <span className={`poultry-modal-icon planning-event-${selectedEvent.tone}`}>
                {selectedEvent.icon}
              </span>
              <div>
                <h2>{selectedEvent.title}</h2>
                <p>{eventTypeLabel(selectedEvent.type)}</p>
              </div>
            </div>
            <div className="planning-event-detail">
              <span>
                Date
                <strong>{DATE_LABEL_FORMAT.format(selectedEvent.date)}</strong>
              </span>
              <span>
                Détail
                <strong>{selectedEvent.detail}</strong>
              </span>
              <span>
                Origine
                <strong>{selectedEvent.source === "automatique" ? "Calculé depuis le lot" : "Ajout manuel"}</strong>
              </span>
            </div>
            {selectedEvent.editableDelivery && (
              <div className="poultry-form-stack planning-delivery-edit">
                <label>
                  Date réelle ou confirmée de livraison
                  <input
                    type="date"
                    value={deliveryDateEdit}
                    onChange={(event) => setDeliveryDateEdit(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="poultry-modal-primary"
                  onClick={saveSicaDeliveryDate}
                  disabled={saving}
                >
                  {saving ? "Enregistrement..." : "Mettre à jour la livraison"}
                </button>
              </div>
            )}
            <div className="poultry-modal-actions">
              <button
                type="button"
                className="poultry-modal-secondary"
                onClick={() => setSelectedEvent(null)}
              >
                Fermer
              </button>
            </div>
          </section>
        </div>
      )}

      {modalOpen && (
        <div className="poultry-modal-backdrop" role="dialog" aria-modal="true">
          <section className="poultry-modal poultry-modal-small planning-event-modal">
            <ModalCloseButton onClick={() => setModalOpen(false)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon">▦</span>
              <div>
                <h2>Ajouter un événement</h2>
                <p>Ajoutez un rappel manuel au planning de l'exploitation.</p>
              </div>
            </div>
            <div className="poultry-form-stack">
              <label>
                Titre
                <input
                  type="text"
                  value={newEvent.title}
                  onChange={(event) => setNewEvent((current) => ({ ...current, title: event.target.value }))}
                  placeholder="Ex. Rendez-vous vétérinaire"
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={newEvent.date}
                  onChange={(event) => setNewEvent((current) => ({ ...current, date: event.target.value }))}
                />
              </label>
              <label>
                Catégorie
                <select
                  value={newEvent.category}
                  onChange={(event) => setNewEvent((current) => ({ ...current, category: event.target.value }))}
                >
                  <option value="volailles">Volailles</option>
                  <option value="alimentation">Alimentation</option>
                  <option value="sanitaire">Sanitaire</option>
                  <option value="administratif">Administratif</option>
                </select>
              </label>
            </div>
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-primary" onClick={saveManualEvent} disabled={saving}>
                Enregistrer l'événement
              </button>
              <button type="button" className="poultry-modal-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
                Annuler
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function PlanningKpi({
  icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: string;
  label: string;
  value: number;
  detail: string;
  tone: PlanningTone;
}) {
  return (
    <article className="planning-kpi">
      <span className={`planning-kpi-icon planning-event-${tone}`}>{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{formatNombre(value)}</strong>
        <em>{detail}</em>
      </div>
    </article>
  );
}

function PlanningEventChip({
  event,
  onOpen,
}: {
  event: PlanningEvent;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className={`planning-calendar-event planning-event-${event.tone}`}
      onClick={onOpen}
      title={`${event.title} - ${event.detail}`}
    >
      {event.title}
    </button>
  );
}

function PlanningUpcomingItem({
  event,
  today,
  onOpen,
}: {
  event: PlanningEvent;
  today: Date;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className={`planning-upcoming-item planning-upcoming-${event.tone}`}
      onClick={onOpen}
      title={`${event.title} - ${event.detail}`}
    >
      <span className={`planning-upcoming-icon planning-event-${event.tone}`}>{event.icon}</span>
      <div>
        <strong>{event.title}</strong>
        <small>{event.detail}</small>
      </div>
      <em>{relativeLabel(event.date, today)}</em>
    </button>
  );
}

export function construirePlanning(manualEvents: ManualEvent[], sicaLots: SicaLot[], directLots: DirectLot[], deliverySchedules: SicaDeliverySchedule[], poultrySettings: PoultrySettings): PlanningEvent[] {
    const sicaRules = POULTRY_TRACKING_RULES.map((rule) => {
      if (rule.key === "analyse") return { ...rule, offset: poultrySettings.sica_analysis_day };
      if (rule.key === "livraison") return { ...rule, offset: poultrySettings.sica_delivery_day };
      return rule;
    });
    const directPouletRules = DIRECT_POULET_RULES.map((rule) =>
      rule.key === "pret-vente" ? { ...rule, offset: poultrySettings.direct_poulet_ready_day } : rule
    );
    const directPintadeRules = DIRECT_PINTADE_RULES.map((rule) =>
      rule.key === "pret-vente" ? { ...rule, offset: poultrySettings.direct_pintade_ready_day } : rule
    );

    const manual = manualEvents.flatMap((event) => {
      const date = readIsoDate(event.start);
      if (!date) return [];
      const meta = manualEventMeta(event.category);
      return [
        {
          id: `manual-${event.id}`,
          title: event.title || "Événement",
          detail: eventTypeLabel(meta.type),
          date,
          iso: toIsoDate(date),
          type: meta.type,
          tone: meta.tone,
          icon: meta.icon,
          source: "manuel" as const,
        },
      ];
    });

    const sica = sicaLots.flatMap((lot) => {
      if (!lot.date_arrivee) return [];
      return sicaRules.map((rule) => {
        const schedule = deliverySchedules.find((item) => item.lot_id === lot.id);
        const plannedDate = addDays(lot.date_arrivee!, rule.offset);
        const date = rule.key === "livraison" && schedule?.delivery_date
          ? readIsoDate(schedule.delivery_date) || plannedDate
          : plannedDate;
        return {
          id: `sica-${lot.id}-${rule.key}`,
          title: `${rule.title} lot ${lot.nom}`,
          detail: lot.batiment ? `${DATE_LABEL_FORMAT.format(date)} · ${lot.batiment}` : DATE_LABEL_FORMAT.format(date),
          date,
          iso: toIsoDate(date),
          type: rule.type,
          tone: rule.tone,
          icon: rule.icon,
          source: "automatique" as const,
          to: "/volailles/sica",
          lotId: lot.id,
          ruleKey: rule.key,
          editableDelivery: rule.key === "livraison",
          deliveryScheduleId: schedule?.id,
        };
      });
    });

    const direct = directLots.flatMap((lot) => {
      if (!lot.arrival_date) return [];
      const rules = lot.species === "pintade" ? directPintadeRules : directPouletRules;
      return rules.map((rule) => {
        const date = addDays(lot.arrival_date!, rule.offset);
        return {
          id: `direct-${lot.id}-${rule.key}`,
          title: `${rule.title} lot ${lot.name}`,
          detail: lot.location
            ? `${DATE_LABEL_FORMAT.format(date)} · ${lot.species} · ${lot.location}`
            : `${DATE_LABEL_FORMAT.format(date)} · ${lot.species}`,
          date,
          iso: toIsoDate(date),
          type: rule.type,
          tone: rule.tone,
          icon: rule.icon,
          source: "automatique" as const,
          to: "/volailles/vente-directe",
        };
      });
    });

    return [...manual, ...sica, ...direct].sort((a, b) => a.date.getTime() - b.date.getTime());
}
