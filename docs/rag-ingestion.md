# RAG ingestion — turning PujoYatra data into retrievable documents

**Run it:** `npm run rag:ingest`. It needs no API key or network access and
writes [`rag/generated/documents.json`](../rag/generated/documents.json).

## The pipeline

```text
src/data/pandals.json ─┐
scripts/pandalContent.mjs ─┼─►  sources.js         load, join, validate
src/data/curatedRoutes.js ─┘          │
                                      ▼  one record per pandal (464)
                              documentBuilder.js   record → LangChain Document
                                      │            (pageContent + metadata)
                                      ▼  464 Documents
                                 chunker.js        split only if > 600 tokens
                                      │
                                      ▼  464 chunks (0 splits today)
                         rag/generated/documents.json
                                      │
                                      ▼  npm run rag:embed (Phase 3)
                         rag/generated/embeddings.json
```

| Stage | File | Input → output | Uses LangChain? |
|---|---|---|---|
| Load | `rag/ingestion/sources.js` | 3 source files → joined records | No (plain data joining) |
| Build | `rag/ingestion/documentBuilder.js` | record → `Document` | `Document` class |
| Chunk | `rag/ingestion/chunker.js` | `Document[]` → chunk `Document[]` | `RecursiveCharacterTextSplitter` (only when needed) |
| Write | `rag/ingestion/ingest.js` | chunks → JSON file + report | No |
| Settings | `rag/config.js` | `MAX_CHUNK_TOKENS`, `CHUNK_OVERLAP_TOKENS` | — |

## What the data actually contains

This section is the most important input to every later design decision.

| Source | Coverage | Fields |
|---|---|---|
| `pandals.json` | all 464 | name, locality, lat/lng, area (7 regions), bonedi flag (30), flagship flag (42) |
| `pandalContent.mjs` | **12 pandals** | summary, history paragraphs, cited sources (~2,300 words in total) |
| `curatedRoutes.js` | 52 pandals across the hand-built routes | which route, and the position on it |

**The data has nothing on:** themes, visiting hours, crowd levels, food,
"evening vs. morning", or accessibility. The chatbot must say this
information is unavailable rather than answer from the model's general
knowledge. Adding more researched write-ups to `pandalContent.mjs`
improves answers more than any retrieval technique would.

## What a document looks like

A pandal **with** a write-up (`contentTier: 'full'`):

```text
Pandal: Sovabazar Rajbari
Locality: Shobhabazar, Kolkata
Area: North Kolkata
Kind: Heritage family puja (bonedi bari); Flagship pandal on the Pujo Yatra map
Curated walking routes: Shobhabazar to Bagbazar

Summary:
Kolkata's oldest recorded Durga Puja, begun in 1757 …

History:
The Sovabazar Rajbari puja is usually cited as …
```

A pandal **without** one (`contentTier: 'profile'`) is the header only:

```text
Pandal: Mallick Bari Durga Puja
Locality: Bhawanipore, Kolkata
Area: South Kolkata
Kind: Heritage family puja (bonedi bari)
```

Metadata (not embedded):

```json
{
  "pujaId": "sovabazar-rajbari",
  "pandalIndex": 185,
  "name": "Sovabazar Rajbari",
  "locality": "Shobhabazar, Kolkata",
  "area": "North Kolkata",
  "latitude": 22.5964, "longitude": 88.3674,
  "isBonedi": true, "isMarquee": true,
  "tags": ["bonedi", "heritage", "marquee", "flagship", "has-write-up", "on-curated-route"],
  "contentTier": "full",
  "curatedRoutes": [{ "id": "north-shobhabazar-bagbazar", "name": "Shobhabazar to Bagbazar", "position": 1, "length": 13 }],
  "references": [{ "title": "Sovabazar Raj — Wikipedia", "url": "…" }],
  "guidePath": "/pandal/sovabazar-rajbari/",
  "chunkIndex": 0, "chunkCount": 1
}
```

### Why the text/metadata split is drawn where it is

- **Text = what a search by meaning should match.** That's names, places,
  "heritage family puja" and the history prose.
- **Metadata = what code computes with.** An embedding model can't do
  arithmetic on `22.5964`. "Within 2 km of Shyambazar" must be a distance
  calculation (Phase 9), not a similarity guess.
- **Some fields are in both.** The header keeps each chunk self-describing,
  and the metadata copy allows exact filters (`area === 'North Kolkata'`).
