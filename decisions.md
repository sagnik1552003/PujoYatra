# Architecture decisions — PujoYatra AI assistant

Each entry records a decision, what else was considered, and why. Status is
**Accepted** (decided and implemented), **Accepted — pending implementation**
(decided, built in a later phase), or **Open** (not decided yet; how it will
be decided is noted). When a decision is revisited, edit the entry and say
what changed rather than deleting it.

---

## ADR-001 — LangChain.js (JavaScript), not Python LangChain

**Status:** Accepted (Phase 2)

**Decision:** Build the RAG pipeline with LangChain.js (`@langchain/core`,
`@langchain/textsplitters`, provider packages later), running in the same
Node runtime as the existing Vercel functions in `api/`.

**Alternatives:**
- *Python LangChain* — the larger ecosystem, and most tutorials use it.
- *No framework* — hand-written fetch calls to the model APIs.

**Tradeoffs:**
- PujoYatra's only server code is Node (Vercel functions plus Vite dev
  plugins that mirror them). Python would add a second runtime, a second
  dependency manager and a second deploy target. That's a lot of extra
  setup for one feature.
- LangChain.js covers everything this project needs: Documents, splitters,
  embeddings and chat model interfaces for several providers, an in-memory
  vector store, retrievers, prompt templates, tool calling and streaming.
- Without a framework, every model provider needs its own request/response
  code. The main reason to use LangChain here is the **provider-agnostic
  interface** (swap Gemini for OpenAI/Groq/local with a config change). The
  other pieces (Document, retriever, prompt template) come with it, and they
  are standard names that are easy to talk about.
- To keep the architecture visible, each pipeline stage is its own small
  file (`rag/ingestion/sources.js`, `documentBuilder.js`, `chunker.js`, …).
  None of them is hidden inside a one-line "magic" chain.

**Cost:** none (open source).

---

## ADR-002 — Retrieval unit: one pandal = one chunk

**Status:** Accepted (Phase 2)

**Decision:** Each pandal becomes one document and one chunk. A document is
only split (by section/paragraph, with the pandal's header repeated on every
piece) if it exceeds `MAX_CHUNK_TOKENS = 600` estimated tokens.

**Data that drove it** (from `npm run rag:ingest`):
- 12 pandals with write-ups: 266–510 est. tokens each (median 327).
- 452 header-only profiles: 17–49 est. tokens each.
- Nothing exceeds the limit, so today there are 0 splits and 464 chunks.

**Alternatives:**
- *Fixed-size chunks (~500 tokens, with overlap)* — the common default.
- *Always split by section* (Summary / History as separate chunks).

**Tradeoffs:**
- Every document is already about exactly one pandal and already fits
  comfortably in one embedding. Splitting would make a hit less meaningful
  ("this paragraph is relevant" instead of "this pandal is relevant").
  It would also let one pandal fill several of the top-K slots, and it
  produces fragments that don't say which pandal they're about.
- One vector per pandal does blur together everything that pandal's text
  covers. At ≤510 tokens about a single place, that blurring is small. The
  600 limit is a judgment call: past ~450 words a write-up usually covers
  several separate topics, and splitting starts to pay off.
- **Revisit** in Phase 4: if questions about one specific detail retrieve
  the right pandal poorly, test section-level chunks against this baseline.

**Cost/scalability:** fewer chunks means fewer embedding calls and a smaller
index. Not a concern at this size either way.

---

## ADR-003 — Embedded text vs. metadata

**Status:** Accepted (Phase 2)

**Decision:**
- Coordinates, booleans, ids, the app's array index and citations go into
  **metadata only**.
- Name, locality, area and "kind" (bonedi / flagship) go into **both** a short
  labelled header in the text and metadata.
- The researched write-up goes into the **text only**.

**Why:**
- Numbers like `22.5964` carry no meaning for an embedding model. Questions
  like "within 2 km" must be computed in code, never guessed by similarity
  (see ADR on routing / structured queries, Phase 9).
- The header in the text keeps every chunk self-describing. It also lets a
  query by meaning ("heritage pujas in North Kolkata") match.
- The same fields in metadata let code filter on them exactly.

