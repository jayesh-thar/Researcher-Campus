import { ILiteratureItem } from '../models/Project';
import { getGenAIClient } from './geminiService';

export interface GateScanResult {
  status: 'PENDING' | 'PASS' | 'SOFT_WARNING' | 'HARD_STOP';
  noveltyScore: number;
  maxOverlapPercent: number;
  whitespaceStatement: string;
  remediationAngle?: string;
  literature: ILiteratureItem[];
  totalHarvested: number;
  initialScoredCount: number;
  comparedBaseline?: {
    proposedMethodology: string;
    publishedBaselineTitle: string;
    publishedMethodology: string;
    highlightedOverlaps: string[];
  };
}

export interface HarvestedRawPaper {
  title: string;
  authors: string[];
  year: number;
  venue: string;
  doiUrl: string;
  abstract: string;
  sourceEngine: 'Crossref' | 'arXiv' | 'OpenAlex' | 'Semantic Scholar' | 'Europe PMC';
  sourceEngines?: Array<'Crossref' | 'arXiv' | 'OpenAlex' | 'Semantic Scholar' | 'Europe PMC'>;
}

// 5 Live Literature Harvester API Base Endpoints
export const HARVESTER_ENDPOINTS = {
  CROSSREF: process.env.CROSSREF_API_URL || 'https://api.crossref.org/works',
  ARXIV: process.env.ARXIV_API_URL || 'https://export.arxiv.org/api/query',
  OPENALEX: process.env.OPENALEX_API_URL || 'https://api.openalex.org/works',
  SEMANTIC_SCHOLAR: process.env.SEMANTIC_SCHOLAR_API_URL || 'https://api.semanticscholar.org/graph/v1/paper/search',
  EUROPE_PMC: process.env.EUROPE_PMC_API_URL || 'https://www.ebi.ac.uk/europepmc/webservices/rest/search'
};

const REQUEST_TIMEOUT_MS = 7000;
const PAPERS_PER_ENGINE = 10;
const MAX_TOTAL_PAPERS = 50;
const INITIAL_SCORED_PAPERS = 10;
let hasLoggedEmbeddingDim = false;

// Helper to fetch with timeout
async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

// Reconstruct readable abstract from OpenAlex inverted index
function reconstructOpenAlexAbstract(invertedIndex?: Record<string, number[]>): string {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (Array.isArray(positions)) {
      for (const pos of positions) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(' ').trim();
}

// Build a clean, non-duplicated search query from the user's title and description
export function buildSearchQuery(academicTitle: string, descriptionOrMethodology: string): string {
  const cleanTitle = (academicTitle || '').trim();
  const cleanDesc = (descriptionOrMethodology || '').trim();

  if (cleanTitle) {
    return cleanTitle;
  }
  return cleanDesc;
}

// ==========================================
// 1. CROSSREF API HARVESTER (up to 10 papers)
// ==========================================
export async function harvestFromCrossref(query: string): Promise<HarvestedRawPaper[]> {
  try {
    const url = `${HARVESTER_ENDPOINTS.CROSSREF}?query=${encodeURIComponent(query)}&rows=${PAPERS_PER_ENGINE}&select=title,author,DOI,published,container-title,abstract`;
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'ResearcherCampus/1.0 (mailto:team@researchercampus.org)' }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = data?.message?.items || [];

    return items
      .map((item: any) => {
        const title = Array.isArray(item.title) ? item.title[0] : (item.title || '');
        if (!title) return null;
        const authors = Array.isArray(item.author)
          ? item.author.map((a: any) => `${a.given || ''} ${a.family || ''}`.trim()).filter(Boolean)
          : [];
        const year = item.published?.['date-parts']?.[0]?.[0] || new Date().getFullYear();
        const venue = Array.isArray(item['container-title']) ? item['container-title'][0] : (item['container-title'] || 'Academic Journal');
        const doiUrl = item.DOI ? (item.DOI.startsWith('http') ? item.DOI : `https://doi.org/${item.DOI}`) : '';
        const rawAbstract = typeof item.abstract === 'string'
          ? item.abstract.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim()
          : '';

        return {
          title,
          authors: authors.length > 0 ? authors.slice(0, 4) : ['Authors unlisted'],
          year,
          venue,
          doiUrl,
          abstract: rawAbstract || 'Abstract not provided by Crossref metadata.',
          sourceEngine: 'Crossref' as const
        };
      })
      .filter(Boolean) as HarvestedRawPaper[];
  } catch (err) {
    console.warn('[Harvester] Crossref fetch error or timeout:', (err as any)?.message);
    return [];
  }
}

