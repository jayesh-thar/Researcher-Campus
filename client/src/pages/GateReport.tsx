import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  ShieldCheck, AlertTriangle, AlertCircle, CheckCircle2, ArrowRight, 
  ExternalLink, Globe, Eye, X, Copy, Check, BookOpen
} from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { api } from '../services/api';

export interface GateScanData {
  status: 'PENDING' | 'PASS' | 'SOFT_WARNING' | 'HARD_STOP';
  noveltyScore: number;
  maxOverlapPercent: number;
  whitespaceStatement: string;
  remediationAngle?: string;
  literature: Array<{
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
  }>;
}

const PAGE_SIZE = 10;

export function GateReport() {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState<boolean>(true);
  const [scanningEngines, setScanningEngines] = useState<boolean>(false);
  const [scanStep, setScanStep] = useState<number>(0);
  const [gateData, setGateData] = useState<GateScanData | null>(null);
  const [projectTitle, setProjectTitle] = useState<string>('');
  const [projectRef, setProjectRef] = useState<any>(null);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  
  // Paper Detail Modal State
  const [selectedPaper, setSelectedPaper] = useState<any | null>(null);
  const [copiedBibtex, setCopiedBibtex] = useState<boolean>(false);

  const scanStepsList = [
    'Connecting to Crossref Works Registry API...',
    'Harvesting arXiv Scientific Preprints...',
    'Querying OpenAlex Global Scholarly Graph...',
    'Scanning Semantic Scholar & Europe PMC...',
    'Gemini AI Computing Vector Cosine Embeddings...'
  ];

  const runLiveScan = async (project: any) => {
    setScanningEngines(true);
    for (let i = 0; i < scanStepsList.length; i++) {
      setScanStep(i);
      await new Promise((r) => setTimeout(r, 150));
    }

    const scanRes = await api.post('/literature/scan', {
      projectId: id,
      academicTitle: project?.academicTitle || project?.title || '',
      problemStatement: project?.problemStatement || '',
      methodologyOverview: project?.methodologyOverview || project?.rawInput || ''
    });

    const scanResult: GateScanData = scanRes.data.gateScan;
    setGateData(scanResult);
    setVisibleCount(PAGE_SIZE);
    await api.put(`/project/${id}/stage`, { stage: 2 });
  };

  const loadGateReport = async (forceRescan = false) => {
    setLoading(true);

    try {
      const projRes = await api.get(`/project/${id || 'demo'}`);
      const project = projRes.data.project;
      if (project) {
        setProjectRef(project);
        setProjectTitle(project.academicTitle || project.title || 'Research Project');

        // HYDRATION FIRST: If literature already exists, hydrate directly
        if (!forceRescan && project.literature && project.literature.length > 0 && project.gateResult) {
          setGateData({
            status: project.gateResult.status || 'PENDING',
            noveltyScore: project.gateResult.noveltyScore ?? 0,
            maxOverlapPercent: project.gateResult.maxOverlapPercent ?? 0,
            whitespaceStatement: project.gateResult.whitespaceStatement || '',
            remediationAngle: project.gateResult.remediationAngle,
            literature: project.literature
          });
          setVisibleCount(PAGE_SIZE);
          await api.put(`/project/${id}/stage`, { stage: 2 });
          setLoading(false);
          return;
        }
      }

      await runLiveScan(project || projectRef);
    } catch (err) {
      console.error('Failed to load Gate report:', err);
    } finally {
      setLoading(false);
      setScanningEngines(false);
    }
  };

  const handleLoadMore = async () => {
    if (!gateData) return;
    const nextEnd = Math.min(gateData.literature.length, visibleCount + PAGE_SIZE);
    const nextBatch = gateData.literature.slice(visibleCount, nextEnd);
    const unscoredIds = nextBatch.filter((p) => typeof p.similarity !== 'number').map((p) => p.id);

    setVisibleCount(nextEnd);

    if (unscoredIds.length > 0 && id) {
      setLoadingMore(true);
      try {
        const res = await api.post('/literature/score-batch', {
          projectId: id,
          paperIds: unscoredIds
        });
        const updatedMap = new Map<string, any>(
          (res.data.updatedPapers || []).map((p: any) => [p.id, p])
        );
        setGateData((prev) =>
          prev
            ? {
                ...prev,
                literature: prev.literature.map((p) => updatedMap.get(p.id) || p)
              }
            : prev
        );
      } catch (err) {
        console.error('Failed to score next batch:', err);
      } finally {
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    loadGateReport(false);
  }, [id]);

  const handleCopyBibtex = (bibtex: string) => {
    navigator.clipboard.writeText(bibtex);
    setCopiedBibtex(true);
    setTimeout(() => setCopiedBibtex(false), 2500);
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'PASS':
        return <Badge variant="pass">🟢 High Novelty (Ready to Proceed)</Badge>;
      case 'SOFT_WARNING':
        return <Badge variant="warning">🟡 Moderate Overlap (Review Baselines)</Badge>;
      case 'HARD_STOP':
        return <Badge variant="stop">🔴 High Overlap with Existing Papers</Badge>;
      case 'PENDING':
        return <Badge variant="info">⚪ Pending Live Results</Badge>;
      default:
        return <Badge variant="info">Evaluation Complete</Badge>;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-6 sm:py-8 flex flex-col space-y-6">
        {/* Stage Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center space-x-2 text-xs font-mono text-navy-800 mb-1 font-semibold">
              <span>STAGE 2 OF 6</span>
              <span>•</span>
              <span>LITERATURE & NOVELTY CHECK</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Literature & Novelty Analysis</h1>
            {projectTitle && (
              <p className="text-xs text-slate-600 font-mono mt-0.5 truncate max-w-2xl">
                Topic: {projectTitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={loading || scanningEngines}
              onClick={() => loadGateReport(true)}
            >
              Re-Scan Databases
            </Button>
            <Link to={`/project/${id || 'demo'}/whitespace`}>
              <Button size="md" rightIcon={<ArrowRight className="w-4 h-4" />}>
                Proceed to Stage 3: Whitespace Board
              </Button>
            </Link>
          </div>
        </div>

        {/* 5-Harvester Live Status Banner */}
        <div className="bg-white border border-slate-200 rounded p-3 text-xs flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center space-x-2">
            <Globe className="w-4 h-4 text-navy-800 shrink-0" />
            <span className="font-semibold text-slate-800">5 Academic Databases Scanned:</span>
            <span className="font-mono text-slate-500">Crossref, arXiv, OpenAlex, Semantic Scholar, Europe PMC</span>
          </div>
          {scanningEngines ? (
            <span className="font-mono text-amber-600 font-bold flex items-center space-x-1.5 animate-pulse">
              <span>●</span>
              <span>{scanStepsList[scanStep]}</span>
            </span>
          ) : (
            <span className="font-mono text-emerald-700 font-bold flex items-center space-x-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Literature Scanned & Vectorized</span>
            </span>
          )}
        </div>

        {/* Scanning In-Progress Banner */}
        {scanningEngines && (
          <div className="bg-white border border-amber-200 rounded p-4 text-xs font-mono space-y-2 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-800 uppercase">Searching Academic Engines:</span>
              <span className="text-amber-700 font-bold">{scanStep + 1} / {scanStepsList.length}</span>
            </div>
            <div className="w-full bg-amber-100 h-2 rounded-full overflow-hidden">
              <div
                className="bg-amber-600 h-full transition-all duration-300"
                style={{ width: `${((scanStep + 1) / scanStepsList.length) * 100}%` }}
              />
            </div>
            <p className="text-slate-600">{scanStepsList[scanStep]}</p>
          </div>
        )}

        {/* Loading Wireframe Skeletons */}
        {loading ? (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded p-6 space-y-4 animate-pulse">
              <div className="flex justify-between items-center">
                <div className="space-y-2">
                  <div className="h-3 w-32 bg-slate-200 rounded" />
                  <div className="h-6 w-56 bg-slate-200 rounded" />
                </div>
                <div className="h-8 w-24 bg-slate-200 rounded" />
              </div>
              <div className="h-16 bg-slate-100 rounded" />
            </div>

            <div className="space-y-3">
              <div className="h-4 w-48 bg-slate-200 rounded" />
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white border border-slate-200 rounded p-5 space-y-3 animate-pulse">
                  <div className="flex justify-between">
                    <div className="h-4 w-64 bg-slate-200 rounded" />
                    <div className="h-4 w-16 bg-slate-200 rounded" />
                  </div>
                  <div className="h-12 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : gateData ? (
          <>
            {/* Dark Hero Novelty Analysis Dashboard */}
            <div className="bg-gradient-to-br from-slate-950 via-navy-900 to-slate-900 text-white rounded-2xl p-6 sm:p-7 shadow-lg border border-slate-800 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
                <div className="space-y-2">
                  <span className="text-[11px] font-mono text-slate-300 uppercase tracking-widest block">
                    Novelty Analysis Dashboard
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {getStatusBadge(gateData.status)}
                    <span className="font-mono text-xs text-slate-300">
                      {gateData.literature.filter((p) => typeof p.similarity === 'number').length} of {gateData.literature.length} papers scored
                    </span>
                  </div>
                </div>

                {/* Big KPI Stat Strip */}
                <div className="grid grid-cols-3 gap-3 sm:gap-4 shrink-0">
                  <div className="bg-white/10 backdrop-blur-xs border border-white/10 rounded-xl px-4 py-2.5 text-center">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-300">Novelty</div>
                    <div className="text-xl sm:text-2xl font-extrabold font-mono text-white">
                      {gateData.noveltyScore}<span className="text-xs font-normal text-slate-400">/100</span>
                    </div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-xs border border-white/10 rounded-xl px-4 py-2.5 text-center">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-300">Max Overlap</div>
                    <div
                      className={`text-xl sm:text-2xl font-extrabold font-mono ${
                        gateData.maxOverlapPercent > 45
                          ? 'text-red-400'
                          : gateData.maxOverlapPercent >= 25
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      {gateData.maxOverlapPercent}%
                    </div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-xs border border-white/10 rounded-xl px-4 py-2.5 text-center">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-300">Found</div>
                    <div className="text-xl sm:text-2xl font-extrabold font-mono text-sky-300">
                      {gateData.literature.length}
                    </div>
                  </div>
                </div>
              </div>

              {/* Visual Novelty Progress Meter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
                  <span>Similarity vs. Novelty Balance</span>
                  <span>{gateData.maxOverlapPercent}% Overlap • {gateData.noveltyScore}% Unique</span>
                </div>
                <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden flex">
                  <div
                    className={`h-full transition-all duration-500 ${
                      gateData.maxOverlapPercent > 45
                        ? 'bg-red-500'
                        : gateData.maxOverlapPercent >= 25
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, gateData.maxOverlapPercent))}%` }}
                  />
                </div>
              </div>

              {/* Summary & Differentiation Guidance */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-1">
                  <span className="font-bold text-sky-300 uppercase tracking-wider block font-mono text-[10px]">
                    Closest Match & Scan Summary
                  </span>
                  <p className="text-slate-200 leading-relaxed font-sans">{gateData.whitespaceStatement}</p>
                </div>

                {gateData.remediationAngle && (
                  <div className="bg-amber-500/15 border border-amber-400/30 p-4 rounded-xl space-y-1">
                    <span className="font-bold text-amber-300 uppercase tracking-wider block font-mono text-[10px]">
                      Suggested Angle to Differentiate
                    </span>
                    <p className="text-amber-100 leading-relaxed font-sans">{gateData.remediationAngle}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Similar Research Papers Found */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-slate-900 text-base">Similar Research Papers Found</h2>
                  <p className="text-xs text-slate-500">
                    Explore existing papers to compare methodologies and cite as baselines. Click any paper to view abstract and BibTeX citation.
                  </p>
                </div>
                <Badge variant="info">
                  Showing {Math.min(visibleCount, gateData.literature.length)} of {gateData.literature.length} Papers
                </Badge>
              </div>

              {gateData.literature.length === 0 ? (
                <Card className="bg-white border-slate-200 p-6 text-center text-xs text-slate-600 space-y-3">
                  <p>No live papers were returned from the 5 academic databases. Try refining your title or clicking Re-Scan Databases.</p>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {gateData.literature.slice(0, visibleCount).map((paper) => (
                    <Card
                      key={paper.id}
                      className="bg-white border-slate-200 hover:border-navy-800 transition-all cursor-pointer space-y-3"
                      onClick={() => setSelectedPaper(paper)}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={paper.category === 'BASELINE' ? 'stop' : paper.category === 'COMPETITOR' ? 'warning' : 'info'} size="sm">
                              {paper.category}
                            </Badge>
                            <span className="font-mono text-xs text-slate-500 font-semibold">{paper.venue} ({paper.year})</span>
                          </div>
                          <h3 className="font-bold text-slate-900 text-sm hover:text-navy-800">{paper.title}</h3>
                          <p className="text-xs text-slate-500 font-mono">Authors: {paper.authors.join(', ')}</p>
                        </div>

                        <div className="text-right shrink-0 min-w-[110px]">
                          {typeof paper.similarity === 'number' ? (
                            <div className="space-y-1">
                              <span
                                className={`font-mono text-xs font-bold ${
                                  paper.similarity > 45
                                    ? 'text-red-700'
                                    : paper.similarity >= 25
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {paper.similarity}% Overlap
                              </span>
                              <div className="w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden ml-auto">
                                <div
                                  className={`h-full rounded-full ${
                                    paper.similarity > 45
                                      ? 'bg-red-500'
                                      : paper.similarity >= 25
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, paper.similarity))}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="font-mono text-[11px] text-slate-400">
                              {loadingMore ? 'Scoring...' : 'Not Scored'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="bg-slate-50 border border-slate-100 p-3 rounded space-y-1 text-xs">
                        <span className="font-bold text-slate-700 uppercase tracking-wider block font-mono text-[10px]">
                          Paper Summary:
                        </span>
                        <p className="text-slate-700 leading-relaxed font-sans">{paper.keyTakeaway}</p>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs font-mono">
                        <span className="text-navy-800 font-semibold flex items-center">
                          <Eye className="w-3.5 h-3.5 mr-1" /> View Abstract & BibTeX
                        </span>
                        {paper.doiUrl && (
                          <a
                            href={paper.doiUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-slate-500 hover:text-navy-800 hover:underline flex items-center"
                          >
                            Publisher Link <ExternalLink className="w-3 h-3 ml-1" />
                          </a>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              )}

              {visibleCount < gateData.literature.length && (
                <div className="flex justify-center pt-2">
                  <Button
                    variant="secondary"
                    size="md"
                    isLoading={loadingMore}
                    onClick={handleLoadMore}
                  >
                    Load More Papers ({Math.min(PAGE_SIZE, gateData.literature.length - visibleCount)} more — {gateData.literature.length - visibleCount} remaining)
                  </Button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="p-8 text-center bg-white border border-slate-200 rounded">
            No literature scan data found for this project.
          </div>
        )}
      </main>

      {/* Expanded Paper Detail Modal */}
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
                  Paper Abstract & Method:
                </span>
                <p className="text-slate-800 leading-relaxed font-sans">{selectedPaper.keyTakeaway}</p>
                <div className="pt-2 font-mono text-navy-800 font-bold">
                  Similarity with Your Work: {selectedPaper.similarity}%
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
                  Open Publisher Link <ExternalLink className="w-3 h-3 ml-1" />
                </a>
              )}
              <Button size="sm" onClick={() => setSelectedPaper(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
