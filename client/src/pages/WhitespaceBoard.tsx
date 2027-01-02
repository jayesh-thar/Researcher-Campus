import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  BookOpen, ExternalLink, Download, FileText, CheckCircle2, 
  ArrowRight, Filter, Search, Award, Compass, RefreshCw, Eye, X, Copy, Check, Lightbulb, Sparkles, Layers
} from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { BibtexImportModal } from '../components/ui/BibtexImportModal';
import { SidePaperDrawer } from '../components/layout/SidePaperDrawer';
import { api } from '../services/api';

export interface LiteratureItem {
  id: string;
  title: string;
  authors: string[];
  year: number;
  venue: string;
  doiUrl: string;
  similarity: number | null;
  keyTakeaway: string;
  category: 'BASELINE' | 'COMPETITOR' | 'REFERENCE';
  bibtex: string;
}

export interface ResearchGapItem {
  id: string;
  gapTitle: string;
  currentLimitation: string;
  proposedInnovation: string;
  impactScore: number;
  isSelected?: boolean;
  userNote?: string;
}

export function WhitespaceBoard() {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState<boolean>(true);
  const [gapsLoading, setGapsLoading] = useState<boolean>(false);
  const [gapsError, setGapsError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'PAPERS' | 'GAPS'>('GAPS');
  const [newGapPrompt, setNewGapPrompt] = useState<string>('');
  const [addingGap, setAddingGap] = useState<boolean>(false);
  const [regeneratingGapId, setRegeneratingGapId] = useState<string | null>(null);
  const [gapNotes, setGapNotes] = useState<Record<string, string>>({});
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [filterCategory, setFilterCategory] = useState<'ALL' | 'BASELINE' | 'COMPETITOR' | 'REFERENCE'>('ALL');
  const [whitespaceText, setWhitespaceText] = useState<string>('');
  const [literatureItems, setLiteratureItems] = useState<LiteratureItem[]>([]);
  const [researchGaps, setResearchGaps] = useState<ResearchGapItem[]>([]);
  const [projectTitle, setProjectTitle] = useState<string>('');
  const [selectedPaper, setSelectedPaper] = useState<LiteratureItem | null>(null);
  const [copiedBibtex, setCopiedBibtex] = useState<boolean>(false);

  const loadResearchGaps = async () => {
    setGapsLoading(true);
    setGapsError(null);
    try {
      const gapsRes = await api.get(`/project/${id || 'demo'}/gaps`);
      const gaps = gapsRes.data.gaps || [];
      setResearchGaps(gaps);
      if (gaps.length === 0) {
        setGapsError('AI research gaps could not be generated right now (Gemini API key missing or rate-limited). You can retry anytime.');
      }
    } catch (err) {
      console.error('Fetch gaps error:', err);
      setGapsError('Failed to fetch AI research gaps. Please retry in a moment.');
    } finally {
      setGapsLoading(false);
    }
  };

  const fetchWhitespaceData = async () => {
    setLoading(true);
    try {
      const response = await api.get(`/project/${id || 'demo'}`);
      const project = response.data.project;
      if (project) {
        setProjectTitle(project.academicTitle || project.title || 'Research Proposal');
        setWhitespaceText(
          project.gateResult?.whitespaceStatement ||
          'No literature scan summary available yet.'
        );
        if (project.literature && project.literature.length > 0) {
          setLiteratureItems(project.literature);
        } else {
          const scanRes = await api.post('/literature/scan', {
            projectId: id,
            academicTitle: project.academicTitle || project.title,
            methodologyOverview: project.methodologyOverview || project.rawInput
          });
          setLiteratureItems(scanRes.data.gateScan.literature || []);
        }
        if (project.gaps && project.gaps.length > 0) {
          setResearchGaps(project.gaps);
        }
      }

      // Show papers immediately without waiting for AI gap synthesis
      setLoading(false);

      // Advance stage to 3 (only moves forward, never back)
      api.put(`/project/${id || 'demo'}/stage`, { stage: 3 }).catch(() => {});

      // Fetch AI Research Gaps in background if not already cached
      if (!project?.gaps || project.gaps.length === 0) {
        loadResearchGaps();
      }
    } catch (err) {
      console.error('Fetch whitespace error:', err);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWhitespaceData();
  }, [id]);

  const handleExportAllBibtex = () => {
    const combined = literatureItems.map((l) => l.bibtex).join('\n\n');
    const blob = new Blob([combined], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `references_${id || 'project'}.bib`;
    link.click();
  };

  const handleSaveImportedBibtex = (bibtexText: string) => {
    const titleMatch = bibtexText.match(/title\s*=\s*[{"]([^}"]+)[}"]/i);
    const authorMatch = bibtexText.match(/author\s*=\s*[{"]([^}"]+)[}"]/i);
    const yearMatch = bibtexText.match(/year\s*=\s*[{"]?(\d{4})[}"]?/i);
    const journalMatch = bibtexText.match(/(?:journal|booktitle)\s*=\s*[{"]([^}"]+)[}"]/i);

    const newItem: LiteratureItem = {
      id: `lit-custom-${Date.now()}`,
      title: titleMatch ? titleMatch[1] : 'Imported BibTeX Reference',
      authors: authorMatch ? authorMatch[1].split(' and ') : ['Custom Author'],
      year: yearMatch ? parseInt(yearMatch[1], 10) : 2025,
      venue: journalMatch ? journalMatch[1] : 'Custom Academic Venue',
      doiUrl: 'https://doi.org/',
      similarity: 10,
      keyTakeaway: 'User-imported reference for custom literature whitespace mapping.',
      category: 'REFERENCE',
      bibtex: bibtexText
    };

    setLiteratureItems((prev) => [...prev, newItem]);
  };

  const handleToggleGapSelected = async (gap: ResearchGapItem) => {
    const nextSelected = !gap.isSelected;
    setResearchGaps((prev) =>
      prev.map((g) => (g.id === gap.id ? { ...g, isSelected: nextSelected } : g))
    );
    try {
      await api.patch(`/project/${id || 'demo'}/gaps/${gap.id}`, { isSelected: nextSelected });
    } catch (err) {
      console.error('Toggle gap selection error:', err);
    }
  };

  const handleRegenerateGap = async (gapId: string) => {
    setRegeneratingGapId(gapId);
    setGapsError(null);
    try {
      const note = gapNotes[gapId] || '';
      const res = await api.post(`/project/${id || 'demo'}/gaps/${gapId}/regenerate`, { note });
      const updated = res.data.gap;
      if (updated) {
        setResearchGaps((prev) => prev.map((g) => (g.id === gapId ? updated : g)));
      }
    } catch (err: any) {
      console.error('Regenerate gap error:', err);
      setGapsError(err.response?.data?.error || 'Failed to regenerate this gap. Please retry.');
    } finally {
      setRegeneratingGapId(null);
    }
  };

  const handleAddGapWithAi = async () => {
    const prompt = newGapPrompt.trim();
    if (!prompt) return;
    setAddingGap(true);
    setGapsError(null);
    try {
      const res = await api.post(`/project/${id || 'demo'}/gaps/add`, { prompt });
      const created = res.data.gap;
      if (created) {
        setResearchGaps((prev) => [...prev, created]);
        setNewGapPrompt('');
      }
    } catch (err: any) {
      console.error('Add gap error:', err);
      setGapsError(err.response?.data?.error || 'Failed to generate custom gap. Please retry.');
    } finally {
      setAddingGap(false);
    }
  };

  const handleCopyBibtex = (bibtex: string) => {
    navigator.clipboard.writeText(bibtex);
    setCopiedBibtex(true);
    setTimeout(() => setCopiedBibtex(false), 2500);
  };

  const filteredItems = literatureItems.filter((item) => {
    if (filterCategory === 'ALL') return true;
    return item.category === filterCategory;
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-6 sm:py-8 flex flex-col space-y-6">
        {/* Stage Header Breadcrumb */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center space-x-2 text-xs font-mono text-navy-800 mb-1 font-semibold">
              <span>STAGE 3 OF 6</span>
              <span>•</span>
              <span>AI RESEARCH GAPS & LITERATURE MATRIX</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Academic Literature Whitespace Matrix</h1>
            {projectTitle && (
              <p className="text-xs text-slate-600 font-mono mt-0.5 truncate max-w-2xl">
                Topic: {projectTitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportAllBibtex}
              leftIcon={<Download className="w-3.5 h-3.5" />}
            >
              Export .bib
            </Button>

            <Link to={`/project/${id || 'demo'}/roadmap`}>
              <Button size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                Proceed to Stage 4: Implementation Roadmap
              </Button>
            </Link>
          </div>
        </div>

        {/* Dynamic Whitespace Discovery Callout */}
        <Card className="bg-navy-900 text-white border-navy-800 space-y-3">
          <div className="flex items-center space-x-2">
            <Compass className="w-5 h-5 text-amber-400" />
            <h2 className="font-bold text-base tracking-tight">Novel Scientific Contribution Angle</h2>
          </div>
          <p className="text-xs text-slate-200 leading-relaxed font-sans">
            {whitespaceText}
          </p>
        </Card>

        {/* View Switcher: Published Papers vs AI Research Gaps */}
        <div className="flex items-center space-x-3 bg-white p-1.5 border border-slate-200 rounded max-w-md">
          <button
            onClick={() => setActiveTab('PAPERS')}
            className={`flex-1 py-1.5 px-3 rounded text-xs font-medium transition-colors flex items-center justify-center space-x-1.5 ${
              activeTab === 'PAPERS'
                ? 'bg-navy-800 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Published Baseline Matrix ({literatureItems.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('GAPS')}
            className={`flex-1 py-1.5 px-3 rounded text-xs font-medium transition-colors flex items-center justify-center space-x-1.5 ${
              activeTab === 'GAPS'
                ? 'bg-navy-800 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
            <span>AI Research Gaps ({researchGaps.length})</span>
          </button>
        </div>

        {/* TAB 1: Published Baselines */}
        {activeTab === 'PAPERS' && (
          <div className="space-y-4">
            {/* Filter Controls & BibTeX Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 p-3 rounded shadow-xs">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider font-mono">Filter:</span>
                {(['ALL', 'BASELINE', 'COMPETITOR', 'REFERENCE'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setFilterCategory(cat)}
                    className={`px-2.5 py-1 rounded text-xs font-mono font-semibold transition-colors ${
                      filterCategory === cat
                        ? 'bg-navy-800 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <Button
                size="sm"
                variant="secondary"
                onClick={() => setIsImportModalOpen(true)}
                leftIcon={<BookOpen className="w-3.5 h-3.5" />}
              >
                Import Custom BibTeX
              </Button>
            </div>

            {/* Loading Skeleton */}
            {loading ? (
              <div className="space-y-4">
                <div className="h-6 w-56 bg-slate-200 rounded animate-pulse" />
                {[1, 2, 3].map((i) => (
                  <div key={i} className="bg-white border border-slate-200 rounded p-5 space-y-3 animate-pulse">
                    <div className="flex justify-between items-center">
                      <div className="h-4 w-72 bg-slate-200 rounded" />
                      <div className="h-4 w-20 bg-slate-200 rounded" />
                    </div>
                    <div className="h-12 bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {filteredItems.map((paper) => (
                  <Card
                    key={paper.id}
                    className="bg-white border-slate-200 hover:border-navy-800 transition-all cursor-pointer space-y-3"
                    onClick={() => setSelectedPaper(paper)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <Badge variant={paper.category === 'BASELINE' ? 'stop' : paper.category === 'COMPETITOR' ? 'warning' : 'info'} size="sm">
                            {paper.category}
                          </Badge>
                          <span className="font-mono text-xs text-slate-500 font-semibold">{paper.venue} ({paper.year})</span>
                        </div>
                        <h3 className="font-bold text-slate-900 text-sm hover:text-navy-800">{paper.title}</h3>
                        <p className="text-xs text-slate-500 font-mono">Authors: {paper.authors.join(', ')}</p>
                      </div>

                      <span className="font-mono text-xs font-bold text-navy-800 shrink-0">
                        {typeof paper.similarity === 'number' ? `${paper.similarity}% Overlap` : 'Not Scored'}
                      </span>
                    </div>

                    <div className="bg-slate-50 border border-slate-100 p-3 rounded space-y-1 text-xs">
                      <span className="font-bold text-slate-700 uppercase tracking-wider block font-mono text-[10px]">
                        Methodology Distinction / Gap:
                      </span>
                      <p className="text-slate-700 leading-relaxed font-sans">{paper.keyTakeaway}</p>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs font-mono">
                      <span className="text-navy-800 font-semibold flex items-center">
                        <Eye className="w-3.5 h-3.5 mr-1" /> View Full Abstract & BibTeX
                      </span>
                      {paper.doiUrl && (
                        <a
                          href={paper.doiUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-slate-500 hover:text-navy-800 hover:underline flex items-center"
                        >
                          Publisher DOI <ExternalLink className="w-3 h-3 ml-1" />
                        </a>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: AI Research Gaps & Opportunity Discovery */}
        {activeTab === 'GAPS' && (
          <div className="space-y-4">
            {/* Add Custom Gap with AI Bar */}
            <Card className="bg-white border-slate-200 p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <input
                type="text"
                value={newGapPrompt}
                onChange={(e) => setNewGapPrompt(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddGapWithAi()}
                placeholder="Describe another research gap you want AI to analyze and add..."
                className="flex-1 bg-slate-50 border border-slate-300 rounded px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-navy-600"
              />
              <Button
                size="sm"
                onClick={handleAddGapWithAi}
                isLoading={addingGap}
                leftIcon={<Sparkles className="w-3.5 h-3.5" />}
              >
                Add Gap with AI
              </Button>
            </Card>

            {gapsError && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">
                {gapsError}
              </div>
            )}

            {gapsLoading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <Card key={i} className="bg-white border-slate-200 p-5 space-y-3 animate-pulse">
                    <div className="h-4 w-64 bg-slate-200 rounded" />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="h-20 bg-slate-100 rounded" />
                      <div className="h-20 bg-slate-100 rounded" />
                    </div>
                  </Card>
                ))}
              </div>
            ) : researchGaps.length === 0 ? (
              <Card className="bg-white border-slate-200 p-8 text-center space-y-3">
                <Lightbulb className="w-8 h-8 text-amber-500 mx-auto" />
                <h3 className="font-bold text-slate-900 text-sm">No AI Research Gaps Generated Yet</h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  {gapsError || 'Click below to analyze your Stage 2 literature and synthesize concrete research gaps.'}
                </p>
                <div className="pt-1">
                  <Button
                    size="sm"
                    onClick={loadResearchGaps}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                  >
                    Generate AI Research Gaps
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {researchGaps.map((gap) => (
                  <Card
                    key={gap.id}
                    className={`bg-white space-y-3 transition-all ${
                      gap.isSelected ? 'border-emerald-400 ring-1 ring-emerald-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <label className="flex items-start space-x-2.5 cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={Boolean(gap.isSelected)}
                          onChange={() => handleToggleGapSelected(gap)}
                          className="mt-0.5 w-4 h-4 accent-navy-800 rounded"
                        />
                        <div className="space-y-0.5">
                          <div className="flex items-center space-x-1.5">
                            <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                            <h3 className="font-bold text-slate-900 text-sm">{gap.gapTitle}</h3>
                          </div>
                          {gap.isSelected && (
                            <span className="text-[10px] font-mono text-emerald-700 font-semibold">
                              Agreed & Selected for Roadmap
                            </span>
                          )}
                        </div>
                      </label>
                      <div className="font-mono text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shrink-0">
                        Impact: {gap.impactScore}/100
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-1">
                      <div className="bg-red-50/60 border border-red-200 p-3 rounded space-y-1">
                        <span className="font-bold text-red-900 uppercase tracking-wider block font-mono text-[10px]">
                          Limitation in Existing Published Work:
                        </span>
                        <p className="text-red-950 leading-relaxed">{gap.currentLimitation}</p>
                      </div>

                      <div className="bg-emerald-50/60 border border-emerald-200 p-3 rounded space-y-1">
                        <span className="font-bold text-emerald-900 uppercase tracking-wider block font-mono text-[10px]">
                          Proposed Methodological Innovation:
                        </span>
                        <p className="text-emerald-950 leading-relaxed">{gap.proposedInnovation}</p>
                      </div>
                    </div>

                    {/* Per-Gap Feedback & Single-Gap Regenerate */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={gapNotes[gap.id] ?? gap.userNote ?? ''}
                        onChange={(e) => setGapNotes((prev) => ({ ...prev, [gap.id]: e.target.value }))}
                        placeholder="Add a note or direction to refine this specific gap..."
                        className="flex-1 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-navy-600"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        isLoading={regeneratingGapId === gap.id}
                        onClick={() => handleRegenerateGap(gap.id)}
                        leftIcon={<RefreshCw className="w-3 h-3" />}
                      >
                        Regenerate Gap
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Paper Detail Modal */}
        {selectedPaper && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-6 animate-fadeIn">
            <div className="bg-white border border-slate-300 rounded shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center space-x-2">
                  <Badge variant={selectedPaper.category === 'BASELINE' ? 'stop' : selectedPaper.category === 'COMPETITOR' ? 'warning' : 'info'}>
                    {selectedPaper.category}
                  </Badge>
                  <span className="font-mono text-xs font-bold text-slate-700">{selectedPaper.venue} ({selectedPaper.year})</span>
                </div>
                <button
                  onClick={() => setSelectedPaper(null)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 text-xs">
                <h2 className="text-base font-bold text-slate-900">{selectedPaper.title}</h2>
                <p className="font-mono text-slate-600">Authors: {selectedPaper.authors.join(', ')}</p>

                <div className="space-y-1 bg-slate-50 border border-slate-200 p-3 rounded">
                  <span className="font-bold text-slate-700 uppercase tracking-wider block font-mono text-[10px]">
                    Methodology Distinction / Gap:
                  </span>
                  <p className="text-slate-800 leading-relaxed font-sans">{selectedPaper.keyTakeaway}</p>
                  <div className="pt-2 font-mono text-navy-800 font-bold">
                    Vector Overlap: {selectedPaper.similarity}%
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 uppercase tracking-wider block font-mono text-[10px]">
                      BibTeX Reference:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyBibtex(selectedPaper.bibtex)}
                      className="text-navy-800 hover:text-navy-900 font-mono text-[11px] flex items-center space-x-1"
                    >
                      {copiedBibtex ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedBibtex ? 'Copied!' : 'Copy BibTeX'}</span>
                    </button>
                  </div>
                  <pre className="p-3 bg-slate-900 text-slate-100 rounded text-[11px] font-mono overflow-x-auto">
                    {selectedPaper.bibtex}
                  </pre>
                </div>
              </div>

              <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                {selectedPaper.doiUrl && (
                  <a
                    href={selectedPaper.doiUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-navy-800 font-mono hover:underline flex items-center"
                  >
                    Open Publisher DOI <ExternalLink className="w-3 h-3 ml-1" />
                  </a>
                )}
                <Button size="sm" onClick={() => setSelectedPaper(null)}>Close</Button>
              </div>
            </div>
          </div>
        )}

        {/* BibTeX Import Modal */}
        <BibtexImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImport={handleSaveImportedBibtex}
        />
      </main>
    </div>
  );
}
