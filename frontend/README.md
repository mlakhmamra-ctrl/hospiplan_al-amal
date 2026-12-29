# HospiPlan : interface (React)

## Lancer

Node 22 est nécessaire, et l'API doit tourner sur le port 8000 (voir `backend/README.md`).

```bash
cd frontend
npm ci
npm run dev
```

Ouvrir http://localhost:5173. Aucun fichier `.env` n'est nécessaire : les appels à `/api` sont transmis au serveur local.

## Contrôles

```bash
npm run lint
npm test
npm run build
```

`npm run build:demo` construit la démo de GitHub Pages, qui fonctionne sans serveur, avec des données fictives.

## Pages

| Route | Contenu | Visible par |
|-------|---------|-------------|
| `/` | Tableau de bord (rapport filtrable, ou planning personnel d'un soignant) | tous |
| `/gardes` | Calendrier des gardes | tous |
| `/absences` | Absences | tous |
| `/certifications` | Certifications et échéances | tous |
| `/formations` | Sessions, inscriptions et attestations | tous |
| `/affectations` | Affecter un soignant ; les règles non respectées s'affichent | cadre, administrateur |
| `/planning` | Auto-planning | cadre, administrateur |
| `/soignants` | Fiches des soignants | cadre, administrateur |
| `/comptes` | Comptes et rôles | administrateur |

## Organisation de `src/`

- `api/` : appels au serveur, et réponses fictives de la démo
- `components/` : éléments partagés (fenêtres de saisie, listes, graphiques, filtres)
- `hooks/` : connexion, chargement des données, formulaires
- `lib/` : calculs sans affichage (dates, échelles, rapport)
- `pages/` : un fichier par écran
- `tests/` : tests Vitest
