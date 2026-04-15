# HospiPlan — Frontend React Phase 2

## Lancer

```bash
cd frontend
npm install
cp .env.example .env     # VITE_API_URL déjà configuré pour le dev local
npm run dev
```

Ouvrir http://localhost:5173

## Pages

| Route | Description |
|-------|-------------|
| `/` | Tableau de bord — KPIs + liste des services |
| `/soignants` | CRUD soignants avec recherche |
| `/gardes` | Liste des gardes avec filtres date/service |
| `/affectations` | **Formulaire d'affectation** — affiche les violations CD en rouge |
| `/absences` | Déclaration et suivi des absences |

## Comportement des erreurs contraintes dures

Quand l'API retourne **HTTP 409**, le composant `AssignmentPage` affiche :
- Un bandeau rouge avec le titre de l'erreur
- La liste numérotée de **chaque violation** (CD-01 à CD-09)

Exemple de réponse API 409 :
```json
{
  "error": "Contrainte(s) dure(s) violée(s)",
  "violations": [
    "Nadia Cherkaoui est absente du 2026-03-28 au 2026-04-04 (Congé Annuel).",
    "Repos insuffisant pour Nadia Cherkaoui : 9.0h après '...', minimum requis : 11h."
  ]
}
```