**Honesty rule:** documents contain only facts that are in the data.
- Pandals that aren't flagged get no "community (sarbojanin)" label.
- No themes or visiting hours are invented (the data has none).
- Pandals without a write-up are marked `contentTier: 'profile'`, so the
  chatbot can say it has no details instead of padding an answer.

---

## ADR-004 — Index all 464 pandals, including header-only profiles

**Status:** Accepted. Confirmed by measurement in Phase 4: searching all 464
documents vs. only the 12 write-ups gave identical results (100% Hit@1) on
every write-up question. The longer write-ups outscore short profiles, so
there's no crowding. See docs/rag-retrieval.md.

**Decision:** Embed a document for every pandal, not only the 12 with
write-ups.

**Why:** the profiles still carry signal that a search by meaning can use.
30 pandals are bonedi (heritage) but only one has a write-up, so "traditional
family pujas" can only find the other 29 through their profile header.

**Risk:**
- 452 short, near-identical profiles may crowd out the 12 rich documents
  for descriptive questions.
- If Phase 4 shows that happening, the fix is to filter or weight by
  `contentTier`, or to serve profiles only through structured search.
  Profiles would not be dropped from the data.

---

## ADR-005 — Stable ids: guide-page slug as `pujaId`

**Status:** Accepted (Phase 2)

**Decision:**
- `pujaId` is the pandal's guide-page slug (e.g. `sovabazar-rajbari`), built
  with the same rule as `scripts/buildPandalPages.mjs`.
- `pandalIndex` (its position in `pandals.json`) is carried alongside,
  because that's what the React app uses for route stops and `?pandal=` links.

**Why:**
- The array index changes if the dataset is reordered, while a slug survives
  that and is already a public URL.
- Ingestion checks that every slug has a matching `public/pandal/<slug>/`
  page, so the two can't silently drift apart.
- Tools (Phase 10) will accept `pujaId` and resolve it to the current index
  on the server, never trusting an index sent in by the model.

---

## ADR-006 — Vector store: precomputed embeddings file + in-memory search

**Status:** Accepted (implemented in Phase 3; see ADR-009 for the class itself)

**Decision:**
- Embed the chunks once, at ingestion time, into a checked-in JSON file.
- At request time the chat function loads that file into LangChain's
  in-memory vector store and does exact (brute-force) cosine similarity.
- Retrieval sits behind LangChain's `Retriever` interface, so switching to
  pgvector later only changes the code that builds the store, not its callers.

**Alternatives:**

| Option | Verdict for PujoYatra |
|---|---|
| PostgreSQL + pgvector | The right next step at scale, but PujoYatra has **no database at all**. Adding Postgres only to store ~464 vectors means new infrastructure, a connection pool in serverless, migrations and a hosting bill. |
| Supabase vectors | Same as pgvector (it *is* pgvector). Not already in the project, so there's nothing to reuse. |
| Qdrant | A dedicated vector DB service: another account, network hop and failure point. Built for millions of vectors. |
| FAISS | Fast local index, but in Node it's a native binary (`faiss-node`) that's awkward to ship on Vercel. Its speedup only matters far above 464 vectors. |
| Pinecone etc. | Explicitly excluded: an external paid service with no compelling reason. |

**Tradeoffs:**
- Search is brute force: 464 vectors × ~768 dimensions ≈ 0.36M
  multiply-adds per query, which takes well under a millisecond. An
  approximate index (HNSW/IVF) only pays off at around 10⁵–10⁶ vectors.
- The file is loaded on cold start. A few MB of JSON is acceptable on Vercel.
- Content only changes when someone edits the repo, so build-time indexing
  fits. No runtime writes are needed.

**Cost:** $0 for infrastructure. Embedding cost is one-time per content change
(~15k tokens for the whole corpus), and unchanged chunks are skipped using
`contentHash`.

**Revisit when:**
- the corpus grows past ~10⁴–10⁵ chunks,
- content starts being written at runtime (e.g. user reviews),
- or a filtered/geo query needs to run in the database itself.

Then move to pgvector (PostGIS can do the geo filtering in the same
database).

---

