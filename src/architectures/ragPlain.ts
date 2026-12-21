import type { Layers, PlainScenario } from '../core/types';
import type { PlainSteps } from './plain';

/** The document assistant in everyday words, next to the technical ones: components, zones, walkthroughs and steps. */
export const RAG_LAYERS: Record<string, Layers> = {
  docs: {
    icon: '📁', title: 'The help pages',
    plain: 'The company’s own help pages. Answers may only come from here, so when a page changes, the answers change too.',
    like: 'The textbook for an open-book exam: everything you write has to come from it.',
    technical: 'Markdown files in a Git repository, owned by the docs team. Every merge gets a commit id, which becomes the version of the content. The index is a copy that can be rebuilt at any time.',
  },
  validate: {
    icon: '🧹', title: 'Tidy and check',
    plain: 'Looks over every page before it is used. Does it have a title and a date? Did somebody leave a password in it by mistake?',
    like: 'Washing the vegetables and throwing out the bad ones before anyone starts cooking.',
    technical: 'Parse check, required fields, a scan for secrets, whitespace normalisation, and a hash per document so the next build can skip unchanged files.',
  },
  chunk: {
    icon: '✂️', title: 'Cut into pieces',
    plain: 'Cuts each page into short pieces, so a search can point at the exact spot. Neighbouring pieces share a few words, so no sentence gets lost in the cut.',
    like: 'Cutting a long film into clips, where each clip starts just before the last one ended.',
    technical: 'Fixed-size chunking: 45-word windows with 10 words of overlap. Each chunk gets a stable id (document#cN) and a hash of its text, so later builds redo only what changed.',
  },
  embed: {
    icon: '📍', title: 'Meaning mapper',
    plain: 'Gives every piece of text a spot on a map of meanings. Texts about the same thing land close together, even when they use different words.',
    like: 'Placing songs on a map by mood: two sad songs end up side by side, whatever they are called.',
    technical: 'An embedding model turns text into a fixed-length vector, scaled to length 1. Chunks and questions must use the same model version. This demo uses a hand-made lexicon of 8 concepts in place of a trained model.',
  },
  keyword: {
    icon: '🔤', title: 'Word index',
    plain: 'A list of every word and the pieces of text it appears in. Perfect for exact things, such as an error code or a product name.',
    like: 'The index at the back of a book: look up a word, get the page numbers.',
    technical: 'An inverted index: each term points to the chunks that contain it and how often. BM25 scores the matches; rare terms and short chunks count for more.',
  },
  vector: {
    icon: '🗺️', title: 'Meaning map',
    plain: 'Remembers the spot of every piece of text on the map of meanings, and finds the pieces closest to a question.',
    like: 'A phone map that shows the nearest cafés, except that “near” means “about the same thing”.',
    technical: 'A vector store with one embedding per chunk, in a read-only index version. It returns the nearest neighbours of the query vector by cosine similarity. Large systems use an approximate index such as HNSW.',
  },
  client: {
    icon: '💬', title: 'The help chat',
    plain: 'Where you type your question and read the answer. Small numbers in the answer lead to the page each fact came from.',
    like: 'The chat bubble in the corner of a shop’s website.',
    technical: 'A browser or API client. It sends the question over HTTPS with a bearer token and turns each [n] in the answer into a link. Everything it sends is treated as untrusted.',
  },
  gateway: {
    icon: '🚪', title: 'Main entrance',
    plain: 'Checks your digital pass before anything else happens, and makes sure nobody asks too many questions per minute.',
    like: 'The ticket gate at a station: no valid ticket, no entry.',
    technical: 'An API gateway: it ends the TLS connection, verifies the signature and expiry of the JWT, checks its scope (docs:ask), applies rate limiting and assigns a request id.',
  },
  orch: {
    icon: '🧭', title: 'The planner',
    plain: 'Reads the question, picks out the words that matter and decides what to search for.',
    like: 'A librarian who listens to your question first, and then decides which shelves to try.',
    technical: 'The orchestrator validates the request, tokenises the question for keyword search, embeds it for semantic search, and builds the search plan: which searches to run and how many results to ask for.',
  },
  retriever: {
    icon: '🔎', title: 'Page finder',
    plain: 'Searches in two ways at once, by exact words and by meaning, and puts both result lists together. If nothing fits well enough, it says so and stops.',
    like: 'Asking two friends for a restaurant tip and picking the place that is high on both lists.',
    technical: 'Hybrid retrieval: BM25 and vector search run side by side and RRF merges the two rankings. An evidence gate (BM25 ≥ 2 or cosine ≥ 0.45) decides whether to continue with the top 3 chunks or to abstain.',
  },
  assembler: {
    icon: '📎', title: 'Packs the pages',
    plain: 'Puts the best pieces in order, numbers them, and adds the rules for the AI: use only these, and say where each fact is from.',
    like: 'Handing a classmate three numbered photocopies and saying: “Answer from these, nothing else.”',
    technical: 'Builds the prompt: instructions plus numbered chunks with title, path and date. Repeated overlap is removed, and sources are added until the word budget is used up.',
  },
  llm: {
    icon: '✍️', title: 'The AI writer',
    plain: 'An AI that writes the answer in normal sentences, using only the pieces it was handed. It names the source of every sentence.',
    like: 'A quick writer with the right pages open on the desk, who may not write from memory.',
    technical: 'A third-party LLM behind an API. It returns structured JSON: a list of claims, each with the source numbers it relies on. In this demo its output is written by hand.',
  },
  validator: {
    icon: '✅', title: 'Answer checker',
    plain: 'Checks the AI’s work before you see it. Does each source exist, and does it really say that? Sentences that fail are taken out or marked.',
    like: 'A teacher who looks up every footnote in an essay.',
    technical: 'Output validation: parse the JSON, check that every citation exists in the context that was sent, and that at least 70% of a claim’s content words appear in the cited chunk. Unsupported claims are dropped or flagged.',
  },
  trace: {
    icon: '📝', title: 'Diary of runs',
    plain: 'Writes down what happened with every question: what was found, what the AI saw and how long it took. This is where you look when an answer was wrong.',
    like: 'The flight recorder in an aeroplane.',
    technical: 'One trace per request id, timed stage by stage, with the versions used (index, embedding model, prompt, LLM), the retrieved chunks and scores, the latency and the user’s feedback.',
  },
  evals: {
    icon: '💯', title: 'Exam marker',
    plain: 'Regularly asks the assistant questions with known answers and marks the replies, so people notice when it gets worse.',
    like: 'A regular practice test that shows whether you still know your stuff.',
    technical: 'Scheduled evaluation: test questions are replayed against the current index and scored for groundedness and correctness. Scores are charted by index and prompt version, and a drop raises an alert.',
  },
};