// ==========================================
// 2. ARXIV API HARVESTER (Atom XML, up to 10 papers)
// ==========================================
export async function harvestFromArxiv(query: string): Promise<HarvestedRawPaper[]> {
  try {
    const cleanQuery = query.replace(/[^a-zA-Z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    const url = `${HARVESTER_ENDPOINTS.ARXIV}?search_query=all:${encodeURIComponent(cleanQuery)}&start=0&max_results=${PAPERS_PER_ENGINE}&sortBy=relevance&sortOrder=descending`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const xml = await res.text();

    const papers: HarvestedRawPaper[] = [];
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
    let match;

    while ((match = entryRegex.exec(xml)) !== null && papers.length < PAPERS_PER_ENGINE) {
      const entryXml = match[1];
      const titleMatch = /<title>([\s\S]*?)<\/title>/.exec(entryXml);
      const summaryMatch = /<summary>([\s\S]*?)<\/summary>/.exec(entryXml);
      const idMatch = /<id>([\s\S]*?)<\/id>/.exec(entryXml);
      const publishedMatch = /<published>(\d{4})/.exec(entryXml);

      const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
      if (!title) continue;
      const abstract = summaryMatch
        ? summaryMatch[1].replace(/\s+/g, ' ').trim()
        : 'Abstract not provided by arXiv.';
      const doiUrl = idMatch ? idMatch[1].trim() : '';
      const year = publishedMatch ? parseInt(publishedMatch[1], 10) : new Date().getFullYear();

      const authors: string[] = [];
      const authorRegex = /<author>\s*<name>([\s\S]*?)<\/name>\s*<\/author>/g;
      let aMatch;
      while ((aMatch = authorRegex.exec(entryXml)) !== null) {
        authors.push(aMatch[1].trim());
      }

      papers.push({
        title,
        authors: authors.length > 0 ? authors.slice(0, 4) : ['Authors unlisted'],
        year,
        venue: 'arXiv Preprint Repository',
        doiUrl,
        abstract,
        sourceEngine: 'arXiv' as const
      });
    }

    return papers;
  } catch (err) {
    console.warn('[Harvester] arXiv fetch error or timeout:', (err as any)?.message);
    return [];
  }
}

// ==========================================
// 3. OPENALEX API HARVESTER (up to 10 papers, real abstracts)
// ==========================================
export async function harvestFromOpenAlex(query: string): Promise<HarvestedRawPaper[]> {
  try {
    const url = `${HARVESTER_ENDPOINTS.OPENALEX}?search=${encodeURIComponent(query)}&per_page=${PAPERS_PER_ENGINE}`;
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'ResearcherCampus/1.0 (mailto:team@researchercampus.org)' }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const results = data?.results || [];

    return results
      .map((work: any) => {
        const title = work.display_name || '';
        if (!title) return null;
        const authors = Array.isArray(work.authorships)
          ? work.authorships.map((a: any) => a.author?.display_name).filter(Boolean)
          : [];
        const year = work.publication_year || new Date().getFullYear();
        const venue = work.primary_location?.source?.display_name || 'OpenAlex Indexed Publication';
        const doiUrl = work.doi || work.id || '';
        const reconstructedAbstract = reconstructOpenAlexAbstract(work.abstract_inverted_index);

        return {
          title,
          authors: authors.length > 0 ? authors.slice(0, 4) : ['Authors unlisted'],
          year,
          venue,
          doiUrl,
          abstract: reconstructedAbstract || 'Abstract not provided by OpenAlex metadata.',
          sourceEngine: 'OpenAlex' as const
        };
      })
      .filter(Boolean) as HarvestedRawPaper[];
  } catch (err) {
    console.warn('[Harvester] OpenAlex fetch error or timeout:', (err as any)?.message);
    return [];
  }
}

// ==========================================
// 4. SEMANTIC SCHOLAR API HARVESTER (up to 10 papers)
// ==========================================
export async function harvestFromSemanticScholar(query: string): Promise<HarvestedRawPaper[]> {
  try {
    const url = `${HARVESTER_ENDPOINTS.SEMANTIC_SCHOLAR}?query=${encodeURIComponent(query)}&limit=${PAPERS_PER_ENGINE}&fields=title,authors,year,abstract,venue,url`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const papers = data?.data || [];

    return papers
      .map((paper: any) => {
        const title = paper.title || '';
        if (!title) return null;
        const authors = Array.isArray(paper.authors)
          ? paper.authors.map((a: any) => a.name).filter(Boolean)
          : [];
        const year = paper.year || new Date().getFullYear();
        const venue = paper.venue || 'Semantic Scholar Indexed';
        const doiUrl = paper.url || '';
        const abstract = typeof paper.abstract === 'string' && paper.abstract.trim()
          ? paper.abstract.trim()
          : 'Abstract not provided by Semantic Scholar.';

        return {
          title,
          authors: authors.length > 0 ? authors.slice(0, 4) : ['Authors unlisted'],
          year,
          venue,
          doiUrl,
          abstract,
          sourceEngine: 'Semantic Scholar' as const
        };
      })
      .filter(Boolean) as HarvestedRawPaper[];
  } catch (err) {
    console.warn('[Harvester] Semantic Scholar fetch error or timeout:', (err as any)?.message);
    return [];
  }
}

// ==========================================
// 5. EUROPE PMC API HARVESTER (up to 10 papers)
// ==========================================
export async function harvestFromEuropePMC(query: string): Promise<HarvestedRawPaper[]> {
  try {
    const url = `${HARVESTER_ENDPOINTS.EUROPE_PMC}?query=${encodeURIComponent(query)}&format=json&pageSize=${PAPERS_PER_ENGINE}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const resultList = data?.resultList?.result || [];

    return resultList
      .map((item: any) => {
        const title = item.title || '';
        if (!title) return null;
        const authorStr = item.authorString || '';
        const authors = authorStr ? authorStr.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
        const year = item.pubYear ? parseInt(item.pubYear, 10) : new Date().getFullYear();
        const venue = item.journalTitle || 'Europe PMC Indexed Journal';
        const doiUrl = item.doi ? `https://doi.org/${item.doi}` : '';
        const abstract = item.abstractText
          ? item.abstractText.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim()
          : 'Abstract not provided by Europe PMC.';

        return {
          title,
          authors: authors.length > 0 ? authors.slice(0, 4) : ['Authors unlisted'],
          year,
          venue,
          doiUrl,
          abstract,
          sourceEngine: 'Europe PMC' as const
        };
      })
      .filter(Boolean) as HarvestedRawPaper[];
  } catch (err) {
    console.warn('[Harvester] Europe PMC fetch error or timeout:', (err as any)?.message);
    return [];
  }
}

