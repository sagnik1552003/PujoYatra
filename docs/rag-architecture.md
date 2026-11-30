# PujoYatra AI assistant — architecture overview

This is a living overview that gets filled in as each phase lands. For the
details of a single stage, see:
- [rag-ingestion.md](./rag-ingestion.md)
- [rag-retrieval.md](./rag-retrieval.md)
- [chatbot-architecture.md](./chatbot-architecture.md)

For the reasoning behind each choice, see [../decisions.md](../decisions.md).

## Starting point

PujoYatra is a React + Vite single-page app with **no database and no
login**:
- pandal data is a checked-in JSON file;
- the user's route lives in their browser's `localStorage`;
- the only server code is two small, stateless Vercel functions in `api/`.

The assistant follows the same approach. It adds one new serverless endpoint
and a chat UI, and builds its knowledge from the same checked-in files at
build time.

## Target shape

```text
                 Chat UI (React, inside the existing app)
                        │  question + recent turns + optional location
                        ▼
                 api/chat.js  (Vercel function, streams events)
                        │
          ┌─────────────┼───────────────────┐
          ▼             ▼                   ▼
   Vector retrieval  Structured search    Tools
   (meaning-based)   (name / area / flags  (show on map, add to route,
                      / distance in code)    build route via OSRM)
          │             │                   │
          └─────────────┴─────────┬─────────┘
                                  ▼
                          Prompt  →  LLM (configurable provider)
                                  ▼
                 Streamed answer + source cards + validated actions
                                  │
                                  ▼
       Client applies actions through existing RouteContext / map links
```

**Key principle:** questions that are really structured ("within 2 km",
"in North Kolkata", "add X to my route") are answered by code, not by
embedding similarity. The LLM explains results; it never computes distances
or routes, and never changes app state directly.

## Where the code lives

```text
rag/                    server-only; never imported by src/ (so never in the browser bundle)
├── config.js           every tunable number, in one place
├── ingestion/          Phase 2 — data → documents → chunks
│   ├── sources.js
│   ├── documentBuilder.js
│   ├── chunker.js
│   └── ingest.js       CLI: npm run rag:ingest
├── embeddings/         Phase 3 — chunks → vectors
│   ├── provider.js     the ONLY file that knows the embedding provider/model
│   └── embed.js        CLI: npm run rag:embed (incremental, quota-paced)
├── vectorstore/        Phase 3 — vectors → searchable store
│   ├── inMemoryVectorStore.js   exact cosine search; a LangChain VectorStore
│   └── loadVectorStore.js       loads + cross-checks the two generated files
├── retrieval/          Phase 4 — question → top-K chunks
│   ├── retriever.js    PujoRetriever (LangChain BaseRetriever): vector | lexical | hybrid
│   ├── lexicalRetriever.js   fuzzy name/locality matcher (kept for tool name resolution)
│   ├── textNormalize.js      transliteration folding, trigram similarity
│   └── search.js       CLI: npm run rag:search -- "question"
├── llm/                Phase 5 — the chat model and prompt
│   ├── provider.js     the ONLY file that knows the LLM provider; error classification
│   └── prompts.js      system rules + {context}/{question} template
├── chat/               Phase 5 — the RAG loop
│   ├── answer.js       retrieve → context → prompt → LLM (+ fallback on 503/429)
│   └── ask.js          CLI: npm run rag:ask -- "question"
├── evaluation/         Phase 4–5 — measured, not eyeballed
│   ├── retrievalDataset.js   61 labelled questions, 11 categories
│   ├── evalRetrieval.js      CLI: npm run rag:eval:retrieval
│   ├── compareModels.js      CLI: npm run rag:compare-models
│   └── reports/              retrieval.md, model-comparison*.md
└── generated/          checked in, deterministic
    ├── documents.json  chunk text + metadata
    └── embeddings.json one vector per chunk + the fingerprint that made it
```

## Offline vs. per-request work

```text
OFFLINE (when content changes)          PER CHAT REQUEST
npm run rag:ingest  → documents.json    load store (once per warm instance)
npm run rag:embed   → embeddings.json   embed the question      ← 1 API call
                                        cosine search, top K    ← in memory, <1 ms
```

Outside `rag/` (Phase 5): `api/chat.js` + `api/_chatCore.js` (HTTP),
`vite-chat-dev-plugin.js` (same endpoint under `npm run dev`), and the UI:
`src/context/ChatContext.jsx`, `src/components/chat/`, `src/lib/chatApi.js`,
`src/styles.chat.css`. Planned: `rag/tools/` (Phase 10).

## Phase status

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture assessment | Done |
| 2 | Document ingestion pipeline | Done |
| 3 | Embeddings + vector store | Done |
| 4 | Retrieval tested on its own (CLI, no LLM) | Done |
| 5 | LangChain + LLM answer, **plus a first chat panel in the app** (brought forward) | **Done** |
| 6 | Sources | Next |
| 7 | Chat history | — |
| 8 | Streaming | — |
| 9 | Structured / geo search | — |
| 10 | Tools / actions | — |
| 11 | Map + route integration | — |
| 12 | Evaluation + observability | — |
| 13 | Production hardening | — |