## ADR-007 — Embedding model: `gemini-embedding-2` at 768 dimensions

**Status:** Accepted (Phase 3). The chat LLM is a separate decision, ADR-010.

**Decision:**
- `EMBEDDING_PROVIDER=gemini`, `EMBEDDING_MODEL=gemini-embedding-2`,
  `EMBEDDING_DIMENSIONS=768`, behind the provider switch in
  `rag/embeddings/provider.js`.
- Its model choice is independent of the chat model's.

**Checked against (October 2026):**
- the model list returned by the API for this key;
- Google's embeddings docs;
- the Gemini pricing page.

**Alternatives:**

| Model | Notes |
|---|---|
| `gemini-embedding-001` | Older (June 2025). 2,048-token input. Uses the `task_type` field. Vectors must be normalized by hand below 3072 dimensions. Google's docs don't state its language coverage. |
| OpenAI `text-embedding-3-small` | Good and cheap, but paid only (no free tier), and adds a second provider account. |
| A local model (e.g. bge-m3, multilingual-e5) | Free and private, but the vectors would have to be computed *at request time* in a Vercel function for each question. That means shipping a model of hundreds of MB, or running another server. |

**Why `gemini-embedding-2`:**
- **Free tier**. Paid is $0.20 per 1M input tokens, and embedding the whole
  corpus is ~15k tokens (fractions of a cent).
- **100+ languages.** The data is English, but visitors may ask in Bengali
  script. Tested: a Bengali query for "Kolkata's oldest Durga Puja" ranked
  Sovabazar Rajbari above Deshapriya Park (0.80 vs 0.68). An English-only
  model could not make that match.
- **Retrieval-aware.** Queries and documents get different prefixes
  (`task: search result | query: …` vs `title: … | text: …`), so questions
  land near the passages that answer them. Both sides must use the same
  format, so the format is recorded with the vectors.
- **8,192-token input.** Far more than the largest chunk (510), so a
  document is never cut off by the model.
- **The same provider as the planned chat model.** One API key for the
  first version. They stay separately configurable.

**Why 768 of 3072 dimensions:**
- The model is trained so its first N dimensions work as an embedding on
  their own (Matryoshka). Google recommends 768, 1536 or 3072.
- 768 is 4× less storage and math than 3072 (embeddings.json is 3.4 MB as
  JSON at 6 decimal places, instead of ~13 MB).
  The quality loss is negligible when telling apart 464 short documents.
- Revisit only if Phase 4 measurements show near-misses.

**Free-tier limits found while doing this:**
- **100 embedding requests per minute per model, and each text inside a
  batch counts as one request.** `npm run rag:embed` therefore sends one
  100-text batch per minute (~5 minutes for a full re-embed) and resumes
  from where it stopped.
- At chat time it's one request per question, far below the limit.

**Pitfall found and guarded against:** when a batch fails (e.g. a 429 quota
error), LangChain's `GoogleGenerativeAIEmbeddings` returns *empty arrays*
for that batch instead of throwing. `provider.js` checks every vector's
length and throws, which is what makes retry possible. It was hit for real
on the first run and caught before anything bad was saved.

**Revisit when:** retrieval quality (Phase 4) points at the embedding model,
or the free-tier terms change. Switching models means one env change plus
`npm run rag:embed`. The stored fingerprint (provider/model/dimensions/
format) forces a full re-embed, and the server refuses to start with
mismatched vectors.

---

## ADR-008 — Hybrid (keyword + vector) search: built, measured, not the default

**Status:** Accepted (Phase 4). The default is `RETRIEVAL_MODE=vector`;
`hybrid` remains selectable.

**Why it was a candidate:** pandal names vary in transliteration
("Shobhabazar Rajbari" vs. the data's "Sovabazar Rajbari", "Bagbazar" vs.
"Baghbazar"). The usual advice is that semantic search is weak on exact
entity names.

**What was built:**
- A fuzzy keyword retriever over names and localities: phonetic folding,
  trigram similarity and IDF weighting (`rag/retrieval/lexicalRetriever.js`).
- Fused with vector search by Reciprocal Rank Fusion
  (`rag/retrieval/retriever.js`).

