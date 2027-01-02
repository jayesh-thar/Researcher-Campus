import { GoogleGenerativeAI } from '@google/generative-ai';

export interface ReformulateResult {
  academicTitle: string;
  briefDescription: string;
  inferredDomain?: string;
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

  // 3 active Google Gemini model tiers (independent quota pools, minimal failover latency)
  const candidateModels = [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-2.5-flash',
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

// 1. REFORMULATE TITLE & BRIEF DESCRIPTION
export async function reformulateIdea(
  rawInput: string,
  _userProfile?: { persona?: string; primaryDomain?: string; targetVenue?: string }
): Promise<ReformulateResult> {
  const prompt = `
You are an academic writing assistant.
Given the user's research input (which may be a title only, a description only, or both combined), rewrite it into:
1. A clear, concise, publication-ready academic title.
2. A brief, well-structured description (3-5 sentences) summarizing the research goal, problem, and proposed approach.

Rules:
- Stay strictly faithful to the user's input — do NOT add methods, datasets, accuracy numbers, or baselines the user did not mention.
- Use formal, plain academic English (no buzzword fluff).
- Infer the short scientific domain label (e.g., "Health Informatics & Machine Learning").

User Input:
"${rawInput}"

Respond strictly in valid JSON matching this schema:
{
  "academicTitle": "Clear, publication-ready title",
  "briefDescription": "Concise 3-5 sentence academic description/abstract",
  "inferredDomain": "Short scientific domain"
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<ReformulateResult>(aiText);
    if (parsed && parsed.academicTitle && parsed.briefDescription) {
      return {
        academicTitle: parsed.academicTitle.trim(),
        briefDescription: parsed.briefDescription.trim(),
        inferredDomain: parsed.inferredDomain?.trim()
      };
    }
  }

  const err: any = new Error(
    'AI refinement is temporarily unavailable (Gemini API key missing, rate-limited, or returned an invalid response). You can still proceed directly to Stage 2 with your original title and description.'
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

// 3. GENERATE RESEARCH GAPS & OPPORTUNITIES FOR STAGE 3 (Grounded in Stage 2 Literature)
export async function generateResearchGaps(
  academicTitle: string,
  methodologyOverview: string,
  literatureSummary: string = ''
): Promise<ResearchGapItem[]> {
  const prompt = `
Analyze the proposed research and the real published papers retrieved in Stage 2 to identify 3 concrete, actionable scientific research gaps.

Proposed Title: "${academicTitle}"
Proposed Description / Methodology: "${methodologyOverview}"
${literatureSummary ? `\nClosest Published Papers Found in Stage 2:\n${literatureSummary}\n` : ''}
Rules:
- Ground each gap in what the existing papers miss or leave unsolved.
- Explain clearly what existing work lacks ("currentLimitation") and how the proposed work can differentiate ("proposedInnovation").
- Give a realistic impactScore (0-100).

Return strictly in valid JSON array format:
[
  {
    "id": "gap-1",
    "gapTitle": "Clear, concise gap title",
    "currentLimitation": "Specific limitation in existing published work",
    "proposedInnovation": "Concrete improvement or differentiation angle",
    "impactScore": 85
  }
]
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<ResearchGapItem[]>(aiText);
    if (parsed && Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((g, idx) => ({
        id: g.id || `gap-${idx + 1}`,
        gapTitle: g.gapTitle,
        currentLimitation: g.currentLimitation,
        proposedInnovation: g.proposedInnovation,
        impactScore: typeof g.impactScore === 'number' ? Math.min(100, Math.max(0, g.impactScore)) : 80
      }));
    }
  }

  return [];
}

// 3b. REGENERATE A SINGLE RESEARCH GAP WITH USER FEEDBACK
export async function regenerateSingleGap(
  academicTitle: string,
  methodologyOverview: string,
  literatureSummary: string,
  currentGap: ResearchGapItem,
  userInstruction: string
): Promise<ResearchGapItem | null> {
  const prompt = `
Revise ONLY this single research gap based on the researcher's note/instruction, while staying grounded in the proposal and Stage 2 papers.

Proposed Title: "${academicTitle}"
Description / Methodology: "${methodologyOverview}"
${literatureSummary ? `Stage 2 Literature Context:\n${literatureSummary}\n` : ''}
Current Gap:
- Title: ${currentGap.gapTitle}
- Limitation: ${currentGap.currentLimitation}
- Innovation: ${currentGap.proposedInnovation}

Researcher Instruction / Note:
"${userInstruction}"

Return strictly ONE valid JSON object:
{
  "id": "${currentGap.id}",
  "gapTitle": "Updated concise gap title",
  "currentLimitation": "Updated limitation in existing work",
  "proposedInnovation": "Updated concrete innovation addressing the researcher's note",
  "impactScore": 85
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<ResearchGapItem>(aiText);
    if (parsed && parsed.gapTitle && parsed.currentLimitation && parsed.proposedInnovation) {
      return {
        id: currentGap.id,
        gapTitle: parsed.gapTitle,
        currentLimitation: parsed.currentLimitation,
        proposedInnovation: parsed.proposedInnovation,
        impactScore: typeof parsed.impactScore === 'number' ? Math.min(100, Math.max(0, parsed.impactScore)) : 80
      };
    }
  }
  return null;
}

// 3c. ADD A NEW CUSTOM RESEARCH GAP FROM USER PROMPT
export async function generateCustomGap(
  academicTitle: string,
  methodologyOverview: string,
  literatureSummary: string,
  existingGapTitles: string[],
  userPrompt: string
): Promise<ResearchGapItem | null> {
  const prompt = `
Create ONE new, distinct scientific research gap based on the researcher's idea, grounded in the Stage 2 papers, and NOT duplicating any existing gaps.

Proposed Title: "${academicTitle}"
Description / Methodology: "${methodologyOverview}"
${literatureSummary ? `Stage 2 Literature Context:\n${literatureSummary}\n` : ''}
Existing Gaps (do NOT repeat): ${existingGapTitles.join(' | ') || 'None'}

Researcher Prompt:
"${userPrompt}"

Return strictly ONE valid JSON object:
{
  "id": "gap-${Date.now()}",
  "gapTitle": "Clear, distinct new gap title",
  "currentLimitation": "Specific limitation in existing literature",
  "proposedInnovation": "Concrete innovation addressing the researcher's prompt",
  "impactScore": 85
}
`;

  const aiText = await generateWithModelFallback(prompt);
  if (aiText) {
    const parsed = parseJsonSafely<ResearchGapItem>(aiText);
    if (parsed && parsed.gapTitle && parsed.currentLimitation && parsed.proposedInnovation) {
      return {
        id: `gap-${Date.now()}`,
        gapTitle: parsed.gapTitle,
        currentLimitation: parsed.currentLimitation,
        proposedInnovation: parsed.proposedInnovation,
        impactScore: typeof parsed.impactScore === 'number' ? Math.min(100, Math.max(0, parsed.impactScore)) : 80
      };
    }
  }
  return null;
}

// 4. GENERATE TOPIC-ACCURATE ROADMAP
export async function generateDynamicRoadmap(
  academicTitle: string,
  methodologyOverview: string
): Promise<DynamicRoadmapResult> {
  const prompt = `
Generate a tailored 4-phase implementation roadmap strictly for this research proposal:
Title: "${academicTitle}"
Methodology: "${methodologyOverview}"

Rules:
- Recommend 2 real, well-known open datasets relevant to this exact topic with valid public repository URLs.
- Recommend 3 real software tools or libraries suited to this methodology.
- Provide a 4-phase checklist (ENVIRONMENT, DEVELOPMENT, EVALUATION, SYNTHESIS) with 2-3 specific, actionable tasks per phase.
- Do NOT invent dataset sizes or results not known to be standard.

Respond strictly in valid JSON matching this schema:
{
  "datasets": [
    { "name": "Dataset Name", "source": "Repository Name", "description": "Why this dataset fits the task", "url": "https://..." }
  ],
  "tools": [
    { "name": "Tool or Library Name", "category": "Category", "description": "Role in this implementation" }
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
Recommend 4 real, peer-reviewed publication venues (conferences or journals) matched to this research topic:
Title: "${academicTitle}"
Methodology: "${methodologyOverview}"

Rules:
- Only list real venues in the exact domain.
- Do NOT fabricate exact upcoming submission dates; if uncertain, state "Check official CFP" or "Rolling".
- Explain specifically why each venue fits this paper.

Respond strictly in valid JSON matching this schema:
{
  "venues": [
    {
      "name": "Full Venue Name",
      "acronym": "Acronym",
      "tier": "Conference or Journal Tier",
      "coreRank": "CORE Rank or IF",
      "acceptanceRate": "Typical range or N/A",
      "deadline": "Check official CFP or Rolling",
      "location": "Location or Online",
      "mode": "HYBRID",
      "url": "https://...",
      "relevanceReason": "Specific fit with the paper's domain and method"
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




