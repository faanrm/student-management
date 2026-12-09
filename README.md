# Gestion des Étudiants — PWA Offline-First

## Technologies utilisées

- **Frontend** : Angular 22, Tailwind CSS, `@angular/service-worker` (PWA / mise en cache)
- **Base de données locale** : IndexedDB via **Dexie.js** (`StudentManagementDB`)
- **Backend** : Node.js, Express 5, TypeScript
- **Base de données distante** : PostgreSQL 16 (`pg`)
- **Conteneurisation** : Docker & Docker Compose

## Architecture du projet

```text
student-management/
├── backend/               # API REST Express + TypeScript + PostgreSQL
├── frontend/              # Application Angular PWA + Dexie.js (IndexedDB)
├── docker-compose.yml     # Orchestration db, backend et frontend
└── .env.example           # Variables d'environnement
```

## Installation et lancement

### Prérequis
- Docker et Docker Compose (ou Node.js 22+ et PostgreSQL 16 en local)

### Lancement avec Docker (recommandé)

1. Copier le fichier d'environnement :
   ```bash
   cp .env.example .env
   ```
2. Démarrer les services :
   ```bash
   docker compose up --build -d
   ```
3. Accéder aux services :
   - **Frontend (PWA)** : `http://localhost:4200`
   - **Backend (API REST)** : `http://localhost:5200`
   - **PostgreSQL** : `localhost:5432`

### Lancement en développement local

- **Backend** :
  ```bash
  cd backend
  npm install
  npm run dev
  ```
- **Frontend** :
  ```bash
  cd frontend
  npm install
  npm start
  ```

## Stratégie Offline-First et synchronisation

1. **Lecture et écriture locales** : Toutes les opérations (CRUD) s'effectuent d'abord sur la base locale IndexedDB (`students` via Dexie.js). L'interface reste entièrement fonctionnelle sans réseau.
2. **File d'attente (`outbox`)** : Chaque modification effectuée hors ligne (`CREATE`, `UPDATE`, `DELETE`) est enregistrée dans la table `outbox` avec un horodatage (`createdAt`).
3. **Indicateur d'état** : L'interface affiche l'état de connexion (En ligne / Hors ligne) ainsi que les éléments en attente de synchronisation.
4. **Synchronisation bidirectionnelle** :
   - Au retour du réseau , les opérations de l'`outbox` sont envoyées séquentiellement vers l'API REST (`/students`).
   - Les données distantes sont ensuite récupérées (`GET /students`) et fusionnées dans IndexedDB.
5. **Gestion des conflits** : Les opérations locales en attente sont rejouées dans l'ordre chronologique (`createdAt`) avant la récupération des données du serveur (stratégie *Last-Write-Wins* côté serveur lors de la synchronisation).
