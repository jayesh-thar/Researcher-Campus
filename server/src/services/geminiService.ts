import { GoogleGenerativeAI } from '@google/generative-ai';

export interface ReformulateResult {
  academicTitle: string;
  problemStatement: string;
  methodologyOverview: string;
  targetMetrics: string[];
  healthScore: number;
  clarityNotes: string;
  inferredDomain: string;
}

export interface DynamicLiteraturePaper {
  title: string;
  authors: string[];
  year: number;
  venue: string;
  doiUrl: string;
  abstract: string;
  category: 'BASELINE' | 'COMPETITOR' | 'REFERENCE';
  overlapReason: string;
}

export interface ResearchGapItem {
  id: string;
  gapTitle: string;
  currentLimitation: string;
  proposedInnovation: string;
  impactScore: number;
}

export interface DynamicRoadmapResult {
  datasets: Array<{
    name: string;
    source: string;
    description: string;
    url: string;
  }>;
  tools: Array<{
    name: string;
    category: string;
    description: string;
  }>;
  milestones: Array<{
    phase: 'ENVIRONMENT' | 'DEVELOPMENT' | 'EVALUATION' | 'SYNTHESIS';
    tasks: string[];
  }>;
}

export interface DynamicVenueResult {
  venues: Array<{
    name: string;
    acronym: string;
    tier: string;
    coreRank: string;
    acceptanceRate: string;
    deadline: string;
    location: string;
    mode: 'HYBRID' | 'IN_PERSON' | 'VIRTUAL';
    url: string;
    relevanceReason: string;
  }>;
}

// DYNAMIC RUNTIME GEMINI CLIENT ACQUISITION (Supports GOOGLE_API_KEY and GEMINI_API_KEY Auth Keys)
export function getGenAIClient(): GoogleGenerativeAI | null {
  const key = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY)?.trim() || '';
  if (!key || key.includes('xxxx') || key === 'your_gemini_api_key_here' || key.length < 10) {
    return null;
  }
  return new GoogleGenerativeAI(key);
}

// CASCADING MULTI-MODEL FALLBACK CHAIN WITH AUTOMATIC QUOTA & RATE-LIMIT FAILOVER
async function generateWithModelFallback(prompt: string, isJson: boolean = true): Promise<string | null> {
  const client = getGenAIClient();
  if (!client) return null;

  // Active Google Gemini model tiers — each has its own independent rate-limit pool in Google AI Studio
  const candidateModels = [
    // 1. User Priority Models
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    // 2. High-Speed, High-RPM Free Tiers (independent quota pools)
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash-lite',
    'gemini-1.5-flash',
    'gemini-1.5-flash-8b',
    // 3. High-Capacity Context Backup
    'gemini-1.5-pro',
  ];

  for (const modelName of candidateModels) {
    try {
      const model = client.getGenerativeModel({
        model: modelName,
        generationConfig: isJson ? { responseMimeType: 'application/json' } : undefined
      });
      const result = await model.generateContent(prompt);
      const text = result.response.text();
      if (text && text.trim().length > 0) {
        return text;
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      const isQuotaOrLimitError =
        msg.includes('429') ||
        msg.includes('404') ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.toLowerCase().includes('quota') ||
        msg.toLowerCase().includes('rate limit') ||
        msg.toLowerCase().includes('rate_limit') ||
        msg.toLowerCase().includes('exhausted') ||
        msg.toLowerCase().includes('unavailable') ||
        msg.toLowerCase().includes('no longer available') ||
        msg.toLowerCase().includes('overloaded');

      if (isQuotaOrLimitError) {
        console.warn(`[Gemini AI] Model ${modelName} reached rate-limit/quota or unavailable (${msg.slice(0, 75)}...). Seamlessly shifting to next model in cascade...`);
        continue;
      }

      // If error is JSON formatting related, attempt plain text fallback on this model
      try {
        const fallbackModel = client.getGenerativeModel({ model: modelName });
        const res = await fallbackModel.generateContent(prompt);
        const plainText = res.response.text();
        if (plainText && plainText.trim().length > 0) {
          return plainText;
        }
      } catch (innerErr: any) {
        console.warn(`[Gemini AI] Model ${modelName} notice: ${innerErr?.message || innerErr}`);
      }
    }
  }
  return null;
}

function parseJsonSafely<T>(text: string): T | null {
  try {
    const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      return JSON.parse(match[0]) as T;
    }
    return JSON.parse(cleaned) as T;
  } catch (e) {
    return null;
  }
}