// ==========================================
// MATHEMATICAL VECTOR COSINE SIMILARITY
// ==========================================

// Exact Mathematical Vector Cosine Similarity: DotProduct(A, B) / (||A|| * ||B||)
export function computeVectorCosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA || !vecB || vecA.length === 0 || vecB.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.min(100, Math.max(0, Math.round(similarity * 100)));
}

// TF-IDF N-Gram Term Vectorizer (Deterministic N-dimensional Vector Cosine Fallback)
export function calculateTfIdfVectorCosineSimilarity(textA: string, textB: string): number {
  const tokenize = (text: string) => {
    const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
    const bigrams: string[] = [];
    for (let i = 0; i < words.length - 1; i++) {
      bigrams.push(`${words[i]}_${words[i + 1]}`);
    }
    return [...words, ...bigrams];
  };

  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);
  const vocabulary = Array.from(new Set([...tokensA, ...tokensB]));

  if (vocabulary.length === 0) return 0;

  const countTokens = (tokens: string[]) => {
    const map = new Map<string, number>();
    for (const t of tokens) map.set(t, (map.get(t) || 0) + 1);
    return map;
  };

  const mapA = countTokens(tokensA);
  const mapB = countTokens(tokensB);

  const vecA: number[] = [];
  const vecB: number[] = [];

  for (const term of vocabulary) {
    const tfA = (mapA.get(term) || 0) / (tokensA.length || 1);
    const tfB = (mapB.get(term) || 0) / (tokensB.length || 1);
    const docFreq = (mapA.has(term) ? 1 : 0) + (mapB.has(term) ? 1 : 0);
    const idf = Math.log((2 + 1) / (docFreq + 1)) + 1; // Standard smoothed IDF
    vecA.push(tfA * idf);
    vecB.push(tfB * idf);
  }

  return computeVectorCosineSimilarity(vecA, vecB);
}

