/**
 * Jargon explained twice: in everyday words and in technical terms. A word listed here becomes tappable wherever a
 * "Technical" explanation uses it (see ui/Layers.tsx). `aliases` are the spellings that appear in the text, matched
 * as whole words, ignoring case; the longest alias wins, so "vector database" is not read as "vector".
 */
export interface GlossTerm {
  id: string;
  term: string;
  /** What an abbreviation stands for. */
  full?: string;
  aliases: string[];
  plain: string;
  technical: string;
}

export const GLOSSARY: GlossTerm[] = [
  /* ---------- AI and search ---------- */
  { id: 'llm', term: 'LLM', full: 'large language model', aliases: ['LLM'], plain: 'An AI that has read a huge amount of text and can write sentences, answer questions and summarise.', technical: 'A neural network trained on large text corpora to predict the next token; used for generation, summarisation and reasoning.' },
  { id: 'rag', term: 'RAG', full: 'retrieval-augmented generation', aliases: ['retrieval-augmented generation', 'RAG'], plain: '“Look it up first, then answer.” The AI finds the right pages and answers only from them.', technical: 'Retrieve relevant passages and add them to the prompt, so the LLM’s output is grounded in, and can cite, those sources.' },
  { id: 'prompt', term: 'Prompt', aliases: ['prompt', 'prompts'], plain: 'The instructions and information handed to the AI.', technical: 'The full model input: system instructions, context (such as retrieved passages) and the user’s request.' },
  { id: 'grounding', term: 'Grounding', aliases: ['grounding', 'grounded prompt', 'grounded'], plain: 'Giving the AI the facts to work from, so it does not answer from memory.', technical: 'Supplying evidence in the prompt and requiring the output to stay within it; reduces hallucination.' },
  { id: 'citation', term: 'Citation', aliases: ['citation', 'citations', 'cite', 'citing'], plain: 'A pointer showing exactly where a fact came from.', technical: 'A reference from a generated claim to the source passage that supports it; checked during validation.' },
  { id: 'embedding', term: 'Embedding', aliases: ['embedding', 'embeddings', 'embeds', 'embed'], plain: 'Turning text into a list of numbers that captures its meaning, so similar ideas get similar numbers.', technical: 'A dense vector representation of text from an embedding model; semantically similar texts lie close together.' },
  { id: 'vector', term: 'Vector', aliases: ['vector'], plain: 'The list of numbers that stands for a piece of text’s meaning.', technical: 'An ordered array of floats, here the embedding of a passage or a question.' },
  { id: 'vectordb', term: 'Vector database', aliases: ['vector database'], plain: 'A library that finds things by meaning, not by exact words.', technical: 'A store that indexes vectors and returns the nearest neighbours of a query vector, with metadata filters.' },
  { id: 'cosine', term: 'Cosine similarity', aliases: ['cosine similarity'], plain: 'A score for how close two meanings are: near 1 is “about the same thing”, near 0 is unrelated.', technical: 'The cosine of the angle between two vectors: their dot product divided by the product of their lengths.' },
  { id: 'nn', term: 'Nearest neighbours', aliases: ['approximate nearest neighbours', 'nearest neighbours', 'nearest-neighbour'], plain: 'The stored items whose meaning is closest to the question.', technical: 'The k vectors with the highest similarity to the query; “approximate” search trades a little accuracy for speed.' },
  { id: 'hnsw', term: 'HNSW', full: 'hierarchical navigable small world', aliases: ['HNSW'], plain: 'A shortcut map that links each item to its closest neighbours, so search does not have to check everything.', technical: 'A layered proximity-graph index for approximate nearest-neighbour search in roughly logarithmic time.' },
  { id: 'topk', term: 'Top-k', aliases: ['top-k'], plain: 'Keep only the best few results, for example the best 3.', technical: 'Return the k highest-scoring results of a search.' },
  { id: 'chunking', term: 'Chunking', aliases: ['chunking', 'chunks', 'chunk'], plain: 'Cutting long documents into short passages, so search can find the exact part that matters.', technical: 'Splitting documents into passages (by section, or fixed windows with overlap) before embedding.' },
  { id: 'tokenise', term: 'Tokenisation', aliases: ['tokenisation', 'tokenises', 'tokenised', 'tokenise'], plain: 'Breaking text into small pieces, usually words or parts of words.', technical: 'Converting text into tokens (words or sub-word pieces) that a model or index processes.' },
  { id: 'lexicon', term: 'Lexicon', aliases: ['lexicon'], plain: 'A fixed word list. Here it stands in for a real AI model so the numbers can be shown and checked.', technical: 'A hand-made mapping from words to a few concept dimensions, used instead of a neural embedding model for transparency.' },
  { id: 'metadata', term: 'Metadata', aliases: ['metadata'], plain: 'Details about a document: its title, version, owner and dates.', technical: 'Structured fields stored alongside content and used for filtering, citing and versioning.' },
  { id: 'normalise', term: 'Normalisation', aliases: ['normalisation', 'normalised'], plain: 'Making things consistent, so the same thing is always written, or sized, the same way.', technical: 'For text: canonical characters, spacing and spellings. For vectors: scaling to length 1 so dot product equals cosine similarity.' },
  { id: 'unicode', term: 'Unicode', aliases: ['Unicode'], plain: 'The world’s list of every letter and symbol a computer can show, including many look-alikes.', technical: 'The character standard; normalisation maps compatibility characters (curly quotes, ligatures, special spaces) to plain ones.' },
  { id: 'upsert', term: 'Upsert', aliases: ['upsert'], plain: 'Add an item, or replace it if it is already there.', technical: 'Insert-or-update by id in one operation.' },
  { id: 'smoke', term: 'Smoke test', aliases: ['smoke test'], plain: 'A quick check that the basics work before going live.', technical: 'A short end-to-end test of critical paths, here known questions that must retrieve their policy.' },
  { id: 'connector', term: 'Connector', aliases: ['connector'], plain: 'A small program that fetches files from another system on a schedule.', technical: 'An integration job that reads a source system’s API or storage and emits documents with metadata.' },
  { id: 'hash', term: 'Hash', aliases: ['content fingerprint', 'hash-chained', 'hash'], plain: 'A short fingerprint of some data. Change one letter and the fingerprint changes completely.', technical: 'A cryptographic digest used to detect change: to skip unchanged files, or to chain audit records so edits are detectable.' },
  { id: 'retrieval', term: 'Retrieval', aliases: ['hybrid retrieval', 'retrieval', 'retriever'], plain: 'Finding the right pieces of text for a question.', technical: 'Selecting the passages most relevant to a query from an index. “Hybrid” means keyword and vector search are combined.' },
  { id: 'keywordsearch', term: 'Keyword search', aliases: ['keyword search'], plain: 'Searching for the exact words you typed.', technical: 'Matching query terms against an inverted index and ranking the matches, for example with BM25.' },
  { id: 'semantic', term: 'Semantic search', aliases: ['semantic search', 'vector search'], plain: 'Searching by meaning, so different words for the same idea still match.', technical: 'Ranking passages by the similarity between their embeddings and the embedding of the query.' },
  { id: 'vectorstore', term: 'Vector store', aliases: ['vector store'], plain: 'The place where the meaning-numbers of all texts are kept and compared.', technical: 'Another name for a vector database: it stores embeddings and returns the nearest neighbours of a query.' },
  { id: 'inverted', term: 'Inverted index', aliases: ['inverted index', 'postings lists', 'postings list'], plain: 'A list of every word and where it appears, like the index at the back of a book.', technical: 'A map from each term to the documents that contain it (its postings list), so a search reads only the matching entries.' },
  { id: 'bm25', term: 'BM25', full: 'best matching 25', aliases: ['BM25'], plain: 'A score for how well a text fits the words you searched for. Rare words count for more.', technical: 'A keyword ranking function built from term frequency (with saturation), inverse document frequency and document length.' },
  { id: 'rrf', term: 'RRF', full: 'reciprocal rank fusion', aliases: ['reciprocal rank fusion', 'RRF'], plain: 'A fair way to merge two rankings: whatever is high on both lists ends up on top.', technical: 'Adds 1 / (k + rank) for every list an item appears in, here with k = 60. Only ranks matter, so scores on different scales can be combined.' },
  { id: 'stopwords', term: 'Stop words', aliases: ['stop words'], plain: 'Very common words such as “the” and “and”, which a search ignores.', technical: 'High-frequency terms removed before indexing because they say little about the content.' },
  { id: 'evidencegate', term: 'Evidence gate', aliases: ['evidence gate'], plain: 'A check that asks: did we find enough to answer from? If not, the run stops.', technical: 'A rule on the retrieval scores that ends the run before generation when the evidence is too weak.' },
  { id: 'abstain', term: 'Abstain', aliases: ['abstention', 'abstains', 'abstain'], plain: 'Saying “I don’t know” rather than guessing.', technical: 'Returning no answer when the evidence or the confidence is below a threshold.' },

  /* ---------- agents and orchestration ---------- */
  { id: 'agent', term: 'Agent', aliases: ['agentic workflow', 'agents', 'agent'], plain: 'An AI helper that can plan, use tools and take several steps on its own, within limits.', technical: 'An LLM in a loop that chooses actions (tool calls) from observations until a stop condition or limit.' },
  { id: 'orchestrator', term: 'Orchestrator', aliases: ['orchestrator'], plain: 'The part that decides which step comes next and passes the work along.', technical: 'The component that plans and coordinates calls to other services or models, and keeps the state of the run.' },
  { id: 'tool', term: 'Tool call', aliases: ['tool calls', 'tool call'], plain: 'When an AI helper uses an approved program, such as a search, to get information.', technical: 'A structured function invocation chosen by the model and executed by the runtime, with an allow-listed schema.' },
  { id: 'allowlist', term: 'Allow-list', aliases: ['allow-list'], plain: 'A list of the only things that are permitted. Everything else is blocked.', technical: 'Default-deny access control: only the enumerated tools, views or actions may be used.' },
  { id: 'langgraph', term: 'LangGraph', aliases: ['LangGraph'], plain: 'A tool for building AI workflows as a flowchart the computer follows.', technical: 'A framework that models LLM workflows as a graph of nodes with shared, persisted state.' },
  { id: 'stategraph', term: 'State graph', aliases: ['state graph'], plain: 'A flowchart the computer follows, carrying a notebook of what has happened so far.', technical: 'Nodes and edges with typed shared state passed between steps; edges can branch on that state.' },
  { id: 'checkpoint', term: 'Checkpointing', aliases: ['checkpointing'], plain: 'Saving progress after every step, so work can pause and carry on later.', technical: 'Persisting the run state after each node, enabling pause, resume and human-in-the-loop waits.' },
  { id: 'condedge', term: 'Conditional edge', aliases: ['conditional edge', 'conditional edges'], plain: 'An arrow on the flowchart that is only followed when a condition is true, like “if it is a policy question, go here”.', technical: 'An edge whose target node is chosen at run time by a function of the current state.' },
  { id: 'intent', term: 'Intent classification', aliases: ['intent classification'], plain: 'Working out what someone actually wants.', technical: 'Assigning a request to one of a fixed set of goals, used for routing; with a fallback when no class wins clearly.' },
  { id: 'classifier', term: 'Classifier', aliases: ['classifier'], plain: 'A model that sorts things into groups.', technical: 'A model that predicts a label from input features or text.' },
  { id: 'hitl', term: 'Human-in-the-loop', aliases: ['human-in-the-loop'], plain: 'A person checks or approves before anything important happens.', technical: 'A workflow step that pauses for a human decision, which is recorded.' },
  { id: 'deterministic', term: 'Deterministic', aliases: ['deterministic'], plain: 'Always gives the same result for the same input. No guessing.', technical: 'Rule-based logic without randomness, so results are reproducible and auditable.' },
  { id: 'validation', term: 'Output validation', aliases: ['output validation'], plain: 'Checking a result before anyone sees it.', technical: 'Post-generation checks (schema, citations, numbers, identifiers) that block a failing result.' },
  { id: 'gate', term: 'Review gate', aliases: ['review gate'], plain: 'A rule that decides whether a person must look first.', technical: 'A decision point that routes results matching risk rules to human review.' },

  /* ---------- security and privacy ---------- */
  { id: 'auth', term: 'Authentication', aliases: ['authentication'], plain: 'Proving who you are.', technical: 'Verifying identity, for example by validating a signed session token.' },
  { id: 'session', term: 'Session token', aliases: ['session token'], plain: 'A digital pass the app shows with every request, so you do not sign in each time.', technical: 'A signed credential (such as a JWT) carrying the user’s identity, verified on each request.' },
  { id: 'bearer', term: 'Bearer token', aliases: ['bearer token', 'JWT'], plain: 'A digital pass sent along with every request. It works until it runs out.', technical: 'A signed token, often a JSON Web Token (JWT), in the Authorization header. Its signature, expiry and scopes are checked on every request.' },
  { id: 'apikey', term: 'API key', aliases: ['API keys', 'API key'], plain: 'A long secret code that proves which program is asking.', technical: 'A static credential sent with each request; it identifies the calling system and what it may do.' },
  { id: 'scope', term: 'Scope', aliases: ['scopes', 'scope'], plain: 'What a digital pass or key allows, for example “may ask questions”.', technical: 'A named permission carried by a token or API key and checked for each route.' },
  { id: 'rbac', term: 'RBAC', full: 'role-based access control', aliases: ['RBAC'], plain: 'What you can see depends on your job: doctors, nurses, analysts and managers each see different things.', technical: 'Permissions are attached to roles, and users get permissions through their role.' },
  { id: 'phi', term: 'PHI', full: 'protected health information', aliases: ['PHI'], plain: 'Anything that could identify a patient together with their health details: a name, record number or birth date.', technical: 'Individually identifiable health information, protected under health-privacy law such as HIPAA.' },
  { id: 'guardrail', term: 'Guardrail', aliases: ['guardrail', 'guardrails'], plain: 'A safety rule that stops the AI seeing or saying something it should not.', technical: 'An automated input or output control: filtering, redaction or policy checks.' },
  { id: 'redact', term: 'Redaction', aliases: ['redaction', 'redacted'], plain: 'Blacking out private details.', technical: 'Detecting sensitive spans and replacing them, here with placeholders.' },
  { id: 'placeholder', term: 'Placeholder', aliases: ['placeholders', 'placeholder'], plain: 'A stand-in like [NAME_1] that keeps the meaning of a sentence without saying who it is.', technical: 'A token substituted for an identifier; the mapping is kept in a vault for authorised re-identification.' },
  { id: 'vault', term: 'Vault', aliases: ['vault'], plain: 'A locked box that remembers which real name each stand-in replaced.', technical: 'A restricted store mapping placeholders to original identifiers, accessed only by authorised components.' },
  { id: 'deid', term: 'De-identified', aliases: ['de-identified'], plain: 'Patient details removed, so nobody can tell who the data is about.', technical: 'Data with direct and indirect identifiers removed or transformed.' },
  { id: 'smallcell', term: 'Small-cell suppression', aliases: ['small-cell suppression'], plain: 'Hiding a total when the group is so small it could point to one person.', technical: 'Withholding aggregates for groups below a threshold (here 11) to prevent re-identification.' },
  { id: 'aggregate', term: 'Aggregate', aliases: ['aggregated', 'aggregates', 'aggregate'], plain: 'A total or average instead of individual records.', technical: 'A summary statistic (count, sum, rate) computed over many rows.' },
  { id: 'untrusted', term: 'Untrusted', aliases: ['untrusted'], plain: 'Could be wrong or faked, so it is checked before it is believed.', technical: 'Outside the trust boundary: input is validated and authenticated before use.' },
  { id: 'tls', term: 'TLS / HTTPS', aliases: ['HTTPS', 'TLS'], plain: 'The padlock in your browser: nobody in between can read the connection.', technical: 'Transport Layer Security: encrypts and authenticates traffic between client and server.' },
  { id: 'selfhosted', term: 'Self-hosted', aliases: ['self-hosted'], plain: 'Running on the organisation’s own computers.', technical: 'Infrastructure operated by the organisation itself, inside its private network.' },
  { id: 'service', term: 'Service account', aliases: ['service account'], plain: 'A login for a program rather than a person, with only the access it needs.', technical: 'A non-human identity with narrowly scoped permissions, here read-only.' },
  { id: 'appendonly', term: 'Append-only', aliases: ['append-only'], plain: 'You can add entries but never change or delete them.', technical: 'An immutable log: writes only append, so history cannot be rewritten undetected.' },
  { id: 'audit', term: 'Audit log', aliases: ['audit log'], plain: 'A permanent diary of who did what, and when.', technical: 'A tamper-evident record of requests, data used, checks and decisions, kept for compliance and investigation.' },

  /* ---------- APIs and data ---------- */
  { id: 'api', term: 'API', full: 'application programming interface', aliases: ['HTTP API', 'API'], plain: 'The agreed way for one program to ask another for something.', technical: 'Defined endpoints with request and response formats, here over HTTP.' },
  { id: 'schema', term: 'Schema', aliases: ['schema'], plain: 'The expected shape of some data: which fields, and what type each one is.', technical: 'A formal structure definition used to validate requests and outputs.' },
  { id: 'ratelimit', term: 'Rate limiting', aliases: ['rate limiting'], plain: 'A cap on how many requests one person can send, so nobody overloads the system.', technical: 'Throttling requests per client per time window.' },
  { id: 'requestid', term: 'Request id', aliases: ['request id', 'run id'], plain: 'A tracking number for one request, like a parcel’s tracking code.', technical: 'A unique identifier propagated through every step and log line, used to correlate traces.' },
  { id: 'json', term: 'JSON', full: 'JavaScript Object Notation', aliases: ['JSON'], plain: 'A way to write data that computers read easily: names and values in curly brackets.', technical: 'A text format for structured data made of objects, arrays, strings, numbers and booleans.' },
  { id: 'httpstatus', term: 'HTTP status code', aliases: ['HTTP 200', 'HTTP 401', 'HTTP 403', 'HTTP 422'], plain: 'The number a web service answers with. 200 means fine; a number in the 400s means something was wrong with the request.', technical: 'Response codes: 2xx success, 4xx client error (401 not signed in, 403 not allowed, 422 invalid content), 5xx server error.' },
  { id: 'latency', term: 'Latency', aliases: ['latencies', 'latency'], plain: 'How long you wait for something to finish.', technical: 'The time from request to response, usually measured per stage and reported in milliseconds.' },
  { id: 'webhook', term: 'Webhook', aliases: ['webhook'], plain: 'An automatic “something has changed” message from one system to another.', technical: 'An HTTP request that a system sends to a registered address when an event happens.' },
  { id: 'atomic', term: 'Atomic', aliases: ['atomically', 'atomic'], plain: 'All at once or not at all, never half-finished.', technical: 'A change that other processes see either completely or not at all.' },
  { id: 'quota', term: 'Quota', aliases: ['quota'], plain: 'An allowance: how much of something you may use in a certain time.', technical: 'A usage limit per time period, set by a provider; calls beyond it are refused.' },
  { id: 'git', term: 'Git and commits', aliases: ['Git repository', 'Git', 'commit id', 'commit'], plain: 'Git keeps every version of a set of files. A commit is one saved version, with its own code.', technical: 'A distributed version-control system. A commit records a set of changes and is identified by a hash.' },
  { id: 'markdown', term: 'Markdown', aliases: ['Markdown'], plain: 'A simple way to write formatted text: a # makes a heading, a - makes a list.', technical: 'A lightweight markup language that is easy to read as plain text and converts to HTML.' },
  { id: 'seed', term: 'Seed', aliases: ['seeded', 'seed'], plain: 'A start number. The same seed always gives the same “random” numbers.', technical: 'The initial state of a pseudo-random generator; fixing it makes a run reproducible.' },
  { id: 'sql', term: 'SQL', aliases: ['SQL'], plain: 'The language used to ask a database questions.', technical: 'Structured Query Language for relational databases and warehouses.' },
  { id: 'texttosql', term: 'Text-to-SQL', aliases: ['Text-to-SQL'], plain: 'Turning a question in normal words into a database question.', technical: 'Mapping natural language to SQL; here constrained to templates over a defined metric layer.' },
  { id: 'lint', term: 'Linting', aliases: ['linting', 'linted', 'lint'], plain: 'An automatic check that something follows the safety rules before it runs.', technical: 'Static analysis against rules, here: read-only, single statement, approved views, no identifier columns, a row limit.' },
  { id: 'warehouse', term: 'Data warehouse', aliases: ['data warehouse'], plain: 'A giant, organised store of an organisation’s numbers and records.', technical: 'A central analytical database optimised for large read-only queries.' },
  { id: 'view', term: 'Governed view', aliases: ['governed views', 'governed view'], plain: 'An approved window into the data that only shows what you may see.', technical: 'A permission-controlled database view exposing filtered, de-identified or aggregated data.' },
  { id: 'endpoint', term: 'Managed endpoint', aliases: ['managed endpoint', 'endpoint'], plain: 'A model run by a cloud company that you send data to and get answers back from.', technical: 'A hosted model-serving URL on a provider platform (Vertex AI, SageMaker), versioned and scaled for you.' },

  { id: 'metric', term: 'Metric and dimension', aliases: ['metric', 'dimension'], plain: 'A metric is what you count or measure (the readmission rate); a dimension is how you split it (by department).', technical: 'A semantic-layer definition: a named measure with a fixed formula, grouped by approved dimensions over a period.' },

  /* ---------- products named on the map ---------- */
  { id: 'fastapi', term: 'FastAPI', aliases: ['FastAPI'], plain: 'A popular toolkit for building the “main entrance” of a Python program.', technical: 'A Python web framework for HTTP APIs that validates requests from type hints.' },
  { id: 'django', term: 'Django', aliases: ['Django'], plain: 'Another popular Python toolkit for building websites and the systems behind them.', technical: 'A full-featured Python web framework: routing, database models, authentication and an admin site.' },
  { id: 'chromadb', term: 'ChromaDB', aliases: ['ChromaDB'], plain: 'A ready-made vector database: a library program that finds text by meaning.', technical: 'An open-source embedding database with collections, metadata filters and HNSW search.' },
  { id: 'bigquery', term: 'BigQuery', aliases: ['BigQuery'], plain: 'Google’s cloud service for storing huge tables and asking questions of them.', technical: 'Google Cloud’s serverless data warehouse, queried with SQL.' },
  { id: 'snowflake', term: 'Snowflake', aliases: ['Snowflake'], plain: 'Another company’s cloud service for storing huge tables and asking questions of them.', technical: 'A cloud data warehouse with separate storage and compute, queried with SQL.' },
  { id: 'huggingface', term: 'Hugging Face', aliases: ['Hugging Face Transformers', 'Hugging Face'], plain: 'A website and toolkit where people share ready-made AI models to download and adapt.', technical: 'A model hub plus the Transformers library for loading, fine-tuning and serving pre-trained models.' },
  { id: 'pytorch', term: 'PyTorch', aliases: ['PyTorch'], plain: 'A popular toolkit for building and training AI models.', technical: 'An open-source deep-learning framework: tensors, automatic gradients and GPU training.' },
  { id: 'react', term: 'React', aliases: ['React'], plain: 'A popular toolkit for building web pages you can click around in.', technical: 'A JavaScript library for building user interfaces from components.' },
  { id: 'sqlite', term: 'SQLite', aliases: ['SQLite'], plain: 'A small database that fits in a single file.', technical: 'An embedded relational database engine that runs inside the application, without a server.' },
  { id: 'vertexai', term: 'Vertex AI', aliases: ['Vertex AI'], plain: 'Google’s cloud service for running AI models.', technical: 'Google Cloud’s ML platform: training, model registry, endpoints and hosted foundation models.' },
  { id: 'sagemaker', term: 'SageMaker', aliases: ['SageMaker'], plain: 'Amazon’s cloud service for training and running AI models.', technical: 'The AWS ML platform for training, hosting and monitoring models behind endpoints.' },
  { id: 'bedrock', term: 'Amazon Bedrock', aliases: ['Amazon Bedrock'], plain: 'Amazon’s cloud service for using ready-made large language models.', technical: 'An AWS service offering foundation models through one API, with private connectivity.' },

  /* ---------- models, training and measurement ---------- */
  { id: 'finetune', term: 'Fine-tuning', aliases: ['fine-tuning', 'fine-tuned', 'fine-tune'], plain: 'Giving a general AI extra training for one specific job.', technical: 'Continuing to train a pre-trained model on task-specific labelled data.' },
  { id: 'heldout', term: 'Held-out set', aliases: ['held-out set', 'held-out'], plain: 'Examples kept aside and never used for training, so the test is fair.', technical: 'Evaluation data excluded from training to estimate performance on unseen inputs.' },
  { id: 'inference', term: 'Inference', aliases: ['inference'], plain: 'Using a trained model to make a new guess.', technical: 'Running a trained model on new inputs to produce outputs.' },
  { id: 'tokencls', term: 'Token classification', aliases: ['token classification'], plain: 'Labelling each word: is it a medicine, a diagnosis, or nothing special?', technical: 'Assigning a label to every token; adjacent labelled tokens are merged into entities (named-entity recognition).' },
  { id: 'span', term: 'Span', aliases: ['character offsets', 'spans'], plain: 'The exact place in the text a fact came from: where it starts and where it ends.', technical: 'Start and end character offsets of an extracted value in the source text, so it can be verified.' },
  { id: 'confidence', term: 'Confidence', aliases: ['confidence'], plain: 'How sure the model is, from 0 (guessing) to 1 (certain).', technical: 'A model score for a prediction, compared against a threshold to decide on review.' },
  { id: 'feature', term: 'Feature', aliases: ['features', 'feature'], plain: 'A clue the model uses for its guess, such as the distance or the rain.', technical: 'An input variable of a model, computed from raw data by a fixed definition.' },
  { id: 'featurestore', term: 'Feature store', aliases: ['feature store'], plain: 'The place that keeps all the clues and the exact recipe for each one.', technical: 'A store for feature values and definitions, shared by training and serving so that both compute them the same way.' },
  { id: 'label', term: 'Label', aliases: ['labels', 'label'], plain: 'The right answer for a past example, such as “this order was late”.', technical: 'The known outcome a supervised model learns to predict, and is scored against.' },
  { id: 'supervised', term: 'Supervised learning', aliases: ['supervised learning'], plain: 'Learning from examples whose right answers are already known.', technical: 'Fitting a model to pairs of inputs and labels so that it generalises to new inputs.' },
  { id: 'logreg', term: 'Logistic regression', aliases: ['logistic regression'], plain: 'A simple model that adds up the clues, each with its own weight, and turns the sum into a chance between 0 and 100%.', technical: 'A linear model whose weighted sum of features passes through a sigmoid to give a probability.' },
  { id: 'sigmoid', term: 'Sigmoid', aliases: ['sigmoid'], plain: 'A formula that squeezes any number into a chance between 0 and 1.', technical: 'σ(x) = 1 / (1 + e^−x), an S-shaped curve.' },
  { id: 'gradient', term: 'Gradient descent', aliases: ['gradient descent'], plain: 'Learning in small steps: see how wrong you are, adjust a little, repeat.', technical: 'An optimiser that repeatedly moves the weights against the gradient of the loss.' },
  { id: 'logloss', term: 'Log loss', aliases: ['log loss'], plain: 'Penalty points for wrong guesses, with extra points for being wrong and very sure. Lower is better.', technical: 'The mean negative log-likelihood of the true labels under the predicted probabilities; what training minimises.' },
  { id: 'standardise', term: 'Standardising', aliases: ['standardised', 'standardise'], plain: 'Bringing all clues to the same size, so that kilometres and minutes can be compared.', technical: 'Subtracting the mean and dividing by the standard deviation, both learned from the training data.' },
  { id: 'median', term: 'Median', aliases: ['medians', 'median'], plain: 'The value in the middle when you line everything up by size.', technical: 'The 50th percentile; less affected by extreme values than the mean.' },
  { id: 'bootstrap', term: 'Bootstrap', aliases: ['bootstrap resamples', 'bootstrap'], plain: 'Giving each model a slightly different mix of the same examples, so that they don’t all learn the same thing.', technical: 'Sampling the training rows with replacement to create several varied training sets.' },
  { id: 'ensemble', term: 'Ensemble', aliases: ['ensemble members', 'ensemble'], plain: 'Several models that each make a guess. Together they are more reliable than one alone.', technical: 'A group of models whose outputs are combined, here by taking the mean.' },
  { id: 'band', term: 'Uncertainty band', aliases: ['uncertainty band'], plain: 'The range the right number probably lies in. A wide band means the model isn’t sure.', technical: 'Here the ensemble mean ± 1.28 standard deviations, roughly an 80% interval if the errors are normally distributed.' },
  { id: 'threshold', term: 'Threshold', aliases: ['thresholds', 'threshold'], plain: 'The cut-off: from this number on, the answer changes from no to yes.', technical: 'The value a score is compared with to turn it into a decision. Moving it trades missed cases against false alarms.' },
  { id: 'skew', term: 'Training/serving skew', aliases: ['training/serving skew'], plain: 'When the clues are worked out differently at work than they were in training. The guesses get worse, and no error shows up.', technical: 'A mismatch between how features are computed in training and in production.' },
  { id: 'modelregistry', term: 'Model registry', aliases: ['model registry'], plain: 'A shelf with every version of a model, its test results, and a label on the one in use.', technical: 'A versioned store of trained models with metrics, origin and aliases such as “production”.' },
  { id: 'rollback', term: 'Rollback', aliases: ['rollback'], plain: 'Going back to the version that worked before.', technical: 'Restoring the previous release, here by pointing the production alias at the earlier version.' },
  { id: 'timeseries', term: 'Time-series forecasting', aliases: ['time-series forecasting'], plain: 'Predicting future numbers from the same numbers in the past.', technical: 'Modelling a sequence of observations over time to predict future values.' },
  { id: 'interval', term: 'Prediction interval', aliases: ['prediction interval'], plain: 'A likely range (“between 180 and 220”), not just one number.', technical: 'A range expected to contain a future observation with a stated probability, here 80%.' },
  { id: 'coverage', term: 'Interval coverage', aliases: ['interval coverage'], plain: 'How often the real number landed inside the predicted range.', technical: 'The share of backtest points whose actual value fell within the prediction interval.' },
  { id: 'backtest', term: 'Backtest', aliases: ['backtesting', 'backtest'], plain: 'Pretending the past is the future, then checking the guesses against what really happened.', technical: 'Rolling-origin evaluation: forecast each past point using only earlier data, then score the errors.' },
  { id: 'mape', term: 'MAPE', full: 'mean absolute percentage error', aliases: ['MAPE'], plain: 'On average, how far off the forecast was, as a percentage.', technical: 'The mean of |actual − forecast| ÷ actual, expressed as a percentage.' },
  { id: 'baseline', term: 'Baseline', aliases: ['baseline'], plain: 'A simple method to beat. If the clever one is not better, it is not worth using.', technical: 'A naive reference model (for example last week’s value) used as the bar for deployment.' },
  /* ---------- evaluation and quality ---------- */
  { id: 'evaluation', term: 'Evaluation (evals)', aliases: ['evaluation harness', 'evaluation', 'evals'], plain: 'Measuring how good the AI’s answers are, using tests whose right answers are known.', technical: 'Systematic scoring of outputs against labelled expectations or rubrics. A harness runs the test suites and collects the scores per suite, per case and per version.' },
  { id: 'golden', term: 'Golden dataset', aliases: ['golden dataset', 'golden test set'], plain: 'A practice exam for the AI: test questions whose right answers people agreed in advance.', technical: 'A curated, versioned set of labelled inputs with expected outputs; the fixed benchmark for offline evaluation and regression tests.' },
  { id: 'offline', term: 'Offline evaluation', aliases: ['offline evaluation'], plain: 'Testing the AI on the practice exam before a change goes live, away from real users.', technical: 'Evaluation on a fixed labelled dataset before deployment, usually in CI, comparing a candidate with the current version.' },
  { id: 'online', term: 'Online evaluation', aliases: ['online evaluation'], plain: 'Marking a sample of real answers after the AI is live.', technical: 'Scoring live traffic (sampled traces and user feedback) to catch quality changes that offline tests miss.' },
  { id: 'judge', term: 'LLM-as-judge', aliases: ['LLM-as-judge', 'LLM judge'], plain: 'A second AI marks answers against a written marking guide. People check that its marks agree with theirs.', technical: 'A model prompted with a rubric to score outputs on criteria a rule cannot measure; validated by agreement with human labels, and watched for biases such as favouring long answers.' },
  { id: 'regression', term: 'Regression test', aliases: ['regression tests', 'regression test', 'regressions', 'regression'], plain: 'Running the old tests again after a change, to make sure nothing that used to work is now broken.', technical: 'A test that re-checks previously correct behaviour. A regression is a case that passed before the change and fails after it.' },
  { id: 'releasegate', term: 'Release gate', aliases: ['release gate'], plain: 'A rule that decides whether a new version may go live.', technical: 'An automated pass or fail step in the delivery pipeline: every metric at or above its threshold and no regressions, or the release is blocked.' },
  { id: 'ci', term: 'CI', full: 'continuous integration', aliases: ['CI'], plain: 'A robot that runs all the tests every time someone changes the system.', technical: 'Every change triggers an automated build and test run before it can be merged or released.' },
  { id: 'recall', term: 'Recall', aliases: ['recall@k', 'recall'], plain: 'Of everything it should have found, how much it actually found.', technical: 'True positives ÷ (true positives + false negatives). Recall@k: the share of queries whose relevant item is in the top k results.' },
  { id: 'precision', term: 'Precision', aliases: ['precision'], plain: 'Of all the warnings, how many were right.', technical: 'True positives ÷ (true positives + false positives).' },
  { id: 'auc', term: 'AUC', full: 'area under the ROC curve', aliases: ['AUC'], plain: 'How well a model tells the two groups apart: 1 is perfect, 0.5 is no better than tossing a coin.', technical: 'The probability that a randomly chosen positive example gets a higher score than a randomly chosen negative one.' },
  { id: 'psi', term: 'PSI', full: 'population stability index', aliases: ['population stability index', 'PSI'], plain: 'A number for how much some data has changed. Below 0.1 is normal; above 0.25 something has happened.', technical: 'Σ (new share − old share) × ln(new share ÷ old share) over bins; it compares two distributions.' },
  { id: 'faithfulness', term: 'Faithfulness', aliases: ['faithfulness', 'groundedness'], plain: 'Does the answer only say what its sources say?', technical: 'The degree to which every claim in a generated answer is supported by the context it was given; measured with claim-level checks or a judge.' },
  { id: 'drift', term: 'Drift', aliases: ['drift detection', 'drift'], plain: 'Real questions or data slowly change, so an AI that passed its tests starts doing worse.', technical: 'A shift in input distribution or model behaviour over time, detected by comparing live metrics with the release baseline.' },
  { id: 'trace', term: 'Trace', aliases: ['production traces', 'traces', 'trace'], plain: 'The full record of one real request: the question, every step and the answer.', technical: 'A structured record of one request through the system (inputs, intermediate steps, outputs, timings), used for debugging and online evaluation.' },
  { id: 'labels', term: 'Human labels', aliases: ['human labels', 'reviewer labels', 'labelled cases'], plain: 'Right answers written or checked by people.', technical: 'Ground-truth annotations made by people, used to score outputs and to validate automated judges.' },

  { id: 'tdist', term: 't-distribution', aliases: ['t-distribution'], plain: 'A rule of thumb that widens the range when there are only a few past examples to go on.', technical: 'Student’s t; its quantile (1.638 for 80% with 3 degrees of freedom) scales the interval for small samples.' },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BY_ALIAS = new Map<string, GlossTerm>();
GLOSSARY.forEach((g) => g.aliases.forEach((a) => BY_ALIAS.set(a.toLowerCase(), g)));
const ALIASES = [...BY_ALIAS.keys()].sort((a, b) => b.length - a.length);
// A whole-word match without a look-behind (older Safari does not support it): the first group is the character
// before the word, or the start of the text.
const PATTERN = new RegExp(`(^|[^A-Za-z0-9-])(${ALIASES.map(escape).join('|')})(?![A-Za-z0-9])`, 'gi');

export interface TextPart {
  text: string;
  term?: GlossTerm;
}

/** Split a text into plain parts and glossary terms. Only the first use of each term is marked, at most `max` terms. */
export function glossParts(text: string, max = 8): TextPart[] {
  const parts: TextPart[] = [];
  const used = new Set<string>();
  let last = 0;
  for (const m of text.matchAll(PATTERN)) {
    const term = BY_ALIAS.get(m[2].toLowerCase());
    if (!term || used.has(term.id) || used.size >= max) continue;
    const start = (m.index ?? 0) + m[1].length;
    used.add(term.id);
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: m[2], term });
    last = start + m[2].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
