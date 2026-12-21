import { useRef } from "react";
import { createPortal } from "react-dom";
import AjoutsEauCircuit from "../aquaponie/AjoutsEauCircuit";
import { Link } from "react-router-dom";
import { PageIcon, type PageIconName } from "../components/PageHeader";
import IconeEau from "../aquaponie/IconeEau";
import type { ActionVolaille } from "../volailles/SaisieRapideVolaille";

type Props = {
  volaille: (action: ActionVolaille) => void;
  mesure?: () => void;
  produit?: () => void;
  tache?: () => void;
};

type Groupe = {
  titre: string;
  icone: PageIconName;
  couleur: string;
  actions: {
    titre: string;
    detail: string;
    icone: React.ReactNode;
    ouvrir?: () => void;
    couleur?: string;
  }[];
};

export default function ActionsRapides({
  volaille,
  mesure,
  produit,
  tache,
}: Props) {
  const eau = useRef<{ ouvrir: () => void }>(null);
  const groupes: Groupe[] = [
    {
      titre: "Volailles",
      icone: "volaille",
      couleur: "blue",
      actions: [
        {
          titre: "Saisir une mortalité",
          detail: "SICA ou vente directe",
          icone: <PageIcon name="mortalite" />,
          couleur: "danger",
          ouvrir: () => volaille("mortalite"),
        },
        {
          titre: "Saisir une consommation",
          detail: "Alimentation par lot",
          icone: <PageIcon name="aliment" />,
          ouvrir: () => volaille("consommation"),
        },
        {
          titre: "Livraison d’aliment",
          detail: "Ajouter au stock",
          icone: <PageIcon name="livraison" />,
          ouvrir: () => volaille("livraison"),
        },
        {
          titre: "Nouveau lot",
          detail: "SICA ou vente directe",
          icone: <PageIcon name="plus" />,
          ouvrir: () => volaille("lot"),
        },
      ],
    },
    {
      titre: "Aquaponie",
      icone: "poisson",
      couleur: "cyan",
      actions: [
        {
          titre: "Mesure d’eau",
          detail: "Température, pH, EC",
          icone: <IconeEau nom="goutte" />,
          ouvrir: mesure,
        },
        {
          titre: "Ajout de produit",
          detail: "Enregistrer un apport",
          icone: <IconeEau nom="produit" />,
          ouvrir: produit,
        },
        {
          titre: "Ajout d’eau",
          detail: "Volume ajouté au circuit (L)",
          icone: <IconeEau nom="ajoutEau" />,
          ouvrir: () => eau.current?.ouvrir(),
        },
      ],
    },
  ];
  return (
    <section className="fh-card fh-quick" aria-labelledby="titre-actions">
      <div className="fh-quick-head">
        <div>
          <h2 id="titre-actions">Actions rapides</h2>
          <small>Enregistrez vos opérations quotidiennes</small>
        </div>
        <Link to="/volailles/saisie-quotidienne">
          <PageIcon name="releve" />
          Saisie quotidienne
        </Link>
        <button type="button" disabled={!tache} onClick={tache}>
          <PageIcon name="plus" />
          Ajouter une tâche
        </button>
      </div>
      {groupes.map((groupe) => (
        <div
          key={groupe.titre}
          className="fh-action-group"
          data-tone={groupe.couleur}
        >
          <h3>
            <PageIcon name={groupe.icone} />
            {groupe.titre}
          </h3>
          {groupe.actions.map((action) => (
            <button
              type="button"
              key={action.titre}
              data-tone={action.couleur}
              disabled={!action.ouvrir}
              onClick={action.ouvrir}
              aria-haspopup="dialog"
            >
              <i aria-hidden="true">{action.icone}</i>
              <span>
                <strong>{action.titre}</strong>
                <small>{action.detail}</small>
              </span>
            </button>
          ))}
        </div>
      ))}
      {createPortal(
        <div className="aq-home-dialogs">
          <AjoutsEauCircuit saisieSeule controle={eau} />
        </div>,
        document.body,
      )}
    </section>
  );
}
