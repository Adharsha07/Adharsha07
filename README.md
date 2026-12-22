# Hi, I'm Adharsha Velen

I build hands-on AI engineering projects: search and retrieval, answers grounded in evidence, and honest evaluation of what a model gets right and wrong. I'm **open to work** in AI engineering, machine learning and data science.

[![Portfolio](https://img.shields.io/badge/Portfolio-adharsha07.github.io-050a18?logo=googlechrome&logoColor=46e3ff)](https://adharsha07.github.io/) [![LinkedIn](https://img.shields.io/badge/LinkedIn-Adharsha%20Velen-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/adharsha-velen-kalyana-sundaram)

**Portfolio:** [adharsha07.github.io](https://adharsha07.github.io/), an interactive tour of my AI engineering work and the projects below.

## AI engineering projects

| Project | What it shows |
| --- | --- |
| [HealthIntel AI](https://github.com/Adharsha07/healthintel-ai-agentic-operations) | Local-first hospital-operations decision support on synthetic data: a LangGraph workflow with policy retrieval and citation checks, a seven-day capacity outlook, and human approval with an audit history. FastAPI, React, SQLite, Docker Compose, CI |
| [Customer support AI](https://github.com/Adharsha07/customer-support-ai) | End-to-end support assistant for a fictional store: version-aware policy retrieval with citations, customer accounts, order lookup and tickets, evaluated on held-out cases. Python API, SQLite, Docker, optional local Qwen model |
| [Sentinel fraud intelligence](https://github.com/Adharsha07/sentinel-fraud-intelligence) · [live demo](https://adharsha07.github.io/sentinel-fraud-intelligence/) | Investigator workbench over 2,165 synthetic card transactions: explainable risk signals, policy evidence retrieval and cited investigation drafts, with CI-run tests |
| [Evidence shopping assistant](https://github.com/Adharsha07/evidence-shopping-assistant) · [live demo](https://adharsha07.github.io/evidence-shopping-assistant/) | Assistant that answers only from evidence: exact product identity, source attribution, conflicting reviews and honest "no evidence" answers |
| [AI engineering experiments](https://github.com/Adharsha07/ai-engineering-experiments) | Short runnable lessons behind these projects: a tiny document search engine (tokenisation, cosine similarity) and answering from evidence |

## Data projects

| Project | What it shows |
| --- | --- |
| [BitForecast](https://github.com/Adharsha07/BitForecast-The-Future-of-Bitcoin) | Ten years of daily Bitcoin prices: ARIMA price forecasts and GARCH volatility models, evaluated on held-out data |
| [E-commerce data management system](https://github.com/Adharsha07/E-COMMERCE-DATA-MANAGEMENT-SYSTEM) | MySQL schema for an online store, with behaviour-based recommendation scores, triggers, stored procedures and analytics queries |

## Tools I use

- **Languages:** Python, SQL, JavaScript
- **AI and ML:** retrieval and RAG, LLM evaluation, local models (Qwen), scikit-learn, statsmodels, arch
- **Data:** pandas, NumPy, Matplotlib, Jupyter, MySQL, SQLite
- **Delivery:** Docker, GitHub Actions, GitHub Pages

---

## AI Architecture Explorer

An interactive, captioned map of how AI applications work end to end: the systems that prepare data, the path a request takes, how the model or index is used, and how operators monitor the result. Open it, press **Play**, and click any component to see what arrives, what happens inside, what leaves, why it exists, its tradeoffs and how it fails. Every component, stage and step is explained twice, side by side: in plain words and in technical terms. In the hospital assistant this goes all the way down: the six questions about each component and every box of the stage flowcharts have both versions too.

Everything runs in the browser. There is no backend, no API key and no network call. All data is fictional and every simulated part is labelled.

| Architecture | What it teaches |
| --- | --- |
| **Hospital assistant** (healthcare AI assistant, from a flowchart) | A role-aware hospital assistant drawn from a supplied flowchart: four kinds of staff, FastAPI or Django, authentication, RBAC and PHI guardrails, a LangGraph orchestrator that identifies the intent, five capabilities (clinical policy answers over ChromaDB, agentic workflow automation, conversational analytics over a warehouse, clinical document intelligence, patient volume forecasting), a managed language model, output validation and a human-review decision. It teaches identifier redaction with a vault, access checks at two points, intent routing that asks instead of guessing, retrieval with a similarity floor, claim and number checks, governed SQL with small-group suppression, field extraction with positions, a transparent seven-day forecast with a backtest, review rules, a hash-chained audit trail, and an evaluation layer (a practice exam of questions with agreed right answers, an exam marker that runs it on every change as a release gate, and a report card that keeps marking a sample of real answers). Eleven runs: one success per capability, a refusal at the door, an unclear question, an answer blocked by validation, preparing the system, an operator reviewing the audit trail, and an evaluation in which a quick fix to the router is blocked for breaking two questions, a narrower fix passes, and a miss found in live use becomes a new test question. The first page shows the whole system as one picture of seven segments and takes a question: its way through the picture lights up, with what happened at each stop, computed by the same functions as the tools. Each segment then has a page of its own with something to try. A **Stages** view (`#/healthcare/stages`) follows each of the five capabilities as its own path, broken into simple stages with a flowchart each: policy answers (ingestion, pre-processing and normalisation, embedding, the vector database, retrieval, the language-model answer), the agent workflow, analytics over governed SQL views, document extraction and volume forecasting, with a shared front door, a shared LangGraph stage (what it is, how it opens a run, saves progress and picks the capability) and a shared check-and-respond stage, plus an evaluation path (write the practice exam, mark every change before it goes live, mark real answers and learn from misses). Together the paths cover every component on the map; select any box for what happens, why, and a worked example computed from the synthetic data. A **Quiz** (`#/healthcare/quiz`) has a quick check per segment and the whole journey to put in order; every answer is explained in both layers, and results stay in the browser. The flowchart is the source for the components and connections; the audit trail, the evaluation layer, the trust zones and everything inside each component are assumptions and are labelled as such. |
| **Answers from documents** (RAG with citations) | Chunking and overlap, embeddings, vector search with cosine similarity, inverted index and BM25, hybrid rank fusion (RRF), an evidence gate, context assembly and citation verification. Five runs: build the index, ask a question, no evidence (ambiguous), expired token (failure), investigate a stale answer (operator). |
| **Late-delivery predictor** (prediction service) | Raw record to features, a time-based train/validation/test split, training, metrics (AUC, precision, recall, log loss), a promotion gate and model registry, serving with an uncertainty band, and where the threshold changes the decision. Five runs including an uncertain prediction, an invalid request and an operator tracing falling alerts to a renamed upstream field. |
| **Staffing helper** (AI agent workflow, from this README) | A smaller map derived from the HealthIntel AI line in the table above (policy retrieval, a seven-day outlook, human approval, an audit history). That line is all this repository says about the project, so the internals shown here are assumptions and are labelled as such. Four runs: recommend and approve, a failing citation check, preparing the data, and an auditor reviewing a decision. |

<details>
<summary><b>Run it locally</b></summary>

Requires Node.js 22.12 or newer (the test runner needs it).

```bash
npm ci            # install exactly what package-lock.json pins
npm run dev       # http://localhost:5173/Adharsha07/
npm test          # unit tests and architecture-definition checks
npm run build     # type-check and production build into dist/
npm run preview   # serve dist/ at http://localhost:4173/Adharsha07/
```

The site is served under the repository sub-path (`/Adharsha07/`), exactly as on GitHub Pages, so a local build catches broken asset paths. To use a different path, set `BASE_PATH`, for example `BASE_PATH=/ npm run build`.

**Keyboard:** in a walkthrough `←` `→` step back and forward, `Space` plays or pauses, `R` resets. `Tab` moves between components and `Enter` opens one. Motion is removed when the operating system asks for reduced motion.

</details>

<details>
<summary><b>How it is organised</b></summary>

```
src/
  core/          architecture schema (types.ts), graph helpers and validation, what the map shows at each step, playback and its reading pace, quiz scores
  data/          synthetic data (docs corpus, delivery orders, policies, a fictional hospital), the glossary and the everyday names of the hands-on tools
  sim/           simulation logic: tokenizer, chunker, BM25, embeddings, fusion, logistic regression, metrics, identifier redaction, intent routing, governed queries, forecasting, text cleaning
  architectures/ one definition per architecture: components, connections, lessons, scenarios, and next to it the same things in everyday words (ragPlain.ts, predictionPlain.ts, agentPlain.ts, healthcareLayers.ts, healthcareSteps.ts)
  ui/            diagram, controls, inspector, the stages view, the segment overview and tour, the quiz, and interactive widgets (no architecture-specific logic except widgets)
```

Rules of thumb: `core/`, `data/` and `sim/` never import from `ui/`; lesson text lives in the architecture definitions, and the only topic-specific UI is the optional widgets; an architecture definition is plain data (plus calls into `sim/` to compute example payloads), so the same diagram, inspector and playback controls render every architecture.

Everything has an address, so a refresh keeps your place and any page can be shared: `#/<architecture>/<walkthrough>/<step>`, `#/<architecture>/box/<component>`, and for the hospital assistant also `start`, `tour/<segment>`, `stages/<path>/<stage>/<box>` and `quiz/<segment>` or `quiz/order`.

</details>

<details>
<summary><b>Add an architecture</b></summary>

1. **Data.** Put any synthetic data in `src/data/` and any real computation (scoring, metrics, parsing) in `src/sim/`. Keep both free of UI code.
2. **Definition.** Create `src/architectures/my-arch.ts` that default-exports a function returning an `Architecture` (see `src/core/types.ts`):

   ```ts
   export default function build(): Architecture {
     return {
       id: 'my-arch', title: '…', short: '…', summary: '…', setting: 'fictional setting',
       stack: ['…'], assumptions: ['what is simulated, what is assumed'],
       size: { w: 1280, h: 700 },                                  // diagram units
       zones: [{ id: 'z1', label: 'Service', trust: 'internal', x: 20, y: 40, w: 400, h: 112 }],
       nodes: [{ id: 'api', label: 'API', sub: 'FastAPI', kind: 'service', zone: 'z1', x: 120, y: 105,
                 phases: ['request'], lesson: { tagline, arrives, happens: ['what the component does, step by step'], leaves, why, tradeoff, failure } }],
       edges: [{ id: 'a-b', from: 'api', to: 'db', label: 'validated request', phase: 'request' }],
       scenarios: [{ id: 'ok', title: 'Happy path', kind: 'success', blurb: '…', params: {},
         steps: [{ phase: 'request', title: '…', caption: '…', edge: 'a-b', payload: { title, format: 'json', body, tag: 'simulated' } }] }],
       data: {}, defaultScenario: 'ok',
     };
   }
   ```

   - A **step** lights one connection (`edge`, optionally `reverse`) or one or more components (`focus`). `moves` names what travels. `payload` is shown on the connection's step and automatically appears in the inspector of the components it arrives at or leaves.
   - A step with `error` ends the run: set `severity: 'notice'` for an ambiguous outcome (an abstention, a hand-off to a person). Each architecture needs a success run and at least one failure or ambiguous run.
   - `phases` on a component say when it runs (`ahead`, `request`, `background`, `ops`). A component with two or more phases is drawn as a place where flows meet.
   - Components in zones of different `trust` levels automatically get a trust-boundary shield on the connection between them.
   - Shapes and labels: `kind` picks the shape (`store`, `model`, `client`, `source`, `decision`; anything else is a rounded box). A `label` may contain `\n` for a second line, and a component can set `w` and `h`. An edge can set `via` waypoints, `quiet` for a dotted side channel and `tag` for a word such as Yes or No drawn on the line.
   - Optional `layers` on a component or a stage: the same idea told twice, `plain` (in plain words), `like` (an everyday comparison) and `technical`, with an optional plain `title` and `icon`. With a `title`, the map box shows it above the technical name. Once one component has layers, the tests require every component and stage to have both, and words listed in `src/data/glossary.ts` become tappable in the technical text, each with its own plain and technical meaning.
   - Optional everyday words for the rest: `name` and `plain` on the architecture, `plain` on a zone, a walkthrough and a step. Keep the walkthrough texts in their own file and attach them with `withPlain` (`src/architectures/plain.ts`), as `ragPlain.ts` does. Once one component has `layers`, the tests require these for every walkthrough and step too, and fail when an everyday sentence uses a glossary term without its explanation.
   - Optional `pipelines`: simplified views, one per main path, each a list of stages, each a small flowchart of boxes (`input`, `step`, `decision` with a side `branch`, `store`, `model`, `output`) with what happens, why, worked examples and a warning. When present, a **System map | Stages** switch appears and the view opens at `#/<id>/stages/<path>/<stage>/<box>`.
   - Optional `segments`: the whole system split into a few numbered parts, each with a plain sentence, the technical version, what goes in and what comes out. When present, the architecture opens on a **Start here** page, gets a tour that zooms the map to one segment at a time, numbers its bands on the map (a zone can add a `plain` name) and shows a “you are here” strip during walkthroughs. The tests require every component to be in exactly one segment.
   - Optional `quiz` (needs `segments`): three questions per segment (pick an answer, tap a box on the map, or match names) and the journey to put in order. Names come from the map, so the quiz cannot disagree with it.
3. **Register it** with one line in `REGISTRY` in `src/architectures/index.ts` (definitions load lazily, so an extra architecture costs nothing on first load):

   ```ts
   { id: 'my-arch', name: 'Everyday name', short: 'Technical name', blurb: 'One line for the tab tooltip', load: () => import('./my-arch').then((m) => m.default()) },
   ```

   `src/architectures/helpers.ts` has small builders (`zone`, `payload`, `json`, `table`) that keep definitions short; the side panel draws what `table` returns as a real table whose cells wrap, so it fits a phone.
4. **Optional widgets.** Reference interactive widgets by id in `lesson.widgets`. Reuse existing ones (`rag.*`, `ml.*`, `health.*`) or add a React component in `src/ui/widgets/` and register it with `registerWidgets({ 'my.widget': Component })`. Give it an everyday name and a hint in `src/data/tools.ts`: the site points to it from the overview, the component and the walkthrough steps.
5. **Check it.** `npm test` runs `validateArchitecture` on every registered architecture and reports duplicate or unknown ids, steps that point nowhere, an error step that is not last, a missing failed or ambiguous run and incomplete lessons. The same test file checks that every component lies inside the diagram and inside its trust zone, that no two components overlap, that zones do not overlap each other, and that failing runs end on their error step.

</details>

<details>
<summary><b>Deploy to GitHub Pages</b></summary>

The workflow `.github/workflows/deploy.yml` runs the tests and the production build on every push, so a branch shows problems before it is merged, and it publishes to GitHub Pages only for commits on the default branch (`main`). It passes `BASE_PATH=/<repository-name>/` to the build and fails if the built page links to root-relative assets, so no code change is needed if the repository is renamed, except the full address in the share tags of `index.html` (chat apps need it to show the picture `public/og.png`).

One-time repository settings:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.** (Do not pick “Deploy from a branch”.)
2. **Settings → Environments → github-pages:** keep the default rule that allows deployments from `main`. If you add branch protection there, `main` must be allowed.
3. **Settings → Actions → General → Workflow permissions:** the default read access is enough; the workflow requests `pages: write` and `id-token: write` itself.
4. Merge the work to `main` (or run the workflow manually from the Actions tab on `main`). The first run creates the `github-pages` environment and prints the site URL in the deploy job.

The site then lives at `https://<user>.github.io/<repository>/`.

**Verify a build** against a running preview or the deployed URL. The script needs Playwright, which is not a project dependency, so install it once outside the project (`npm i -g playwright && npx playwright install chromium`):

```bash
npm run build
npm run preview &                     # serves http://localhost:4173/Adharsha07/
NODE_PATH=$(npm root -g) node scripts/verify.cjs http://localhost:4173/Adharsha07/
```

In well under a minute the script plays every walkthrough to the end, on a laptop and on a phone, and checks at every step that the words and a lit component are on the screen together. It also checks that failure runs stop with their cause and what the person sees, opens every component and every stage, answers the whole quiz, tries the hands-on tools, Play, Pause, Back, Reset, a refresh and the keyboard, checks reduced motion, and fails if any request leaves the repository sub-path or returns an error.

</details>

<details>
<summary><b>What is real and what is simulated</b></summary>

- **Computed live from the demo data:** chunk boundaries, tokenisation, BM25 scores, cosine similarity, rank fusion, the evidence gate, context assembly, citation support checks, the trained prediction models, every metric and confusion matrix, PSI drift scores and threshold effects. In the healthcare assistant also: identifier matches and placeholders, role checks, intent scores, policy similarity, claim and number checks, SQL lint results, small-group suppression, the seven-day forecast with its backtest, the review rules, the audit hash chain and every evaluation score (the routing, retrieval, grounding and privacy suites, and the release gate's comparison).
- **Illustrative:** the embedding vectors (8-concept hand-built lexicons, not trained models), and in the evaluation layer the daily sample counts, the judge's agreement with reviewers and the weekly report card.
- **Simulated:** language-model output, the document extractor's output, the intent classifier (a transparent cue-word scorer), request ids, latencies, timestamps, log lines and deployment steps.
- **Synthetic:** every document, order, policy, patient and person, including the fictional hospital.
- **Not guidance:** the access table, thresholds and policies in the healthcare example are teaching examples. They are not clinical, legal or compliance guidance, the assistant is not a medical device, and its identifier scan is not a certified de-identification tool.

Payloads are tagged (simulated, illustrative, computed or synthetic) wherever it matters. Open **About & assumptions** in the app for the full list per architecture. The reference site AI Atlas (aiatlas.codefirsttech.ai) inspired the captioned, step-by-step diagram idea; the visual design and all content here are original.

</details>