**Measured on 61 labelled questions (`npm run rag:eval:retrieval`):**

| | Hit@1 | Hit@5 | No-answer correctly empty |
|---|---|---|---|
| vector | 98% | 100% | 80% |
| hybrid | 100% | 100% | 70% |

**Results:**
- Vector search already scored **100% on the 10 misspelled/transliterated
  name questions.** The name-in-header document format (ADR-003) and a
  multilingual embedding model (ADR-007) had already removed the problem
  hybrid was meant to solve.
- Hybrid's only gain was one location question's top rank, and location
  questions are answered by distance computation in Phase 9 anyway.
- Its cost was false hits on no-answer questions: the keyword side matched
  "Raja" in "Lalbaugcha Raja" and "pandal" in "pandals in Delhi".

**Decision:**
- Vector is the default.
- The keyword matcher is **kept for a different job**: deterministic name →
  `pujaId` resolution for tools (Phase 10), where an exact lookup is needed,
  not a ranking.

**Revisit when:** the corpus grows with many similar names, or real user
logs show name lookups failing. Re-run the eval with
`RETRIEVAL_MODE=hybrid`.

**Reranking (cross-encoder / LLM reranker):** not added. With Hit@1 at 98%,
there's nothing for a reranker to fix, and it would add a model call to
every request.

---

## ADR-009 — Own small vector store class instead of LangChain's `MemoryVectorStore`

**Status:** Accepted (Phase 3)

**Decision:** `rag/vectorstore/inMemoryVectorStore.js` (~40 lines) extends
LangChain's `VectorStore` base class and implements only `addVectors` and
`similaritySearchVectorWithScore`: exact cosine similarity over every vector.

**Why:**
- In LangChain.js v1, `MemoryVectorStore` moved to `@langchain/classic`, a
  large legacy package that also pulls in the OpenAI SDK. That's bulk the
  chat function doesn't need.
- Extending the base class still gives the standard LangChain pieces for
  free: `similaritySearch`, `similaritySearchWithScore`, `asRetriever()`.
- The core of vector search stays readable in one short file.
- Swapping in `PGVectorStore` later doesn't change the callers.

**Filters** are plain `(doc) => boolean` functions applied *before*
ranking, so excluded pandals never use up a top-K slot.

---

## ADR-010 — Chat LLM: `gemini-2.5-flash`, fallback `gemini-3.5-flash`, thinking off

**Status:** Accepted for development (Phase 5). **The production hosting
tier is an open question; see below.**

**How it was chosen:**
- First, every free-tier candidate was probed:
  - `gemini-2.5-flash-lite` is listed but "no longer available to new users".
  - `gemini-3.5-flash-lite` rejects `thinkingBudget: 0`.
  - `-latest` aliases were skipped (they can change model underneath you).
- Then 4 models answered the same 9 questions with identical retrieved
  context. The questions included grounding traps: a basic-profile pandal,
  a missing fact, an out-of-scope city, a dated theme, and Bengali. See
  `rag/evaluation/reports/model-comparison.md`.
- The prompt was fixed for the failures it caused, and the failing
  questions were re-run (`model-comparison-prompt-v2.md`).

