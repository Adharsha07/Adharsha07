# Hi, I'm Adharsha Velen

I build hands-on AI engineering projects: search and retrieval, answers grounded in evidence, and honest evaluation of what a model gets right and wrong. I'm **open to work** in AI engineering, machine learning and data science.

[![Portfolio](https://img.shields.io/badge/Portfolio-adharsha07.github.io-050a18?logo=googlechrome&logoColor=46e3ff)](https://adharsha07.github.io/) [![LinkedIn](https://img.shields.io/badge/LinkedIn-Adharsha%20Velen-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/adharsha-velen-kalyana-sundaram)

**Portfolio:** [adharsha07.github.io](https://adharsha07.github.io/), an interactive tour of my AI engineering work and the projects below.

## AI applications

| Project | What it shows |
| --- | --- |
| [Fraud intelligence platform](https://github.com/Adharsha07/fraud-intelligence-platform) | Scores synthetic transactions with explainable ML (SHAP), then a LangGraph agent investigates with cited policy and pauses for a human decision. FastAPI, Streamlit, SQLite |
| [HealthIntel AI](https://github.com/Adharsha07/healthintel-ai-agentic-operations) | Local-first hospital-operations decision support on synthetic data: a LangGraph workflow with policy retrieval and citation checks, a seven-day capacity outlook, and human approval with an audit history. FastAPI, React, SQLite, Docker Compose, CI |
| [Customer support AI](https://github.com/Adharsha07/customer-support-ai) | Support assistant for a fictional store: version-aware policy retrieval with citations, accounts, order lookup and tickets, evaluated on held-out cases |
| [Pipeline triage copilot](https://github.com/Adharsha07/pipeline-triage-copilot) | Local RAG for data-pipeline incidents that separates when a run happened from what was known at the time, with a retrieval benchmark |
| [Northstar CareOps](https://github.com/Adharsha07/northstar-careops-intelligence) | Healthcare operations prototype with separate team dashboards, CMS hospital benchmarks and an optional local AI brief |
| [Sentinel fraud intelligence](https://github.com/Adharsha07/sentinel-fraud-intelligence) · [live demo](https://adharsha07.github.io/sentinel-fraud-intelligence/) | Investigator workbench over 2,165 synthetic card transactions: explainable risk signals and cited investigation drafts |
| [Evidence shopping assistant](https://github.com/Adharsha07/evidence-shopping-assistant) · [live demo](https://adharsha07.github.io/evidence-shopping-assistant/) | Answers only from evidence: exact product identity, source attribution, conflicting reviews and honest "no evidence" answers |
| [FraudShield AI](https://github.com/Adharsha07/fraudshield-ai) | Local fraud-detection prototype on synthetic data: training, a scoring service and a dashboard. FastAPI, Streamlit, scikit-learn |

## LLM evaluation and reliability

| Project | What it shows |
| --- | --- |
| [RAG eval harness](https://github.com/Adharsha07/rag-eval-harness) | Labels every question with why a RAG system failed: missed retrieval, wrong answer, false abstention or answering the unanswerable |
| [Agent failure lab](https://github.com/Adharsha07/agent-failure-lab) | A tool-using agent and the tests that catch loops, wrong tools, bad arguments and made-up answers |
| [LLM cost router](https://github.com/Adharsha07/llm-cost-router) | Sends each request to the cheapest capable model, with budgets, retries, fallbacks and a circuit breaker |
| [LLM judge calibration](https://github.com/Adharsha07/llm-judge-calibration) | Measures an LLM judge against human labels: agreement, position and length bias, calibration |
| [RAG chunking benchmark](https://github.com/Adharsha07/rag-chunking-benchmark) | Nine chunking strategies compared on retrieval quality, context size and cost |
| [Structured extraction lab](https://github.com/Adharsha07/structured-extraction-lab) | Messy invoices to checked JSON: validation, repair, retry, grounding and per-field accuracy |
| [AI engineering experiments](https://github.com/Adharsha07/ai-engineering-experiments) | Short runnable lessons: a tiny document search engine and answering from evidence |

## Data engineering and analysis

| Project | What it shows |
| --- | --- |
| [CDC merge pipeline](https://github.com/Adharsha07/cdc-merge-pipeline) | Applies change events correctly when they arrive late, twice or out of order, mapped to Snowflake streams and `MERGE` |
| [Incremental model runner](https://github.com/Adharsha07/incremental-model-runner) | A small dbt-style runner on DuckDB: `ref()`, a dependency graph, watermarks and data tests |
| [SCD2 history loader](https://github.com/Adharsha07/scd2-history-loader) | Keeps the full history of a changing table, including late rows, duplicates and deletes |
| [Schema drift sentinel](https://github.com/Adharsha07/schema-drift-sentinel) | Checks daily files against a data contract, separates safe from breaking changes and quarantines bad rows |
| [Bike rental demand forecast](https://github.com/Adharsha07/bike-rental-demand-forecast) · [live demo](https://adharsha07.github.io/bike-rental-demand-forecast/) | Does weather improve a next-hour forecast? On six months of held-out data it made it slightly worse |
| [BitForecast](https://github.com/Adharsha07/BitForecast-The-Future-of-Bitcoin) | Nearly ten years of daily Bitcoin prices: ARIMA price forecasts and GARCH volatility models |
| [E-commerce data management system](https://github.com/Adharsha07/E-COMMERCE-DATA-MANAGEMENT-SYSTEM) | MySQL database for an online store: recommendation scores, triggers, stored procedures and analytics queries |

## Interactive explainers

All run in the browser on fictional data.

| Project | What it shows |
| --- | --- |
| [AI Architecture Explorer](https://adharsha07.github.io/Adharsha07/) | Captioned, step-by-step maps of how AI applications work, in plain and technical words. Its code is in this repository: [guide](docs/architecture-explorer.md) |
| [Inside an AI Hospital](https://github.com/Adharsha07/ai-hospital-3d) · [live demo](https://adharsha07.github.io/ai-hospital-3d/) | Follow a question through an AI system drawn as a 3D hospital |
| [Inside an AI application](https://github.com/Adharsha07/ai-app-3d) · [live demo](https://adharsha07.github.io/ai-app-3d/) | Travel with your own question through ten steps, from tokens to the checked answer |
| [AI architecture lessons](https://github.com/Adharsha07/ai-architecture-explorer) · [live demo](https://adharsha07.github.io/ai-architecture-explorer/) | Walkthroughs of retrieval-augmented generation, prediction and fraud investigation |

## Tools I use

- **Languages:** Python, SQL, TypeScript, JavaScript
- **AI and ML:** RAG, LangGraph, LLM evaluation, local models (Ollama), scikit-learn, SHAP, statsmodels
- **Data:** DuckDB, SQLite, MySQL, pandas, NumPy, Jupyter
- **Apps and delivery:** FastAPI, Streamlit, React, Docker, GitHub Actions, GitHub Pages
