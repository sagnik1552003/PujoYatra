# RAG retrieval — how a question finds the right pandals

**Try it:**

```bash
npm run rag:search -- "which puja has a lion with a horse's face"
npm run rag:search -- "Shobhabazar Rajbari" --mode=hybrid --k=10
npm run rag:search -- "heritage pujas" --area="North Kolkata"
```

**Measure it:**

```bash
npm run rag:eval:retrieval
```

This writes [rag/evaluation/reports/retrieval.md](../rag/evaluation/reports/retrieval.md).

## The pipeline (default configuration)

```text
question ──► "task: search result | query: <question>"  (query-side prefix)
         ──► gemini-embedding-2 (768 dims)                ← the only API call, ~600 ms
         ──► cosine similarity vs. 464 stored vectors     ← in memory, ~3 ms
         ──► drop anything below SIMILARITY_THRESHOLD (0.70)
         ──► top TOP_K (5) chunks, each tagged with its score
```

| Setting | Default | Env var | Where it's explained |
|---|---|---|---|
| Retrieval mode | `vector` | `RETRIEVAL_MODE` | ADR-008 |
| Top K | 5 | `TOP_K` | ADR-011 |
| Similarity threshold | 0.70 | `SIMILARITY_THRESHOLD` | ADR-011 |
| Keyword min score | 0.35 | `LEXICAL_MIN_SCORE` | hybrid/lexical mode only |
| RRF constant | 60 | `RRF_K` | hybrid mode only |

All of them live in [rag/config.js](../rag/config.js).

## Code

| File | Role |
|---|---|
| `rag/retrieval/retriever.js` | `PujoRetriever`, a LangChain `BaseRetriever` with three modes; `reciprocalRankFusion()` |
| `rag/retrieval/lexicalRetriever.js` | Fuzzy keyword matching on pandal names and localities, weighted by IDF |
| `rag/retrieval/textNormalize.js` | Phonetic folding (Shobhabazar ≈ Sovabazar), trigram similarity |
| `rag/retrieval/search.js` | The CLI above |
| `rag/evaluation/retrievalDataset.js` | 61 labelled questions across 11 categories |
| `rag/evaluation/evalRetrieval.js` | Runs every mode, the threshold sweep and the configured retriever; writes the report |

Every returned document has `metadata.retrieval = { vectorScore,
vectorRank, lexicalScore, lexicalRank, fusedScore }`, so it's always
possible to see *why* a chunk was retrieved. Phase 12 logs this.

## How the evaluation works

**Ground truth is never "what the system returned".** Each expected answer
is one of:
- a pandal whose write-up verifiably answers the question, or
- computed from the data: "every bonedi pandal in North Kolkata", or
  "every pandal within 750 m of X" by haversine distance.

Ingestion fails loudly if the eval names a pandal that doesn't exist.

| Category | n | What it tests |
|---|---|---|
| exact-name | 7 | Exact pandal names, both with write-ups and header-only |
| name-variant | 10 | Shobhabazar→Sovabazar, Mohammad→Muhammad, "Sq", partial names |
| semantic | 13 | The answer is in a write-up, not in the name |
| semantic-hard | 8 | Same, but **paraphrased to avoid the write-up's wording** ("home of the Pope" → Vatican replica) |
| bengali | 2 | Bengali-script questions against English data |
| ambiguous | 3 | "Chorbagan puja": several pandals legitimately match |
| missing-attribute | 2 | The right pandal exists, but the asked-for fact (timings, crowds) doesn't |
| set-query | 3 | Really a metadata filter (area, bonedi, flagship) |
| location | 3 | Really a distance calculation |
| no-answer | 10 | Nothing in PujoYatra is relevant. 6 of them are deliberately close to the topic (Mumbai Ganesh pandals, Park Street Christmas, Durga Puja in London) |
| multi-turn | 2 | Need chat history; skipped until Phase 7 |

