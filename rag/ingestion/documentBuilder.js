// Stage 2 of ingestion: turn each pandal record (from sources.js) into a
// LangChain Document — the text that gets embedded, plus metadata that
// doesn't.
//
// The rule for what goes where:
//   pageContent  → things a *meaning-based* search should match on: the
//                  name, the locality, the area, the kind of puja, and the
//                  researched write-up. Short, labelled, readable prose.
//   metadata     → things code filters, sorts or links on: coordinates,
//                  booleans, ids, the app's array index, citations. Numbers
//                  like 22.5964 mean nothing to an embedding model, and
//                  "within 2 km" must be computed, not guessed by similarity.
//
// A few fields (name, locality, area, kind) intentionally appear in BOTH:
// in the text, so a chunk still says which pandal it's about and a query
// like "heritage pujas in North Kolkata" can match it by meaning; and in
// metadata, so code can filter on them exactly.
//
// Honesty rule (same as the rest of PujoYatra — see routeGeometry.js and
// pandalContent.mjs): only facts that are in the data. No "community
// (sarbojanin) puja" label for pandals the data doesn't flag, no invented
// themes or visiting hours. A pandal without a write-up gets a short
// header-only document, and metadata.contentTier = 'profile' says so.
//
// FORMAT CONTRACT with chunker.js: pageContent is
//     <header lines, no blank lines inside>
//     <blank line>
//     <body sections, separated by blank lines>
// The chunker uses the first blank line to find the header so it can
// repeat it on every chunk if it ever has to split a document.
import { Document } from '@langchain/core/documents';

function kindLabels(record) {
  const labels = [];
  if (record.isBonedi) labels.push('Heritage family puja (bonedi bari)');
  if (record.isMarquee) labels.push('Flagship pandal on the Pujo Yatra map');
  return labels;
}

function buildHeader(record) {
  const lines = [
    `Pandal: ${record.name}`,
    `Locality: ${record.locality}`,
    `Area: ${record.area}`,
  ];
  const kinds = kindLabels(record);
  if (kinds.length) lines.push(`Kind: ${kinds.join('; ')}`);
  if (record.curatedRoutes.length) {
    lines.push(`Curated walking routes: ${record.curatedRoutes.map((r) => r.name).join('; ')}`);
  }
  return lines.join('\n');
}

// Body sections, each a labelled block. Only pandals with a researched
// write-up have any.
function buildBody(record) {
  if (!record.writeUp) return '';
  const { summary, history } = record.writeUp;
  const sections = [];
  if (summary) sections.push(`Summary:\n${summary}`);
  if (history && history.length) sections.push(`History:\n${history.join('\n\n')}`);
  return sections.join('\n\n');
}

function buildTags(record) {
  const tags = [];
  if (record.isBonedi) tags.push('bonedi', 'heritage');
  if (record.isMarquee) tags.push('marquee', 'flagship');
  if (record.writeUp) tags.push('has-write-up');
  if (record.curatedRoutes.length) tags.push('on-curated-route');
  return tags;
}

export function buildDocument(record) {
  const header = buildHeader(record);
  const body = buildBody(record);

  return new Document({
    id: record.slug,
    pageContent: body ? `${header}\n\n${body}` : header,
    metadata: {
      // Identity. pujaId is the stable id (it's the guide-page slug and
      // survives dataset reordering). pandalIndex is what the React app
      // uses today (route stops, ?pandal=<idx> links); it's only valid for
      // the pandals.json these documents were built from.
      pujaId: record.slug,
      pandalIndex: record.pandalIndex,
      name: record.name,
      // Structured fields, for exact filters and distance math later.
      locality: record.locality,
      area: record.area,
      latitude: record.lat,
      longitude: record.lng,
      isBonedi: record.isBonedi,
      isMarquee: record.isMarquee,
      tags: buildTags(record),
      // 'full' = has a researched write-up; 'profile' = only name/location/
      // kind are known. The chatbot uses this to say "we don't have details
      // on this one" instead of padding an answer.
      contentTier: record.writeUp ? 'full' : 'profile',
      curatedRoutes: record.curatedRoutes,
      // Where the write-up's facts came from — shown to users as citations.
      references: record.writeUp ? record.writeUp.sources || [] : [],
      guidePath: `/pandal/${record.slug}/`,
    },
  });
}

export function buildDocuments(records) {
  return records.map(buildDocument);
}
