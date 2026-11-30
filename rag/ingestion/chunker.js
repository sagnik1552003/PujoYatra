// Stage 3 of ingestion: decide how documents are cut into the pieces that
// get embedded and retrieved ("chunks").
//
// Strategy: ONE PANDAL = ONE CHUNK, unless a document is too big.
//
// Why not the usual "split everything into ~500-token pieces":
// - PujoYatra's documents are already small and about exactly one thing.
//   The longest is ~510 estimated tokens; a header-only profile is ~30.
//   A retrieval hit then always means "this pandal is relevant", which is
//   the unit the chatbot's answers, sources and tools all work in.
// - Splitting a 3-paragraph history would create chunks like "the lion has
//   a horse's face" with no idea which pandal it belongs to, and the same
//   pandal would show up two or three times in the top results, crowding
//   out other pandals.
//
// When a split DOES happen (a future write-up longer than MAX_CHUNK_TOKENS):
// - It splits on section/paragraph boundaries first (blank lines), only
//   falling back to sentences or words for a single giant paragraph — this
//   is what LangChain's RecursiveCharacterTextSplitter does with these
//   separators.
// - Every chunk gets the document's header (name / locality / area / kind)
//   re-attached, so each chunk still says which pandal it's about. This
//   "contextual header" is why overlap is zero (see config.js).
// - Every chunk keeps all the parent's metadata, plus chunkIndex/chunkCount.
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { Document } from '@langchain/core/documents';
import { MAX_CHUNK_TOKENS, CHUNK_OVERLAP_TOKENS, CHARS_PER_TOKEN } from '../config.js';

export function estimateTokens(text) {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

// See the FORMAT CONTRACT in documentBuilder.js: the header is everything
// before the first blank line.
function splitHeader(pageContent) {
  const cut = pageContent.indexOf('\n\n');
  if (cut === -1) return { header: pageContent, body: '' };
  return { header: pageContent.slice(0, cut), body: pageContent.slice(cut + 2) };
}

function withChunkInfo(doc, chunkIndex, chunkCount) {
  return new Document({
    id: `${doc.metadata.pujaId}#${chunkIndex}`,
    pageContent: doc.pageContent,
    metadata: { ...doc.metadata, chunkIndex, chunkCount },
  });
}

export async function chunkDocuments(documents) {
  const chunks = [];
  let splitCount = 0;

  for (const doc of documents) {
    if (estimateTokens(doc.pageContent) <= MAX_CHUNK_TOKENS) {
      chunks.push(withChunkInfo(doc, 0, 1));
      continue;
    }

    splitCount += 1;
    const { header, body } = splitHeader(doc.pageContent);
    const headerTokens = estimateTokens(header) + 1;

    const splitter = new RecursiveCharacterTextSplitter({
      // Leave room for the header that gets prepended to every piece.
      chunkSize: MAX_CHUNK_TOKENS - headerTokens,
      chunkOverlap: CHUNK_OVERLAP_TOKENS,
      lengthFunction: estimateTokens,
      separators: ['\n\n', '\n', '. ', ' ', ''],
    });

    const pieces = await splitter.createDocuments([body], [doc.metadata], {
      chunkHeader: `${header}\n\n`,
    });
    pieces.forEach((piece, i) => {
      chunks.push(
        new Document({
          id: `${doc.metadata.pujaId}#${i}`,
          pageContent: piece.pageContent,
          // createDocuments adds a `loc` (line range) field; it isn't
          // useful here, so it's dropped to keep metadata predictable.
          metadata: { ...doc.metadata, chunkIndex: i, chunkCount: pieces.length },
        })
      );
    });
  }

  return { chunks, splitCount };
}
