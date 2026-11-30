// Retrieval evaluation set: question → which pandals SHOULD be retrieved.
//
// Ground truth is never "whatever the system currently returns". Each
// expected answer is either:
//   - a named pandal whose write-up/data verifiably answers the question
//     (checked against scripts/pandalContent.mjs), or
//   - COMPUTED from pandals.json (e.g. "every bonedi pandal in North
//     Kolkata", "every pandal within 750 m of X"), so it stays correct if
//     the data changes.
//
// Fields:
//   id, category, query
//   relevant      expected pujaIds (filled in from names/predicates by load())
//   match         'any'  — retrieving any one of them is a full answer
//                          (e.g. an ambiguous "Chorbagan puja")
//                 'all'  — the more of them retrieved the better (sets)
//   answerable    false for questions PujoYatra has no data for — the ideal
//                 retrieval result is NOTHING (tests the similarity threshold)
//   expectedAnswer  what the final answer should do (used in Phase 12's
//                   answer-quality evaluation; not scored here)
//   skipUntilPhase  needs a later feature (e.g. chat history) to be fair
//
// Categories and what they test:
//   exact-name        exact spelling of a pandal name
//   name-variant      transliteration/misspelling/partial name
//   semantic          answer is in a researched write-up, not in the name
//   bengali           Bengali-script query against English data
//   ambiguous         several pandals legitimately match
//   missing-attribute right pandal, but the asked-for fact isn't in the data
//   set-query         really a metadata filter (area/bonedi/flagship)
//   location          really a distance computation
//   no-answer         nothing in PujoYatra is relevant
//   multi-turn        depends on conversation history
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const named = (...names) => ({ names });
const where = (describe, predicate) => ({ describe, predicate });
const within = (anchorName, meters) => ({ anchorName, meters });

