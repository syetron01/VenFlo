# VenFlo — Team Onboarding

Welcome to VenFlo. This guide gets your AI agent and your local environment set up in under 2 minutes.

---

## 1. Clone & Checkout Your Branch

```bash
git clone https://github.com/syetron01/VenFlo.git
cd VenFlo
```

Then checkout YOUR branch:

| Person | Branch |
|---|---|
| Bryce | `git checkout bryce/frontend` |
| Dariel | `git checkout dariel/backend` |
| Han Song | `git checkout hansong/qa` |
| Marc | `git checkout marc/data` |

---

## 2. Give Your AI Agent Its Role

Each of you has a folder in `team-agents/` with two files:

| Person | Folder | Role file | Prompt file |
|---|---|---|---|
| Bryce | `team-agents/Bryce/` | `Bryce_AGENT.md` | `bryce_prompt.md` |
| Dariel | `team-agents/Dariel/` | `Dariel_AGENT.md` | `dariel_prompt.md` |
| Han Song | `team-agents/HanSong/` | `HanSong_AGENT.md` | `hansong_prompt.md` |
| Marc | `team-agents/Marc/` | `Marc_AGENT.md` | `marc_prompt.md` |

**To start:** Open your `prompt.md` file, copy the entire block, paste it into OpenCode. The agent will automatically read the role file, checkout your branch, load the knowledge base, and stay in its lane.

---

## 3. Before Every Session

Your agent will do this automatically, but just in case:

```bash
git checkout <your-branch>
git pull --rebase origin main
```

---

## 4. Who Owns What

| Person | Domain | Key files |
|---|---|---|
| **Bryce** | Frontend & UI/UX | `venflo-web/src/features/`, `layouts/`, `components/`, `App.jsx`, `index.css`, `vite.config.js` |
| **Dariel** | Backend & Architecture | FastAPI, PostgreSQL, AI pipeline, API design, Firebase, cloud infra |
| **Han Song** | Functional QA | Test plans, test cases, bug reports, regression suite, UAT scripts |
| **Marc** | Data QA & Data Prep | `venflo-web/src/data/mockData.js`, seed scripts, data validation, survey integration |

**⚠️ Never edit a file owned by someone else.** If you need a change in their domain, ask them.

---

## 5. Shared Files (Read-Only)

| File | Owner | You can... |
|---|---|---|
| `venflo_knowledge_base/` | Ground truth | Read only |
| `CLAUDE.md` | Dariel | Read only |
| `src/data/mockData.js` | Marc | Bryce reads, Marc writes |
| `package.json` | Dariel | Bryce requests deps from Dariel |

---

## 6. Merge Workflow

1. Work on your branch
2. Push when done: `git push origin <your-branch>`
3. Tell Dariel to review and merge into `main`
4. Dariel handles any merge conflicts

---

## 7. Build & Run

```bash
cd venflo-web
npm install    # first time only
npm run dev    # starts at http://localhost:5173
```

Demo accounts are shown on the login screen.

---

## 8. Questions?

Ask Dariel. The `CLAUDE.md` at project root is the ground truth — when in doubt, read it.