**Metrics:**
- **Hit@K:** at least one right pandal in the top K.
- **Recall@K:** the share of right pandals found, out of min(K, #right).
- **MRR:** 1 / rank of the first right answer, averaged over questions.
- **Completeness:** for sets bigger than K, the share of the *whole* set
  returned.
- **No-answer rate:** the share of unanswerable questions where retrieval
  returned *nothing*.

## Results and what they decided

(Latest numbers are in the report; these are from the run that set the
defaults.)

### 1. Hybrid search was built, measured, and *not* made the default

| | Hit@1 | Hit@5 | Recall@10 | MRR | No-answer correctly empty |
|---|---|---|---|---|---|
| vector | 98% | 100% | 97% | 0.99 | **80%** |
| keyword only | 43% | 47% | 44% | 0.45 | — |
| hybrid (RRF) | 100% | 100% | 97% | 1.00 | 70% |

- The brief's concern, "semantic search is bad at exact names", didn't
  show up in this data. Vector search scored **100% on misspelled and
  transliterated names**.
- Two earlier choices explain why:
  - Ingestion puts the name and locality in a short header at the top of
    every document (ADR-003).
  - The embedding model treats "Shobhabazar" and "Sovabazar" as close
    (ADR-007).
- Hybrid's only gain was one location question's #1 rank, and location
  questions move to real distance math in Phase 9.
- Its cost was precision: the keyword side matched "Raja" in "Lalbaugcha
  Raja" and "pandal" in "pandals in Delhi".
- So **`RETRIEVAL_MODE=vector`**. The keyword matcher is kept: Phase 10
  tools need a deterministic way to turn a name the LLM produces into an
  exact `pujaId`, and that's a lookup, not a ranking.

### 2. The 452 header-only profiles do *not* crowd out the 12 write-ups

Searching all 464 documents and searching only the 12 write-ups gave
identical scores (100% Hit@1) on every write-up question. The longer, more
specific write-ups win against short profiles. **ADR-004 is confirmed:**
keep indexing every pandal.

### 3. The similarity threshold can't separate "answerable" from "not in the data" on its own

- Relevant documents scored **0.72–0.85**.
- The best match for each no-answer question scored **0.57–0.73**.
- The ranges touch: "Best Durga Puja pandals in Delhi" scores 0.727
  against real Kolkata pandals, because it really *is* about Durga Puja
  pandals.

| threshold | real answers kept | no-answer rejected |
|---|---|---|
| 0.68 | 100% | 60% |
| **0.70** | **100%** | **80%** |
| 0.72 | 100% | 90% ← observed minimum; zero margin |
| 0.73 | 98% | 100% |
| 0.75 | 84% | 100% |

**0.70 was chosen:**
- Dropping a real answer is worse than passing weak context to an LLM
  that's told to say "not in the data".
- 0.72 sits exactly on the lowest relevant score seen in 51 questions, so
  it would fit this test set rather than the real distribution.

The threshold is a **noise filter, not a refusal mechanism**. Refusal is
the prompt's job (Phase 5), tested in Phase 12's answer evaluation.

### 4. Top-K retrieval can't answer "list all X" questions

The configured retriever puts only correct pandals in the top 5 for set
questions, but that's a small part of each set:

| question | true set | returned | completeness |
|---|---|---|---|
| heritage family pujas in North Kolkata | 13 | 5 | 38% |
| flagship pandals in South Kolkata | 20 | 5 | 25% |
| pujas near Sovabazar Rajbari (750 m) | 29 | 4 | 14% |
| pujas in Behala | 55 | 5 | 9% |

Raising K wouldn't fix this. It's the wrong tool. These are database
queries (`isBonedi && area === …`, haversine ≤ 750 m) and Phase 9 answers
them in code. This is the measured version of the brief's "RAG vs.
database queries" principle.

## Known limitations of this evaluation

- **It's small and self-written.** 61 questions, labelled by the same person
  who built the system, so the numbers are likely optimistic. Real user
  questions (logged in Phase 12) should be added as they come in.
- **The negatives are few.** The threshold is set from 10 no-answer
  questions, so treat 0.70 as a reasonable starting point, not a precise
  optimum.
- **One label is debatable.** `hard-04` ("traditional celebrations rather
  than modern themes") is scored as a miss because it returned heritage
  (bonedi) family pujas instead of the three pandals I labelled. Those are
  arguably correct answers too. The label was left as written rather than
  adjusted after seeing the results.
- **Latency** is measured from this machine to Google's API (~600 ms
  median for the question embedding). From Vercel it will differ.

## Data issue found

`pandals.json` contains **"Sura Yubak Brinda Durga Pujo" twice**, 4 m
apart. Ingestion now warns about duplicate names. The data itself is left
unchanged; whether to merge the two entries is a data decision.