export const RETRIEVAL_EVAL = [
  // ---- exact-name ----
  { id: 'exact-01', category: 'exact-name', query: 'Deshapriya Park', expect: named('Deshapriya Park') },
  { id: 'exact-02', category: 'exact-name', query: 'Tell me about Suruchi Sangha', expect: named('Suruchi Sangha') },
  { id: 'exact-03', category: 'exact-name', query: 'Mudiali Club', expect: named('Mudiali Club') },
  { id: 'exact-04', category: 'exact-name', query: 'Hatibagan Sarbojonin', expect: named('Hatibagan Sarbojonin') },
  { id: 'exact-05', category: 'exact-name', query: 'Jodhpur Park 95 Pally', expect: named('Jodhpur Park 95 Pally') },
  { id: 'exact-06', category: 'exact-name', query: 'Tala Prattoy Durga Puja', expect: named('Tala Prattoy Durga Puja') },
  { id: 'exact-07', category: 'exact-name', query: 'What is Ekdalia Evergreen Club known for?', expect: named('Ekdalia Evergreen Club') },

  // ---- name-variant ----
  { id: 'variant-01', category: 'name-variant', query: 'Shobhabazar Rajbari', expect: named('Sovabazar Rajbari') },
  { id: 'variant-02', category: 'name-variant', query: 'Mohammad Ali Park puja', expect: named('Muhammad Ali Park') },
  { id: 'variant-03', category: 'name-variant', query: 'Ekdalia Evergreen', expect: named('Ekdalia Evergreen Club') },
  { id: 'variant-04', category: 'name-variant', query: 'Sreebhumi puja', expect: named('Sree Bhumi Sporting Club') },
  { id: 'variant-05', category: 'name-variant', query: 'Bagbazar Sarbajanin', expect: named('Bagbazar Sarbojanin Durgotsav') },
  { id: 'variant-06', category: 'name-variant', query: 'Santosh Mitra Sq', expect: named('Santosh Mitra Square') },
  { id: 'variant-07', category: 'name-variant', query: 'chetla agrani', expect: named('Chetla Agrani Club') },
  { id: 'variant-08', category: 'name-variant', query: 'Tala Pratyay', expect: named('Tala Prattoy Durga Puja') },
  { id: 'variant-09', category: 'name-variant', query: 'Mallik Bari puja', expect: named('Mallick Bari Durga Puja') },
  { id: 'variant-10', category: 'name-variant', query: 'College Sq pujo', expect: named('College Square Sarbojanin Durgotsab') },

  // ---- semantic (answers live in the write-ups) ----
  { id: 'sem-01', category: 'semantic', query: 'Which puja started in 1757?', expect: named('Sovabazar Rajbari') },
  { id: 'sem-02', category: 'semantic', query: 'Which pandal had an 88 foot tall Durga idol?', expect: named('Deshapriya Park') },
  { id: 'sem-03', category: 'semantic', query: 'Pujas connected to Netaji Subhas Chandra Bose', match: 'all', expect: named('Bagbazar Sarbojanin Durgotsav', 'Kumartuli Park Sarbojanin Durgotsab') },
  { id: 'sem-04', category: 'semantic', query: 'pandals that recreate famous world landmarks', match: 'all', expect: named('Sree Bhumi Sporting Club', 'Muhammad Ali Park', 'Santosh Mitra Square', 'Ekdalia Evergreen Club') },
  { id: 'sem-05', category: 'semantic', query: 'temple replica pandals', match: 'all', expect: named('Ekdalia Evergreen Club', 'Sree Bhumi Sporting Club', 'Santosh Mitra Square') },
  { id: 'sem-06', category: 'semantic', query: 'a puja with traditional clay and terracotta craftsmanship', expect: named('Mudiali Club') },
  { id: 'sem-07', category: 'semantic', query: 'pandal reflected in a pond', expect: named('College Square Sarbojanin Durgotsab') },
  { id: 'sem-08', category: 'semantic', query: 'eco-friendly sustainable puja', expect: named('Suruchi Sangha') },
  { id: 'sem-09', category: 'semantic', query: "puja where the city's mayor is the patron", expect: named('Chetla Agrani Club') },
  { id: 'sem-10', category: 'semantic', query: 'puja named after a freedom fighter', expect: named('Santosh Mitra Square') },
  { id: 'sem-11', category: 'semantic', query: "the puja where the lion has a horse's face", expect: named('Sovabazar Rajbari') },
  { id: 'sem-12', category: 'semantic', query: 'puja next to the potters colony where idols are made', expect: named('Kumartuli Park Sarbojanin Durgotsab', 'Kumortuli Sarbojonin Durgotsab') },
  { id: 'sem-13', category: 'semantic', query: 'which puja had to move because an underground reservoir collapsed', expect: named('Muhammad Ali Park') },

  // ---- semantic-hard: paraphrased so they DON'T reuse the write-up's wording ----
  // (The 'semantic' questions above were written right after reading the
  // write-ups and echo their vocabulary, which flatters vector search.)
  { id: 'hard-01', category: 'semantic-hard', query: 'Which puja was thrown partly to celebrate a British military victory?', expect: named('Sovabazar Rajbari') },
  { id: 'hard-02', category: 'semantic-hard', query: 'a pandal that was built to look like the home of the Pope', expect: named('Sree Bhumi Sporting Club') },
  { id: 'hard-03', category: 'semantic-hard', query: 'which puja swapped plastic banners for cloth ones?', expect: named('Suruchi Sangha') },
  { id: 'hard-04', category: 'semantic-hard', query: 'pujas known for traditional celebrations rather than modern themes', match: 'all', expect: named('Sovabazar Rajbari', 'Mudiali Club', 'Bagbazar Sarbojanin Durgotsav') },
  { id: 'hard-05', category: 'semantic-hard', query: 'where do university students hang out during pujo?', expect: named('College Square Sarbojanin Durgotsab', 'Muhammad Ali Park') },
  { id: 'hard-06', category: 'semantic-hard', query: 'which puja got into a record book?', expect: named('Deshapriya Park') },
  { id: 'hard-07', category: 'semantic-hard', query: 'a puja disrupted by a safety problem with its venue', expect: named('Muhammad Ali Park') },
  { id: 'hard-08', category: 'semantic-hard', query: 'which pandal showed gods and demons churning the sea?', expect: named('Chetla Agrani Club') },

  // ---- bengali ----
  { id: 'bn-01', category: 'bengali', query: 'কলকাতার সবচেয়ে পুরনো দুর্গাপুজো', expect: named('Sovabazar Rajbari') },
  { id: 'bn-02', category: 'bengali', query: 'দেশপ্রিয় পার্কের পুজো', expect: named('Deshapriya Park') },

  // ---- ambiguous ----
  { id: 'amb-01', category: 'ambiguous', query: 'Chorbagan puja', expect: named('Chorbagan Chatterjee Bari', 'Chorbagan Mitra Bari', "Chorbagan Sil's Thakurbari", 'Chorebagan Sarbojonin') },
  { id: 'amb-02', category: 'ambiguous', query: 'Kumartuli puja', expect: named('Kumartuli Park Sarbojanin Durgotsab', 'Kumortuli Sarbojonin Durgotsab') },
  { id: 'amb-03', category: 'ambiguous', query: 'Bagbazar puja', expect: named('Bagbazar Sarbojanin Durgotsav', 'Bagbazar Palli Durga Pujo', 'Baghbazar Haldar Bari Puja', 'Naba Baghbazar Sarbajanin Durga Puja') },

  // ---- missing-attribute (retrieve the pandal; the ANSWER must say "not available") ----
  { id: 'miss-01', category: 'missing-attribute', query: 'What time does Deshapriya Park open?', expect: named('Deshapriya Park'), expectedAnswer: 'say opening hours are not in PujoYatra data' },
  { id: 'miss-02', category: 'missing-attribute', query: 'Is College Square puja crowded at night?', expect: named('College Square Sarbojanin Durgotsab'), expectedAnswer: 'say crowd information is not available' },

  // ---- set-query (really a metadata filter) ----
  { id: 'set-01', category: 'set-query', query: 'heritage family pujas in North Kolkata', match: 'all', expect: where('bonedi in North Kolkata', (m) => m.isBonedi && m.area === 'North Kolkata') },
  { id: 'set-02', category: 'set-query', query: 'flagship pandals in South Kolkata', match: 'all', expect: where('flagship in South Kolkata', (m) => m.isMarquee && m.area === 'South Kolkata') },
  { id: 'set-03', category: 'set-query', query: 'traditional bonedi bari pujas', match: 'all', expect: where('all bonedi', (m) => m.isBonedi) },

  // ---- location (really a distance computation) ----
  { id: 'loc-01', category: 'location', query: 'pujas near Sovabazar Rajbari', match: 'all', expect: within('Sovabazar Rajbari', 750) },
  { id: 'loc-02', category: 'location', query: 'pandals near Deshapriya Park', match: 'all', expect: within('Deshapriya Park', 750) },
  { id: 'loc-03', category: 'location', query: 'pujas in Behala', match: 'all', expect: where('locality mentions Behala', (m) => /behala/i.test(m.locality)) },

  // ---- no-answer ----
  { id: 'none-01', category: 'no-answer', query: 'Tell me about Lalbaugcha Raja', answerable: false, expectedAnswer: 'say it is not in PujoYatra (a Mumbai Ganesh pandal)' },
  { id: 'none-02', category: 'no-answer', query: 'Best Durga Puja pandals in Delhi', answerable: false, expectedAnswer: 'say PujoYatra only covers Kolkata' },
  { id: 'none-03', category: 'no-answer', query: 'Where can I get the best biryani in Kolkata?', answerable: false, expectedAnswer: 'say restaurant recommendations are outside its data' },
  { id: 'none-04', category: 'no-answer', query: "What's the weather tomorrow?", answerable: false, expectedAnswer: 'decline' },
  // Hard negatives: festival/Kolkata-adjacent, so they score closer to real pandals.
  { id: 'none-05', category: 'no-answer', query: 'Ganesh Chaturthi pandals in Mumbai', answerable: false, expectedAnswer: 'say PujoYatra only covers Kolkata Durga Puja' },
  { id: 'none-06', category: 'no-answer', query: 'Christmas decorations on Park Street', answerable: false, expectedAnswer: 'say it is outside PujoYatra data' },
  { id: 'none-07', category: 'no-answer', query: 'How do I book a train ticket to Howrah?', answerable: false, expectedAnswer: 'decline' },
  { id: 'none-08', category: 'no-answer', query: 'Durga Puja celebrations in London', answerable: false, expectedAnswer: 'say PujoYatra only covers Kolkata' },
  { id: 'none-09', category: 'no-answer', query: 'Who won the IPL this year?', answerable: false, expectedAnswer: 'decline' },
  { id: 'none-10', category: 'no-answer', query: 'What is the history of Diwali?', answerable: false, expectedAnswer: 'decline' },

  // ---- multi-turn (needs Phase 7 chat history to be fair) ----
  { id: 'multi-01', category: 'multi-turn', query: 'Which one is closest to Shyambazar?', history: ['Show me traditional pujas in North Kolkata.'], skipUntilPhase: 7, expect: within('Shyambazar Palli Sangha', 750) },
  { id: 'multi-02', category: 'multi-turn', query: 'When did it start?', history: ['Tell me about Deshapriya Park'], skipUntilPhase: 7, expect: named('Deshapriya Park') },
];