// 1. REFORMULATE PROPOSAL
export async function reformulateIdea(
  rawInput: string,
  userProfile?: { persona?: string; primaryDomain?: string; targetVenue?: string }
): Promise<ReformulateResult> {
  const prompt = `
You are an expert principal academic research advisor and senior reviewer for top IEEE, ACM, and Nature journals.
Analyze the researcher's input and transform it into a publication-grade scientific proposal.
Whether the user provides a brief 1-sentence thought (student level) or a specialized technical abstract (senior researcher level), formulate a rigorous, empirically sound academic specification.

Infer the exact scientific domain (e.g. Healthcare & Clinical ML, Distributed Systems, NLP & LLMs, Computer Vision, Cybersecurity, Quantum Computing).
Generate domain-appropriate evaluation metrics (e.g. for disease classification/ML: AUC-ROC, Sensitivity, Precision, F1-Score; for Systems: Latency (ms), Throughput (req/s), Memory (MB); for NLP: BLEU-4, Perplexity, ROUGE-L).

Researcher Input:
"${rawInput}"

Respond strictly in valid JSON matching this structure:
{
  "academicTitle": "Concise, publication-ready academic title reflecting the exact method and application",
  "problemStatement": "Rigorous 2-3 sentence scientific problem statement detailing domain challenges, class imbalance, latency, or theoretical gaps",
  "methodologyOverview": "Detailed 3-4 sentence methodological formulation detailing algorithms, feature engineering, architectures, or baselines",
  "targetMetrics": ["Metric 1 (e.g. AUC-ROC %)", "Metric 2 (e.g. Sensitivity %)", "Metric 3 (e.g. Precision %)"],
  "healthScore": 94,
  "clarityNotes": "Appraisal of proposal strengths, novelty factors, and scope boundaries",
  "inferredDomain": "Exact Scientific Domain"
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<ReformulateResult>(aiText);
    if (parsed && parsed.academicTitle) {
      return parsed;
    }
  }

  const err: any = new Error(
    'AI reformulation is temporarily unavailable (Gemini API key missing, rate-limited, or returned an invalid response). You can still proceed directly to Stage 2 with your original title and description.'
  );
  err.statusCode = 503;
  throw err;
}

// 2. GENERATE TOPIC-ACCURATE LITERATURE
export async function generateDynamicLiterature(
  academicTitle: string,
  methodologyOverview: string
): Promise<DynamicLiteraturePaper[]> {
  const prompt = `
You are an academic literature synthesis specialist.
Based on the following research proposal, generate 3 published peer-reviewed papers (IEEE, ACM, Springer, Nature, Elsevier):
1. A Foundational BASELINE paper in this exact field.
2. A Direct COMPETITOR paper addressing similar objectives.
3. A Methodological REFERENCE paper providing foundational datasets or surveys.

Title: "${academicTitle}"
Methodology: "${methodologyOverview}"

Respond strictly in valid JSON array format:
[
  {
    "title": "Full Published Paper Title",
    "authors": ["A. Author", "B. Co-Author"],
    "year": 2024,
    "venue": "Top Journal or Conference Name (e.g. IEEE Trans. on Biomedical Eng. or IEEE ICSE)",
    "doiUrl": "https://doi.org/10.1109/JBHI.2024.123456",
    "abstract": "2-3 sentence summary of what this published paper does and its limitations compared to the proposed work.",
    "category": "BASELINE",
    "overlapReason": "Specific overlap analysis explaining what baseline did versus what proposed work advances."
  },
  {
    "title": "Direct Competitor Paper Title",
    "authors": ["C. Researcher", "D. Scientist"],
    "year": 2025,
    "venue": "Top Conference",
    "doiUrl": "https://doi.org/10.1016/j.compbiomed.2025.789012",
    "abstract": "2-3 sentence summary of competing method.",
    "category": "COMPETITOR",
    "overlapReason": "Specific distinction between competitor approach and proposed methodology."
  },
  {
    "title": "Foundational Survey / Reference Title",
    "authors": ["E. Expert", "F. Scholar"],
    "year": 2023,
    "venue": "Top Venue",
    "doiUrl": "https://doi.org/10.1038/s41746-023-00891-w",
    "abstract": "2-3 sentence summary of benchmark survey or reference framework.",
    "category": "REFERENCE",
    "overlapReason": "Why this is a key reference for benchmark evaluation."
  }
]
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<DynamicLiteraturePaper[]>(aiText);
    if (parsed && Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  }

  return [];
}

