# BriefReady — Requirements

Everything needed to install, run, build and test BriefReady. The app lives in
[`../frontend`](../frontend). The exact package versions are pinned in
[`frontend/package.json`](../frontend/package.json) and
[`frontend/package-lock.json`](../frontend/package-lock.json): `npm install` reads those
files, so this page is a reference and not something to install from.

## 1. System requirements

| Tool    | Version                          | Why                                                                                  |
| ------- | -------------------------------- | ------------------------------------------------------------------------------------ |
| Node.js | 24.15+ (or 22.22.2+)              | Runs the Express server and Vite. `npm start` runs `server.ts` directly with Node. `jsdom` (tests) requires these versions; older Node only prints engine warnings. |
| npm     | 10+ (ships with Node)            | Installs dependencies from `package-lock.json`.                                      |
| Git     | any recent version               | Source control.                                                                      |
| Browser | current Chrome, Edge, Firefox or Safari | Runs the React UI.                                                            |

Bun is optional. A `bun.lock` file is included if you prefer `bun install`.

## 2. Accounts and services

| Service             | What it's used for                                  | What you need                                                     |
| ------------------- | --------------------------------------------------- | ----------------------------------------------------------------- |
| Google Gemini API   | Analyses client briefs (called from `server.ts`)    | An API key from [Google AI Studio](https://aistudio.google.com/apikey) |
| Firebase (Firestore + Auth) | Sign-in and saved briefs                    | A Firebase project. Its web config goes in `frontend/firebase-applet-config.json`; the Firestore rules are in `frontend/firestore.rules`. |

## 3. Environment variables

Copy `frontend/.env.example` to `frontend/.env` (or `.env.local`) and fill in:

| Variable          | Required | Description                                                         |
| ----------------- | -------- | ------------------------------------------------------------------- |
| `GEMINI_API_KEY`  | Yes      | Gemini API key. The server refuses to analyse briefs without it.    |
| `APP_URL`         | No       | Public URL where the app is hosted (OAuth callbacks, links).        |
| `PORT`            | No       | Port for the Express server. Defaults to `3000`.                    |
| `NODE_ENV`        | No       | Set to `production` to serve the built `dist/` folder.              |
| `DISABLE_HMR`     | No       | Set to `true` to turn off Vite hot reload and file watching.        |

`.env` files are git-ignored. Never commit a real API key.

## 4. npm dependencies

### Runtime

| Package                 | Version   | Purpose                                   |
| ----------------------- | --------- | ----------------------------------------- |
| `react`, `react-dom`    | ^19.0.1   | UI framework                              |
| `express`               | ^4.21.2   | Server: API routes and static hosting     |
| `@google/genai`         | ^3.9.0    | Gemini AI client                          |
| `firebase`              | ^13.5.0   | Auth and Firestore client                 |
| `dotenv`                | ^17.2.3   | Loads `.env` into `process.env`           |
| `jspdf`                 | ^4.2.1    | PDF export                                |
| `jspdf-autotable`       | ^5.0.9    | Tables inside exported PDFs               |
| `lucide-react`          | ^0.546.0  | Icons                                     |
| `motion`                | ^12.23.24 | Animations and transitions                |

### Build and tooling

| Package                                   | Version  | Purpose                              |
| ----------------------------------------- | -------- | ------------------------------------ |
| `vite`                                    | ^8.3.0   | Dev server and production bundler    |
| `@vitejs/plugin-react`                    | ^6.1.1   | React support for Vite               |
| `tailwindcss`, `@tailwindcss/vite`        | ^4.3.3   | Styling                              |
| `autoprefixer`                            | ^10.4.21 | CSS vendor prefixes                  |
| `typescript`                              | ^7.0.2   | Type checking (`npm run lint`)       |
| `tsx`                                     | ^4.21.0  | Runs `server.ts` in development      |
| `esbuild`                                 | ^0.28.0  | Fast TypeScript/JS transforms (Vite 8 needs 0.27+) |
| `@types/node`, `@types/react`, `@types/react-dom`, `@types/express` | see package.json | Type definitions |

### Testing and linting

| Package                                  | Version  | Purpose                              |
| ---------------------------------------- | -------- | ------------------------------------ |
| `vitest`                                 | ^5.1.2   | Test runner (`npm test`)             |
| `@testing-library/react`                 | ^16.3.3  | React component testing              |
| `jsdom`                                  | ^31.0.1  | Browser environment for tests        |
| `eslint`                                 | ^10.16.0 | Linting                              |
| `@firebase/eslint-plugin-security-rules` | ^0.0.2   | Lints Firestore security rules       |

## 5. Setup

```bash
cd frontend
npm install
cp .env.example .env      # then set GEMINI_API_KEY
npm run dev               # http://localhost:3000
```

| Command         | What it does                                  |
| --------------- | --------------------------------------------- |
| `npm run dev`   | Starts the Express + Vite dev server          |
| `npm run build` | Builds the production bundle into `dist/`     |
| `npm start`     | Runs the server (serves `dist/` in production) |
| `npm run lint`  | Type-checks the project                       |
| `npm test`      | Runs the Vitest test suite                    |