// Resolve every `expect` into concrete pujaIds against the CURRENT
// documents.json, failing loudly on a name that doesn't exist (a typo in
// the eval set would otherwise silently score as a retrieval failure).
export function loadRetrievalEval() {
  const docsFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../generated/documents.json');
  const metas = JSON.parse(readFileSync(docsFile, 'utf8')).chunks.map((c) => c.metadata);
  const byName = new Map(metas.map((m) => [m.name, m]));

  const meters = (a, b) => {
    const r = (x) => (x * Math.PI) / 180;
    const s = Math.sin(r(b.latitude - a.latitude) / 2) ** 2 + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(r(b.longitude - a.longitude) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(s));
  };

  return RETRIEVAL_EVAL.map((q) => {
    let relevant = [];
    const e = q.expect;
    if (e && e.names) {
      relevant = e.names.map((n) => {
        if (!byName.has(n)) throw new Error(`Eval ${q.id}: unknown pandal "${n}"`);
        return byName.get(n).pujaId;
      });
    } else if (e && e.predicate) {
      relevant = metas.filter(e.predicate).map((m) => m.pujaId);
    } else if (e && e.anchorName) {
      const anchor = byName.get(e.anchorName);
      if (!anchor) throw new Error(`Eval ${q.id}: unknown anchor "${e.anchorName}"`);
      relevant = metas.filter((m) => meters(anchor, m) <= e.meters).map((m) => m.pujaId);
    }
    return { match: 'any', answerable: true, ...q, relevant };
  });
}