| Model | Verdict |
|---|---|
| `gemini-2.5-flash` | **Chosen.** Grounded on every trap, handled the dated theme best ("not this year's; the 2023 one was …"), ~1.3–3 s, the fewest failures. |
| `gemini-3.5-flash` | **Fallback.** Good after the prompt fix. Before it, it added an outside fact. Slightly wordier. |
| `gemini-3.5-flash-lite` | Rejected. **Cut off answers mid-sentence** in both runs (thinking can't be disabled and appears to eat the output budget), and over-refused before the prompt fix. |
| `gemini-3.1-flash-lite` | Rejected. Failed 4 of 9 calls (503), ~20 s median. |

**Thinking off (`thinkingBudget: 0`):** answers here are look-ups over
provided text. In a probe, default thinking spent 74 hidden tokens on a
one-word reply, which adds latency and billed output tokens.

**Fallback, not a second call:**
- The free tier returned "503 high demand" on ~1 in 6 calls.
- The fallback runs **only** when the primary fails with 503 or 429, so
  normal requests still make one LLM call.
- Errors a second model can't fix (bad key, blocked content) are not
  retried.
- `usedFallback` and `fallbackReason` are logged.

**Temperature 0.2, max 800 output tokens:** the answers should stick to the
data, and the cap bounds cost and latency.

**Free-tier quota (measured from the API's 429 response):**
- `gemini-2.5-flash` and `gemini-3.5-flash` each allow **20 requests per
  day** per project. Both were used up within a day of development testing.
- So the free tier can't serve a public chatbot.

**Production options (open):**

| Option | Cost / limits | Notes |
|---|---|---|
| Enable billing on the Gemini project (Tier 1) | `gemini-2.5-flash`: $0.30 per 1M input tokens, $2.50 per 1M output. A typical question is ~1.5k in / ~100 out ≈ **$0.0007**, so 1,000 questions ≈ $0.70 | Same model, no code change. Set a budget cap in Google Cloud. |
| `gemma-4-26b-a4b-it` on the same API | Free; limits not yet measured | One test: correct, grounded answer, but ~8 s. Needs the full comparison run before relying on it. |
| Another provider (Groq, OpenRouter free models) | Varies | Add an entry in `rag/llm/provider.js` plus env vars; nothing else changes. |

**Revisit when:** the hosting tier is decided, the free-tier terms change,
or Phase 12's answer-quality evaluation shows grounding problems.
---

## ADR-011 — TOP_K = 5, SIMILARITY_THRESHOLD = 0.70

**Status:** Accepted (Phase 4)

**TOP_K = 5:**
- Every single-answer question has its answer in the top 5 (Hit@5 = 100%),
  and 98% have it at #1.
- More chunks means more prompt tokens and more irrelevant text for the LLM
  to ignore. The worst case is 5 × 510 ≈ 2.5k tokens; typically far less.
- "List all X" questions are not solved by a larger K (13–55 matching
  pandals). They go to structured search (Phase 9).

**SIMILARITY_THRESHOLD = 0.70:**
- Relevant documents scored 0.72–0.85. No-answer questions' best matches
  scored 0.57–0.73. The ranges touch, so **no threshold separates them
  perfectly**.
- 0.70 keeps 100% of real answers and empties 80% of the no-answer questions.
- 0.72 would empty 90%, but it sits exactly on the lowest relevant score
  seen, which would fit this test set rather than the real distribution.
- Dropping a real answer is costlier than passing weak context to an LLM
  instructed to refuse, so the margin goes on the answer side.
- The threshold is a noise filter. Refusing ("not in PujoYatra's data") is
  the prompt's job, evaluated in Phase 12.

**Caveat:** this was set from 10 negative questions. Revisit with real logs.

---

## ADR-012 — Chat UI: header launcher + panel, stateless API, built early

**Status:** Accepted (Phase 5)

**Decision:**
- An "Ask Pujo Yatra" button in the existing header icon row on `/explore`
  and `/route` opens a panel: a floating glass card on the right on desktop,
  a bottom sheet on mobile.
- The conversation lives in a React Context (`ChatContext`) mounted above
  `<Routes>`.
- `/api/chat` is stateless.

**Why the header, not a floating chat bubble:** both map pages already use
every corner (zoom/locate controls bottom-right, stats bottom-left, the
"Your route" toggle bottom-center on mobile). A floating button would
collide with one of them. The header row already holds icon buttons with
the same chip style.

**Why Context and no persistence:**
- Context is the project's established cross-page pattern (`RouteContext`),
  and the brief rules out a state library.
- A chat is short-lived, so it isn't written to localStorage.

**Why stateless:** there's no database. Phase 7 will send recent turns
from the client with each request rather than storing conversations on
the server.

**Why build the UI in Phase 5 rather than at the end:** so the assistant
can be tried in the real app as soon as it can answer. The cost is that the
panel is extended in later phases (source cards, streaming, actions)
instead of being built once.

**Markdown:** a ~70-line renderer for the subset the prompt allows, instead
of a 30–50 kB library. It builds React elements, so model output can't
inject HTML.