// 3. GENERATE RESEARCH GAPS & OPPORTUNITIES FOR STAGE 3
export async function generateResearchGaps(
  academicTitle: string,
  methodologyOverview: string
): Promise<ResearchGapItem[]> {
  const prompt = `
Analyze the state-of-the-art literature for this proposal and identify 3 critical scientific gaps:
Title: "${academicTitle}"
Methodology: "${methodologyOverview}"

Return strictly in JSON array format:
[
  {
    "id": "gap-1",
    "gapTitle": "Clear, concise gap title",
    "currentLimitation": "Why current baseline literature fails or is inadequate",
    "proposedInnovation": "How the proposed methodology solves this limitation",
    "impactScore": 94
  }
]
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<ResearchGapItem[]>(aiText);
    if (parsed && Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  }

  return [];
}

// 4. GENERATE TOPIC-ACCURATE ROADMAP
export async function generateDynamicRoadmap(
  academicTitle: string,
  methodologyOverview: string
): Promise<DynamicRoadmapResult> {
  const prompt = `
Generate a tailored 4-phase implementation roadmap for this specific scientific paper:
Title: "${academicTitle}"
Methodology: "${methodologyOverview}"

Recommend:
1. 2 realistic open datasets with exact links (e.g. Kaggle, HuggingFace, UCI Machine Learning Repository).
2. 3 essential software tools/libraries tailored to this topic (e.g. LightGBM, scikit-learn, PyTorch, imbalanced-learn, SHAP, Docker).
3. A 4-phase milestone checklist (ENVIRONMENT, DEVELOPMENT, EVALUATION, SYNTHESIS) with 2-3 specific technical tasks per phase.

Respond strictly in valid JSON:
{
  "datasets": [
    { "name": "Dataset Name", "source": "Kaggle / HuggingFace / UCI", "description": "Brief description of data size and features", "url": "https://kaggle.com/" }
  ],
  "tools": [
    { "name": "Tool / Library Name", "category": "ML Framework / Optimization / Analytics", "description": "Why it is needed for this paper" }
  ],
  "milestones": [
    { "phase": "ENVIRONMENT", "tasks": ["Task 1", "Task 2"] },
    { "phase": "DEVELOPMENT", "tasks": ["Task 1", "Task 2"] },
    { "phase": "EVALUATION", "tasks": ["Task 1", "Task 2"] },
    { "phase": "SYNTHESIS", "tasks": ["Task 1", "Task 2"] }
  ]
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<DynamicRoadmapResult>(aiText);
    if (parsed && parsed.datasets && parsed.milestones) {
      return parsed;
    }
  }

  const err: any = new Error('AI roadmap generation is temporarily unavailable. Please check your Gemini API key or retry shortly.');
  err.statusCode = 503;
  throw err;
}