export const RAG_ZONES: Record<string, string> = {
  'z-src': 'The source',
  'z-index': 'Getting the pages ready',
  'z-data': 'Two ways to look things up',
  'z-client': 'You',
  'z-app': 'Answering the question',
  'z-llm': 'Outside',
  'z-ops': 'Keeping watch',
};

export const RAG_SUMMARY = 'A help chat for a made-up company called Kestrel. It answers questions from the company’s own help pages and shows which page each fact came from. If the pages don’t have the answer, it says so.';

const ASK = 'Ask a question';
const NO = 'When it says no, or isn’t sure';
const BEHIND = 'Behind the scenes';

export const RAG_NAMES: Record<string, PlainScenario> = {
  ask: { icon: '💬', title: 'An answer with proof', tech: 'RAG with citations', group: ASK, next: 'no-evidence', blurb: 'Someone asks how long their old key keeps working. The assistant finds the right pages, an AI writes the answer, and every sentence is checked.' },
  'no-evidence': { icon: '🤷', title: 'It doesn’t know', tech: 'Evidence gate, abstention', group: NO, next: 'expired-token', blurb: 'Someone asks about something the help pages never mention. The assistant says so, and doesn’t make something up.' },
  'expired-token': { icon: '⛔', title: 'The pass has run out', tech: 'Expired token (HTTP 401)', group: NO, next: 'index', blurb: 'The question is fine, but the digital pass ran out overnight. The main entrance turns it away before anything else happens.' },
  index: { icon: '🧰', title: 'Getting the pages ready', tech: 'Index build', group: BEHIND, next: 'ops', blurb: 'What has to happen before the first question: the help pages are cut up and filed in two ways. Weeks later, one page changes.' },
  ops: { icon: '🕵️', title: 'Why was this answer old?', tech: 'Stale-index incident', group: BEHIND, blurb: 'The assistant gave an out-of-date answer. Someone follows the clues back to the cause and repairs it.' },
};