- **No raw JSON is embedded.** `{"n":"…","b":true,"m":false}` embeds poorly:
  the keys are meaningless and the booleans carry no meaning to the model.
  The builder turns `b: true` into the words "Heritage family puja (bonedi
  bari)".

## Chunking strategy and why

**One pandal = one chunk.** A document is split only if it exceeds 600
estimated tokens.

Measured sizes (estimated at 4 characters per token):

| | count | min | median | max |
|---|---|---|---|---|
| with write-up | 12 | 266 | 327 | 510 |
| profile only | 452 | 17 | 22 | 49 |

Why not the usual fixed-size chunks with overlap:

1. **The documents are already the right size and on a single topic.** Each
   is about one pandal and fits easily in one embedding.
2. **A hit should mean "this pandal is relevant".** That's the unit the
   chatbot's answers, source cards, map actions and route tools all use.
3. **Splitting causes problems here.** It creates fragments with no subject
   ("the lion has a horse's face" — whose lion?), and one pandal can fill
   several of the top-K slots, crowding out others.

When a future write-up does go over 600 tokens:
- It is split on blank lines (section and paragraph boundaries) first, and
  falls back to sentences only for one giant paragraph.
- The pandal's header is **repeated on every piece** (a "contextual
  header"). This replaces overlap, which is why overlap is 0.
- Every piece keeps the full metadata plus `chunkIndex` and `chunkCount`.

This path is tested even though no real document triggers it yet: a
1,545-token test document became 3 chunks of ≤600 tokens, each starting
with the header.

The cost of this choice is that one vector per pandal averages everything
that pandal's text says. Phase 4 will check whether detail-specific
questions suffer, before section-level chunking is considered.

## Ids

- `pujaId` is the guide-page slug (`sovabazar-rajbari`). It's stable and is
  also a public URL.
- `pandalIndex` is carried because the React app references pandals by array
  index today. It's only valid for the `pandals.json` the documents were
  built from.
- Chunk ids are `<pujaId>#<chunkIndex>`.

## Validation

Ingestion stops with an error if:
- a write-up in `pandalContent.mjs` names a pandal that isn't in `pandals.json`;
- a curated route names an unknown pandal.

Without this check, the write-up would silently disappear from the chatbot.

It **warns** if a slug has no `public/pandal/<slug>/` page. That means
either the slug rule drifted from `buildPandalPages.mjs` or the pages need
regenerating.

## Output file

`rag/generated/documents.json` is **deterministic** (no timestamps):
- re-running on unchanged data produces an identical file;
- `git diff` on it shows exactly what text the chatbot sees differently.

Each chunk carries a `contentHash` of its text. Phase 3 uses it to re-embed
only chunks whose text changed.

## Embedding (Phase 3) — `npm run rag:embed`

Reads `documents.json` and writes `rag/generated/embeddings.json`: one
768-number vector per chunk, plus a **fingerprint** (provider, model,
dimensions, input format).

```text
chunk ──► "title: <name> | text: <pageContent>" ──► gemini-embedding-2 ──► 768 numbers
                (document-side prefix)                (768 of 3072 dims)
```

- **What actually gets embedded:**
  - Documents are sent as `title: <pandal name> | text: <pageContent>`.
  - Questions are sent as `task: search result | query: <question>`.
  - These prefixes are how `gemini-embedding-2` tells questions apart from
    passages (see decisions.md ADR-007).
- **Incremental:**
  - A chunk is only re-sent if its `contentHash` changed.
  - A new model, dimension count or prefix format changes the fingerprint,
    which forces a full re-embed. Vectors from different models are never mixed.
- **Quota-paced:**
  - The free tier allows 100 texts per minute, so the script sends one
    100-text batch per minute and saves after every batch.
  - A failed batch is retried after 60 s, up to 3 times.
  - A full re-embed takes ~5 minutes; a one-pandal edit takes ~2 seconds.
- **Validated:** a vector of the wrong length or with non-numbers stops the
  run. LangChain's Google class silently returns empty vectors on a failed
  batch, and this check turns that into an error.
- **At chat time,** `rag/vectorstore/loadVectorStore.js` loads both files.
  It refuses to start if a chunk has no up-to-date vector, or if the
  fingerprint doesn't match the current env config.

## Adding or changing content

1. Edit `scripts/pandalContent.mjs` (key = the exact `n` from
   `pandals.json`), or `pandals.json` itself.
2. `npm run rag:ingest`
3. `npm run rag:embed` (needs `GEMINI_API_KEY` in `.env.local`). Only
   changed chunks are sent to the API.