// 5. GENERATE TOPIC-ACCURATE TARGET VENUES
export async function generateDynamicVenues(
  academicTitle: string,
  methodologyOverview: string
): Promise<DynamicVenueResult> {
  const prompt = `
Recommend 4 premier academic publication venues (Conferences and Journals) strictly tailored to this paper topic:
Title: "${academicTitle}"
Methodology: "${methodologyOverview}"

Include CORE rank or Impact Factor, typical acceptance rate, deadline, location, mode (HYBRID/IN_PERSON/VIRTUAL), URL, and specific relevance reason.

Respond strictly in valid JSON:
{
  "venues": [
    {
      "name": "Full Venue Name",
      "acronym": "IEEE BHI / ACM KDD / Nature Digital Medicine",
      "tier": "Flagship Conference / Top Journal",
      "coreRank": "A*",
      "acceptanceRate": "18.5%",
      "deadline": "November 15, 2026",
      "location": "Boston, MA / London, UK / Hybrid",
      "mode": "HYBRID",
      "url": "https://conf.researchr.org",
      "relevanceReason": "Directly publishes predictive clinical machine learning and feature interaction studies."
    }
  ]
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<DynamicVenueResult>(aiText);
    if (parsed && parsed.venues && parsed.venues.length > 0) {
      return parsed;
    }
  }

  return { venues: [] };
}

// 6. CONVERSATION-AWARE RESEARCH AI ASSISTANT CHAT
export async function chatWithAiAssistant(
  instruction: string,
  context: {
    projectTitle: string;
    methodology: string;
    currentStage: number;
    draftMarkdown?: string;
    existingTasks?: string[];
  }
): Promise<{ reply: string; suggestedTasks?: string[]; suggestedText?: string }> {
  const prompt = `
You are Researcher Campus AI Co-Pilot, an intelligent academic co-advisor.
Project Title: "${context.projectTitle}"
Methodology Context: "${context.methodology}"
Current Pipeline Stage: Stage ${context.currentStage}

User message: "${instruction}"

Guidelines:
1. If the user is just saying hello ("hi", "hey", "nhi", "yes", "ok"), greet them politely, summarize where they stand in Stage ${context.currentStage}, and ask what aspect of their methodology or paper they'd like help with. DO NOT return suggestedTasks for simple greetings.
2. If the user explicitly asks to add or generate tasks/milestones (e.g., "add ablation experiment", "generate 2 evaluation tasks"), return specific tasks in "suggestedTasks".
3. If the user asks for paper text or paragraph generation, return formal academic prose in "suggestedText".
4. Always provide helpful, conversational academic guidance tailored directly to "${context.projectTitle}".

Respond strictly in valid JSON:
{
  "reply": "Conversational, intelligent, context-aware answer",
  "suggestedTasks": [], // Only populate if user requested task creation
  "suggestedText": "" // Only populate if user requested paper drafting
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<{ reply: string; suggestedTasks?: string[]; suggestedText?: string }>(aiText);
    if (parsed && parsed.reply) {
      return parsed;
    }
  }

  return {
    reply: 'The AI assistant is temporarily unavailable (API key missing, rate-limited, or network error). Please try again in a moment.'
  };
}

// 7. PAPER AUDIT WITH HUMANIZATION METRICS
export async function auditPaperWithHumanization(
  markdownContent: string,
  academicTitle: string
): Promise<{
  overallScore: number;
  humanizationScore: number;
  noveltyScore: number;
  guards: Array<{
    name: string;
    status: 'PASS' | 'WARNING' | 'FAIL';
    message: string;
    autoFixAvailable: boolean;
  }>;
  strengths: string[];
  improvements: string[];
}> {
  const prompt = `
Perform a rigorous academic pre-flight audit of this paper manuscript:
Title: "${academicTitle}"
Content:
${markdownContent.slice(0, 4000)}

Audit for:
1. Citation & Reference Integrity.
2. Double-Blind Review Anonymity.
3. Academic Tone & Humanization (avoids repetitive generic AI patterns).
4. Structural Completeness (Abstract, Methodology, Evaluation, Discussion).

Respond strictly in valid JSON:
{
  "overallScore": 94,
  "humanizationScore": 96,
  "noveltyScore": 91,
  "guards": [
    { "name": "Citation Integrity", "status": "PASS", "message": "All citations contain formal academic attribution.", "autoFixAvailable": false },
    { "name": "Double-Blind Anonymity", "status": "PASS", "message": "No institutional affiliations detected in blind draft.", "autoFixAvailable": false },
    { "name": "Academic Tone & Humanization", "status": "PASS", "message": "High academic vocabulary variance with natural discourse markers.", "autoFixAvailable": false },
    { "name": "Methodology Rigor", "status": "PASS", "message": "Mathematical formulations and baselines clearly declared.", "autoFixAvailable": false }
  ],
  "strengths": ["Clear mathematical baseline comparisons", "Strong empirical metric declarations"],
  "improvements": ["Consider adding ablation study discussion on interaction terms"]
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<{
      overallScore: number;
      humanizationScore: number;
      noveltyScore: number;
      guards: Array<{ name: string; status: 'PASS' | 'WARNING' | 'FAIL'; message: string; autoFixAvailable: boolean }>;
      strengths: string[];
      improvements: string[];
    }>(aiText);
    if (parsed && typeof parsed.overallScore === 'number') {
      return parsed;
    }
  }

  const err: any = new Error('AI pre-flight audit is temporarily unavailable. Please check your Gemini API key or retry shortly.');
  err.statusCode = 503;
  throw err;
}