export const RAG_STEPS: PlainSteps = {
  /* ---------- getting the pages ready ---------- */
  'Start from the source of truth': {
    title: 'Start with the help pages',
    text: 'It begins with the company’s own help pages, just 4 of them here. A timer starts the job; nobody has asked a question yet.',
    data: 'The list of pages: where each one is, when it last changed, how long it is, and a code for that exact version (“commit”).',
  },
  'Send files to validation': {
    title: 'The pages go off to be checked',
    text: 'The pages are sent to the part that prepares them. A version code goes along, so it is always clear which version an answer came from.',
    moves: 'help pages + version code',
    data: 'The note that travels with the pages: the name of the job, the version code (“commit”) and the list of files.',
  },
  'Validate and clean': {
    title: 'Is anything wrong with a page?',
    text: 'Every page needs a title and a date, and must not contain a password by accident. A fingerprint of each page shows later whether it changed.',
    data: 'One block per page. “true” means the check passed, “clean” means no password was found, and “content_hash” is the fingerprint.',
  },
  'Pass validated documents to the chunker': {
    title: 'Good pages move on',
    text: 'Only pages that passed every check go on. A page that failed would be put on a list and left out.',
    moves: 'checked pages',
    data: 'What the computer knows about one page: its name, where it is, when it last changed and how many words it has.',
  },
  'Cut into overlapping chunks': {
    title: 'Cut the page into small pieces',
    text: 'The page about keys becomes 4 pieces of up to 45 words. Neighbours share 10 words, so a sentence on the edge is whole in at least one of them.',
    data: 'One row per piece: which words of the page it holds, how it starts, and its fingerprint.',
  },
  'Send chunks to the embedder': {
    title: 'Every piece goes to the meaning mapper',
    text: 'Each piece of text is sent on, so that it can later be found by what it means, not only by the words it uses.',
    moves: 'pieces of text',
    data: 'One piece: its name, the page it is from, which words it holds, and the text itself.',
  },
  'Embed each chunk': {
    title: 'Give each piece a spot on the map',
    text: 'The meaning mapper scores what each piece is about. This one scores high on “expiry” and “credential”: it is about keys that run out.',
    data: 'One row per topic. A higher number means the piece is more about that topic; 0 means not at all.',
  },
  'Store vectors': {
    title: 'Save the spots on the meaning map',
    text: 'All the spots are saved on the meaning map under a new version number. This part of the system is private: people outside can’t reach it.',
    moves: 'spots on the map',
    data: 'One saved spot: the piece it belongs to, and the list of numbers that says where it is (“vector”).',
  },
  'Feed the keyword indexer': {
    title: 'The same pieces go to the word index',
    text: 'Each piece is also broken up into single words. Small words like “the” are left out, and “keys” becomes “key”.',
    moves: 'single words',
    data: 'The first words of one piece, after tidying up.',
  },
  'Build the inverted index': {
    title: 'Build the word index',
    text: 'For every word, the index says which pieces contain it. To find “rotate”, the computer goes straight to 2 pieces and skips the rest.',
    data: 'One row per word. “df” is how many pieces contain it. After the arrow come those pieces, and how often the word is in each.',
  },
  'Publish index v42 atomically': {
    title: 'Switch to the new version in one go',
    text: 'The word index and the meaning map are both complete, so the assistant switches to them in one move. No question ever meets a half-finished one.',
    data: 'The label on the finished version: its number, when it was made, and how many pages and pieces are inside.',
  },
  'Later: a document is edited': {
    title: 'Weeks later, someone edits a page',
    text: 'A writer changes one sentence: the old key now works for 48 hours, not 24. The changed page is sent off right away, on its own.',
    moves: 'the changed page',
    data: 'The change itself. The line with “-” is the old sentence, and the line with “+” is the new one.',
  },
  'Re-chunk and re-embed only what changed': {
    title: 'Redo only the piece that changed',
    text: 'The fingerprints show that just 1 piece is different. Only that one is prepared again; the other 12 are reused.',
    data: 'The plan: which piece changed, how many are reused and how many are done again.',
  },
  'Publish index v43': {
    title: 'The new version goes live',
    text: 'New questions use the new version straight away. Questions that were already running finish on the old one, so nothing breaks halfway.',
    data: 'The label on the new version. Compare it with the earlier one: the version number and the date are different.',
  },

  /* ---------- someone asks ---------- */
  'The user asks a question': {
    title: 'Someone asks a question',
    text: 'The question goes from the help chat to the main entrance over a locked connection, together with a digital pass that shows who is asking.',
    moves: 'question + digital pass',
    data: 'The message as computers see it. “Authorization” is the digital pass, and the question is at the bottom.',
  },
  'Gateway checks identity and access': {
    title: 'Is the pass still good?',
    text: 'The main entrance checks the pass, what it allows, and how many questions came this minute. Then the question gets a tracking number.',
    moves: 'checked question',
    data: 'The question’s paperwork: its tracking number (“request_id”), what the pass allows (“scopes”) and how much of the limit is used.',
  },
  'no-evidence: Gateway checks identity and access': {
    title: 'Is the pass still good?',
    text: 'The main entrance checks the pass, what it allows, and how many questions came this minute. Then the question gets a tracking number.',
    moves: 'checked question',
    data: 'The question with its tracking number (“request_id”) and the account it belongs to.',
  },
  'ask: Orchestrator analyses the question': {
    title: 'What is this question about?',
    text: 'The planner prepares the question for both searches. It picks out the words that matter, and finds the question’s spot on the meaning map.',
    data: 'On top, the words that matter. Below, what the question is about: mostly “credential” and “renewal”, so keys and changing them.',
  },
  'no-evidence: Orchestrator analyses the question': {
    title: 'Nothing here rings a bell',
    text: 'The planner picks out the words that matter, but none of them has a place on the meaning map. A first hint that the pages may not cover this.',
    data: 'On top, the words that matter. Below, the spot on the meaning map: “all zeros” means it has none.',
  },
  'Send a search plan to the retriever': {
    title: 'Send the page finder off',
    text: 'The planner tells the page finder which words to look for, which version to search and how many results to bring back.',
    moves: 'what to look for',
    data: 'The search order: the words to look for (“terms”), how many results to bring (“top_n”) and which version to search.',
  },
  'Keyword search: BM25 query': {
    title: 'Search 1: by exact words',
    text: 'The page finder looks up each word in the word index. The index was made long before anyone asked, and now it saves time.',
    moves: 'words to look up',
    data: 'One block per word. “df” says how many pieces contain it. A high “idf” means the word is rare, so it counts for more.',
  },
  'no-evidence: Keyword search: BM25 query': {
    title: 'Search 1: by exact words',
    text: 'The page finder looks up each word in the word index. The index was made long before anyone asked, and now it saves time.',
    moves: 'words to look up',
    data: 'One block per word. “df” says how many pieces contain it: three of the four words are in none of them.',
  },
  'BM25 results come back': {
    title: 'The word index answers',
    text: 'Pieces that contain more of the rare words get a higher score. One piece about changing keys is clearly ahead.',
    moves: 'best word matches',
    data: 'The ranking. “bm25” is the score, and the last column shows which words matched.',
  },
  'Semantic search: vector query': {
    title: 'Search 2: by meaning',
    text: 'The question’s spot goes to the meaning map, which looks for the pieces closest to it. Both must use the same map, or “close” means nothing.',
    moves: 'the question’s spot',
    data: 'The question as a list of numbers (“vector”), and the version of the map it belongs to.',
  },
  'no-evidence: Semantic search: vector query': {
    title: 'Search 2: by meaning',
    text: 'The meaning map is asked as well. But this question has no spot on the map, so there is nothing to measure from.',
    moves: 'a question without a spot',
    data: 'The question as a list of numbers (“vector”). They are all 0: the map knows none of its words.',
  },
  'Cosine results come back': {
    title: 'The meaning map answers',
    text: 'The closer a piece is to the question, the higher its score; 1.0 would be a perfect match. The same piece about changing keys wins again.',
    moves: 'closest pieces',
    data: 'The ranking by closeness. “cosine” is the score: the nearer to 1, the closer in meaning.',
  },
  'Fuse the two rankings': {
    title: 'Put both lists together',
    text: 'A piece that is high on both lists goes to the top. Then the page finder asks: is this good enough to answer from? Here it is.',
    data: 'One row per piece: its place on the word list, its place on the meaning list, and the combined score (“rrf”).',
  },
  'Send the best chunks onward': {
    title: 'Keep the best 3 pieces',
    text: 'The 3 best pieces go on. Everything else is dropped, so the AI only gets what matters for this question.',
    moves: 'the 3 best pieces',
    data: 'The three winners, with their combined score and their length in words.',
  },
  'Assemble the model input': {
    title: 'Pack everything for the AI',
    text: 'The pieces are numbered 1, 2 and 3 and get the name of their page. On top go the rules: use only these, and say where each fact is from.',
    data: 'Everything the AI gets to see: first the rules, then the numbered pieces, then the question.',
  },
  'Send the prompt to the language model': {
    title: 'Hand it to the AI writer',
    text: 'The AI belongs to another company, so this leaves our own network. Only the question and the chosen pieces go along.',
    moves: 'rules + pieces + question',
    data: 'The settings for the AI. “temperature” 0 means it always picks the most likely words; “max_output_tokens” limits the length.',
  },
  'The model returns a structured result': {
    title: 'The AI writes the answer',
    text: 'The AI answers in three short sentences and names the source of each one. In this demo a person wrote them: no real AI is asked.',
    moves: 'answer + its sources',
    data: 'Each block is one sentence (“text”) and the number of the piece it came from (“sources”).',
  },
  'Verify every citation': {
    title: 'Does the page really say that?',
    text: 'The answer checker looks up every source and compares it with the sentence. All three sentences match, so the answer may go out.',
    data: 'One row per sentence. “support” shows how many of its words are in the source. At least 0.7 is needed.',
  },
  'Return the answer with citations': {
    title: 'You get the answer, with sources',
    text: 'The answer appears in the help chat. Each small number is a link, so you can read the original page yourself.',
    moves: 'answer + links',
    data: 'What the help chat receives: the answer, the list of its sources (“citations”) and the tracking number.',
  },
  'Record the trace': {
    title: 'Write it in the diary',
    text: 'In the background, the diary of runs notes what was found, which versions were used and how long it took. It helps when someone asks “why?” later.',
    moves: 'what happened + how long',
    data: 'The diary page for this question: the versions used, the pieces found and the time each part took.',
  },

  /* ---------- it doesn't know ---------- */
  'BM25 results come back: weak': {
    title: 'Only a weak match',
    text: 'Just one word matches: “Kestrel”, the company’s own name. Most pieces contain it, so it says nothing about the question.',
    moves: 'weak matches',
    data: 'The ranking by exact words. Every score is below 1; a good match needs at least 2.',
  },
  'Vector results come back: nothing': {
    title: 'Nothing close on the map',
    text: 'Without a spot there are no neighbours. The meaning map comes back with an empty list.',
    moves: 'nothing found',
    data: 'An empty list: no piece is close to the question.',
  },
  'Evidence gate refuses': {
    title: 'Better no answer than a wrong one',
    text: 'Both searches are far too weak, so the page finder stops here. The AI writer is never asked, so it can’t make anything up.',
    data: 'What each search scored (“best”), what it needed (“needs”), and the result.',
  },

  /* ---------- the pass has run out ---------- */
  'The request arrives with an old token': {
    title: 'A question with an old pass',
    text: 'The page was left open overnight, and the digital pass that belongs to it has run out. The person hasn’t noticed yet.',
    moves: 'question + old pass',
    data: 'The message as computers see it. “Authorization” is the digital pass; this one has expired.',
  },
  'Gateway rejects the token': {
    title: 'Turned away at the entrance',
    text: 'The pass is real, but too old. The question stops right here: nothing is searched, no AI is asked and nothing is spent.',
    data: 'The check of the pass. The signature is valid, but “exp” (when it ends) is earlier than “now”.',
  },

  /* ---------- why was this answer old? ---------- */
  'A nightly eval flags a regression': {
    title: 'Last night’s test went wrong',
    text: 'Every night the assistant answers a set of test questions. One answer is now wrong: the one about how long an old key keeps working.',
    data: 'One row per test question. “FAIL” means the answer doesn’t match today’s help page. “index” is the version that was searched.',
  },
  'Open the trace for the failing case': {
    title: 'Look it up in the diary',
    text: 'Every answer has its page in the diary of runs. It shows which pieces were found and which version was searched.',
    moves: 'tracking number',
    data: 'The diary page of the wrong answer. “index_version” is the version it searched.',
  },
  'Inspect what retrieval returned': {
    title: 'Did it find the right piece?',
    text: 'Yes. The search found the right piece, and the answer repeats it correctly. So the next question is: is that piece itself out of date?',
    data: 'The piece the answer was based on. It still says 24 hours.',
  },
  'Compare with the source of truth': {
    title: 'The page has changed since',
    text: 'The help page now says 48 hours, but the assistant still searches a copy that says 24. The copy is old.',
    data: 'Two rows: the copy the assistant searches, and the page as it is today. Compare the last column.',
  },
  'Find why the update never arrived': {
    title: 'Why did the update get lost?',
    text: 'The log shows it. The change arrived, but the meaning mapper had used up its allowance, so the update failed. Nobody was told.',
    data: 'The log, line by line. “EMBED_QUOTA_EXCEEDED” means the allowance was used up; “alert=none” means nobody got a warning.',
  },
  'Fix: re-index the changed file': {
    title: 'Send the changed page again',
    text: 'The allowance is raised and the changed page is sent once more. This time it works, and the new version is live within seconds.',
    moves: 'the changed page, again',
    data: 'The log again: 1 piece done again, 12 reused, and the new version published.',
  },
  'Verify, and prevent a repeat': {
    title: 'Check it, and set an alarm',
    text: 'The test question gets the right answer now. A new alarm goes off when an update fails, and a new test notices when the copy is out of date.',
    data: 'The test result after the repair, and the two safeguards that were added.',
  },
};