// Live Embedding Vector Cosine Similarity via Google Gemini Embedding Models
export async function calculateLiveEmbeddingSimilarity(textA: string, textB: string): Promise<number> {
  const client = getGenAIClient();
  if (client) {
    const candidateEmbeddingModels = ['gemini-embedding-2', 'gemini-embedding-001'];
    for (const embModel of candidateEmbeddingModels) {
      try {
        const embeddingModel = client.getGenerativeModel({ model: embModel });
        const [embA, embB] = await Promise.all([
          embeddingModel.embedContent(textA),
          embeddingModel.embedContent(textB)
        ]);
        const vectorA = embA.embedding?.values;
        const vectorB = embB.embedding?.values;

        if (vectorA && vectorB && vectorA.length > 0) {
          if (!hasLoggedEmbeddingDim) {
            hasLoggedEmbeddingDim = true;
            console.log(`[Embedding] Live vector dimension verified (${embModel}): ${vectorA.length}d`);
          }
          return computeVectorCosineSimilarity(vectorA, vectorB);
        }
      } catch (err: any) {
        console.warn(`[Embedding] Model ${embModel} notice: ${(err as any)?.message || err}. Trying next embedding tier...`);
      }
    }
  }

  // Deterministic TF-IDF N-Gram Vector Cosine Similarity fallback
  return calculateTfIdfVectorCosineSimilarity(textA, textB);
}

// Score a batch of existing papers (used for lazy-loading "Load More" batches)
export async function scoreLiteratureBatch(
  referenceText: string,
  papers: ILiteratureItem[]
): Promise<ILiteratureItem[]> {
  const scored = await Promise.all(
    papers.map(async (paper) => {
      if (typeof paper.similarity === 'number') {
        return paper;
      }
      const compareTarget = `${paper.title}. ${paper.keyTakeaway}`;
      const similarity = await calculateLiveEmbeddingSimilarity(referenceText, compareTarget);
      return {
        ...paper,
        similarity
      };
    })
  );
  return scored;
}

function isMissingAbstract(text: string): boolean {
  return !text || text.toLowerCase().startsWith('abstract not provided');
}

// Round-robin merge across engines, deduplicating by title while merging source names and richer metadata
function interleaveAndDeduplicate(buckets: HarvestedRawPaper[][]): HarvestedRawPaper[] {
  const byTitle = new Map<string, HarvestedRawPaper>();
  const merged: HarvestedRawPaper[] = [];
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));

  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      if (i >= bucket.length) continue;
      const paper = bucket[i];
      const normalized = paper.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normalized.length <= 5) continue;

      const existing = byTitle.get(normalized);
      if (existing) {
        // Track every harvester that returned this paper
        const sources = existing.sourceEngines || [existing.sourceEngine];
        if (!sources.includes(paper.sourceEngine)) {
          sources.push(paper.sourceEngine);
        }
        existing.sourceEngines = sources;

        // Upgrade abstract, DOI, or authors if the duplicate has richer real data
        if (isMissingAbstract(existing.abstract) && !isMissingAbstract(paper.abstract)) {
          existing.abstract = paper.abstract;
        }
        if (!existing.doiUrl && paper.doiUrl) {
          existing.doiUrl = paper.doiUrl;
        }
        if (existing.authors[0] === 'Authors unlisted' && paper.authors[0] !== 'Authors unlisted') {
          existing.authors = paper.authors;
        }
        continue;
      }

      if (merged.length >= MAX_TOTAL_PAPERS) continue;

      const entry: HarvestedRawPaper = {
        ...paper,
        sourceEngines: [paper.sourceEngine]
      };
      byTitle.set(normalized, entry);
      merged.push(entry);
    }
  }
  return merged;
}

