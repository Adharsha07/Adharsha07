/** The hands-on tools (interactive widgets) in everyday words, used wherever the site points to one. The tool itself shows the technical name. */
export interface Tool {
  name: string;
  /** What to do, and what to watch. */
  hint: string;
}

export const TOOLS: Record<string, Tool> = {
  'health.rbac': { name: 'Who may do what?', hint: 'Pick a square to see what each job may use, and why.' },
  'health.phi': { name: 'Hide the names in a sentence', hint: 'Type a sentence about a patient and watch the private parts get covered.' },
  'health.intent': { name: 'Which department gets your question?', hint: 'Type any question and see which clue words decide where it goes.' },
  'health.review': { name: 'When must a person look?', hint: 'Change what the answer would do, or how sure the AI is, and see when a person has to step in.' },
  'health.claim': { name: 'Try to cheat the app', hint: 'Pretend to be somebody else, and see which part of the message the system believes.' },
  'health.guess': { name: 'Beat the forecast', hint: 'How many patients will come next Monday? Slide to your guess, then compare it with the forecast.' },
  'health.library': { name: 'Ask the library', hint: 'Ask in your own words and see which page comes closest, even when the words are different.' },
  'health.exam': { name: 'Mark the exam', hint: 'Pick a change to the router and see which exam questions it fixes or breaks. May it go live?' },

  'rag.docs': { name: 'Read the help pages', hint: 'These are the pages every answer comes from. Pick one to read it.' },
  'rag.chunker': { name: 'Cut a page into pieces', hint: 'Make the pieces smaller or larger. Can you keep the important fact in one piece?' },
  'rag.embedding': { name: 'Turn a sentence into numbers', hint: 'Compare a piece of a page with the question: similar meanings have similar bars.' },
  'rag.cosine': { name: 'Compare two meanings', hint: 'Pick a piece of a page and follow the sum that says how close it is to the question.' },
  'rag.postings': { name: 'Look up a word', hint: 'Like the index at the back of a book: each word of the question, and the pieces it appears in.' },
  'rag.bm25': { name: 'Score a piece by its words', hint: 'Pick a piece and see its points per word. Rare words earn more than common ones.' },
  'rag.query': { name: 'Take a question apart', hint: 'See which words of the question are used, and which are left out.' },
  'rag.search': { name: 'Compare three ways to search', hint: 'Type a question. The lists show what is found by matching words, by meaning, and by both together.' },
  'rag.context': { name: 'Pack the pages for the AI', hint: 'Slide to a smaller space and see which pages no longer fit.' },
  'rag.citations': { name: 'Check a fact against its page', hint: 'Change the fact or its page number, and see whether it still passes.' },

  'ml.dataset': { name: 'Look at the raw orders', hint: 'This is how messy the data is before anyone tidies it.' },
  'ml.features': { name: 'Turn an order into clues', hint: 'Pick an order and see how each detail becomes a number the model can use.' },
  'ml.split': { name: 'Split practice from exam', hint: 'Compare a fair split with an unfair one that lets the model peek at the future.' },
  'ml.training': { name: 'Watch a model learn', hint: 'The line falls as the model makes fewer mistakes. The bars show which clues matter most.' },
  'ml.metrics': { name: 'Read the exam results', hint: 'Switch between the two models and count the mistakes each one makes.' },
  'ml.registry': { name: 'Choose the version in use', hint: 'Go back to the old version and see whether the same order is judged differently.' },
  'ml.inference': { name: 'Work out one prediction', hint: 'Follow the sum from the clues to one number between 0 and 1.' },
  'ml.threshold': { name: 'Move the line between yes and no', hint: 'Slide the line. Catch more late orders, or raise fewer false alarms?' },
  'ml.drift': { name: 'Spot when something changes', hint: 'Compare a healthy week with one where a piece of data stopped arriving.' },
  'ml.validation': { name: 'Check an order form', hint: 'Change something in the order and see which mistakes are caught.' },
};