// ==========================================
// MASTER 5-ENGINE PARALLEL LITERATURE SCANNER
// ==========================================
export async function executeMultiEngineLiteratureScan(
  academicTitle: string,
  problemStatement: string,
  methodologyOverview: string
): Promise<GateScanResult> {
  const query = buildSearchQuery(academicTitle, methodologyOverview || problemStatement);
  const referenceText = [academicTitle, methodologyOverview || problemStatement].filter(Boolean).join('. ');

  console.log(`[Harvester] Querying 5 live academic engines concurrently for: "${query}"`);

  // Execute all 5 real public API calls concurrently
  const [crossrefRes, arxivRes, openalexRes, semanticRes, europeRes] = await Promise.allSettled([
    harvestFromCrossref(query),
    harvestFromArxiv(query),
    harvestFromOpenAlex(query),
    harvestFromSemanticScholar(query),
    harvestFromEuropePMC(query)
  ]);

  const buckets: HarvestedRawPaper[][] = [
    crossrefRes.status === 'fulfilled' ? crossrefRes.value : [],
    arxivRes.status === 'fulfilled' ? arxivRes.value : [],
    openalexRes.status === 'fulfilled' ? openalexRes.value : [],
    semanticRes.status === 'fulfilled' ? semanticRes.value : [],
    europeRes.status === 'fulfilled' ? europeRes.value : []
  ];

  const uniquePapers = interleaveAndDeduplicate(buckets);
  console.log(
    `[Harvester] Collected ${uniquePapers.length} unique real papers ` +
      `(Crossref: ${buckets[0].length}, arXiv: ${buckets[1].length}, OpenAlex: ${buckets[2].length}, ` +
      `Semantic Scholar: ${buckets[3].length}, Europe PMC: ${buckets[4].length}).`
  );

  // Build standardized ILiteratureItem list (up to 50 papers total)
  const allItems: ILiteratureItem[] = uniquePapers.map((paper, idx) => {
    const authorKey = (paper.authors[0] || 'author').toLowerCase().replace(/[^a-z]/g, '') || 'ref';
    const bibtexKey = `${authorKey}${paper.year}_${idx + 1}`;
    const category: 'BASELINE' | 'COMPETITOR' | 'REFERENCE' =
      idx === 0 ? 'BASELINE' : idx === 1 ? 'COMPETITOR' : 'REFERENCE';
    const sourceLabel = (paper.sourceEngines && paper.sourceEngines.length > 0
      ? paper.sourceEngines
      : [paper.sourceEngine]
    ).join(', ');

    return {
      id: `lit-${idx + 1}`,
      title: paper.title,
      authors: paper.authors,
      year: paper.year,
      venue: `${paper.venue} (${sourceLabel})`,
      doiUrl: paper.doiUrl,
      similarity: null,
      keyTakeaway: paper.abstract,
      category,
      bibtex: `@article{${bibtexKey},\n  author = {${paper.authors.join(' and ')}},\n  title = {${paper.title}},\n  journal = {${paper.venue}},\n  year = {${paper.year}},\n  url = {${paper.doiUrl}}\n}`
    };
  });

  // Honest empty state if all 5 live APIs returned nothing
  if (allItems.length === 0) {
    return {
      status: 'PENDING',
      noveltyScore: 0,
      maxOverlapPercent: 0,
      whitespaceStatement:
        'No live papers were returned from the 5 academic databases (Crossref, arXiv, OpenAlex, Semantic Scholar, Europe PMC). Please check network connectivity or refine your title and try scanning again.',
      literature: [],
      totalHarvested: 0,
      initialScoredCount: 0
    };
  }

  // Score ONLY the initial batch (top 10 papers) for speed and quota efficiency;
  // remaining papers (11–50) are lazy-loaded and scored on demand via /api/literature/score-batch
  const initialBatch = allItems.slice(0, INITIAL_SCORED_PAPERS);
  const remainingBatch = allItems.slice(INITIAL_SCORED_PAPERS);

  const scoredInitial = await scoreLiteratureBatch(referenceText, initialBatch);
  scoredInitial.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));

  // Assign categories based on actual similarity ranking in the top 10
  const rankedInitial = scoredInitial.map((item, idx) => ({
    ...item,
    category: (idx === 0 ? 'BASELINE' : idx <= 2 ? 'COMPETITOR' : 'REFERENCE') as 'BASELINE' | 'COMPETITOR' | 'REFERENCE'
  }));

  const maxOverlap = rankedInitial.reduce((max, p) => Math.max(max, p.similarity ?? 0), 0);
  const noveltyScore = Math.max(0, 100 - maxOverlap);

  let status: 'PASS' | 'SOFT_WARNING' | 'HARD_STOP' = 'PASS';
  let remediationAngle: string | undefined;

  if (maxOverlap > 45) {
    status = 'HARD_STOP';
    remediationAngle =
      'High overlap detected against one or more live papers. Consider differentiating your methodology, dataset, feature engineering, or evaluation metrics.';
  } else if (maxOverlap >= 25) {
    status = 'SOFT_WARNING';
    remediationAngle =
      'Moderate overlap detected with existing literature. Clearly explain how your approach improves upon the closest baseline papers below.';
  }

  const baselinePaper = rankedInitial[0];
  const whitespaceStatement =
    `Scanned ${allItems.length} unique real papers across 5 academic databases and scored the top ${rankedInitial.length}. ` +
    `Closest match: "${baselinePaper.title}" (${baselinePaper.similarity ?? 0}% overlap).`;

  return {
    status,
    noveltyScore,
    maxOverlapPercent: maxOverlap,
    whitespaceStatement,
    remediationAngle,
    literature: [...rankedInitial, ...remainingBatch],
    totalHarvested: allItems.length,
    initialScoredCount: rankedInitial.length,
    comparedBaseline: {
      proposedMethodology: referenceText,
      publishedBaselineTitle: baselinePaper.title,
      publishedMethodology: baselinePaper.keyTakeaway,
      highlightedOverlaps: []
    }
  };
}
