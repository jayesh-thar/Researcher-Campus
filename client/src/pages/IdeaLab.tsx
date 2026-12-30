import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, CheckCircle2, ArrowRight, Activity, Plus, X, Loader2 } from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { api } from '../services/api';

export function IdeaLab() {
  const navigate = useNavigate();
  const [projectTitle, setProjectTitle] = useState<string>('');
  const [rawInput, setRawInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // Gemini AI Reformulation State
  const [reformulated, setReformulated] = useState<{
    academicTitle: string;
    problemStatement: string;
    methodologyOverview: string;
    targetMetrics: string[];
    healthScore: number;
    clarityNotes: string;
    inferredDomain?: string;
  } | null>(null);

  const [customMetrics, setCustomMetrics] = useState<string[]>([]);
  const [newMetricInput, setNewMetricInput] = useState<string>('');

  const handleReformulate = async () => {
    const combinedInput = [projectTitle.trim(), rawInput.trim()].filter(Boolean).join('\n\n');
    if (!combinedInput) {
      setError('Please enter a project title or description before refining with AI.');
      return;
    }
    setError(null);
    setLoading(true);
    setLoadingMessage('Gemini AI is analyzing your research idea, extracting formal methodology, and formulating statistical benchmark metrics...');

    try {
      const response = await api.post('/ai/reformulate', {
        rawInput: combinedInput
      });
      const data = response.data.reformulation;
      setReformulated(data);
      setCustomMetrics(data.targetMetrics || []);
      if (!projectTitle.trim() && data.academicTitle) {
        setProjectTitle(data.academicTitle);
      }
    } catch (err: any) {
      console.error('Reformulation error:', err);
      setError(
        err.response?.data?.error ||
          'AI reformulation is unavailable right now. You can proceed directly to Stage 2 with your input.'
      );
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  const handleCreateProject = async (useAiResult: boolean) => {
    const cleanTitle = projectTitle.trim();
    const cleanDesc = rawInput.trim();
    if (!cleanTitle && !cleanDesc) {
      setError('Please provide a project title or description before proceeding.');
      return;
    }
    setError(null);
    setLoading(true);
    setLoadingMessage('Initializing project workspace and saving research specification to database...');

    try {
      const titleToSave =
        useAiResult && reformulated?.academicTitle
          ? reformulated.academicTitle.trim()
          : cleanTitle || cleanDesc;

      const response = await api.post('/project/create', {
        title: titleToSave,
        rawInput: cleanDesc || cleanTitle,
        academicTitle: useAiResult && reformulated ? reformulated.academicTitle : titleToSave,
        problemStatement: useAiResult && reformulated ? reformulated.problemStatement : '',
        methodologyOverview: useAiResult && reformulated ? reformulated.methodologyOverview : cleanDesc,
        domain: useAiResult && reformulated?.inferredDomain ? reformulated.inferredDomain : ''
      });
      const projectId = response.data.project._id;
      navigate(`/project/${projectId}/report`);
    } catch (err: any) {
      console.error('Create project error:', err);
      setError(err.response?.data?.error || 'Failed to initialize project in database.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  const handleAddMetric = () => {
    if (newMetricInput.trim() && !customMetrics.includes(newMetricInput.trim())) {
      setCustomMetrics([...customMetrics, newMetricInput.trim()]);
      setNewMetricInput('');
    }
  };

  const handleRemoveMetric = (metricToRemove: string) => {
    setCustomMetrics(customMetrics.filter((m) => m !== metricToRemove));
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans relative">
      <Navbar />

      {/* Transparent Loading Screen Overlay */}
      {loading && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full shadow-2xl text-center space-y-4 border border-slate-200">
            <div className="w-12 h-12 border-3 border-navy-800 border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider font-mono">
                Processing Academic Specification
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {loadingMessage || 'Please wait while Researcher Campus executes your request...'}
              </p>
            </div>
            <div className="text-[10px] font-mono text-slate-400 bg-slate-50 py-1.5 px-3 rounded border border-slate-100">
              Inputs locked to prevent duplicate submissions
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 sm:px-6 py-6 sm:py-8 flex flex-col space-y-6">
        {/* Header Title */}
        <div className="border-b border-slate-200 pb-4">
          <div className="flex items-center space-x-2 text-xs font-mono text-navy-800 mb-1 font-semibold">
            <span>STAGE 1 OF 7</span>
            <span>•</span>
            <span>IDEA LAB & ACADEMIC RE-FORMULATION</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Formulate Your Research Proposal</h1>
          <p className="text-xs text-slate-600 mt-1">
            Enter your project title and optional description or abstract. Proceed directly to live literature scanning, or click Refine with AI only when you want Gemini to rewrite it into a formal academic proposal.
          </p>
        </div>

        {/* Unified Intake Form */}
        <Card className="space-y-4">
          <Input
            label="Project Title"
            placeholder="e.g. Clinical diabetes prediction using SMOTE-Tomek and LightGBM"
            value={projectTitle}
            disabled={loading}
            onChange={(e) => setProjectTitle(e.target.value)}
          />

          <div className="flex flex-col space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Description / Abstract <span className="text-slate-400 font-normal normal-case">(optional)</span>
            </label>
            <textarea
              rows={5}
              value={rawInput}
              disabled={loading}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="Briefly describe your idea, methodology, or paste an existing draft/abstract..."
              className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-navy-600 placeholder-slate-400 font-sans disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          {error && <div className="text-xs text-red-600 font-medium">{error}</div>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <Button
              variant="secondary"
              size="md"
              onClick={() => handleCreateProject(false)}
              disabled={loading}
              isLoading={loading && loadingMessage.includes('Initializing')}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Proceed to Stage 2 with My Input
            </Button>

            <Button
              size="md"
              onClick={handleReformulate}
              disabled={loading}
              isLoading={loading && loadingMessage.includes('Gemini')}
              leftIcon={<Sparkles className="w-4 h-4" />}
            >
              Refine with AI Academic Formulation
            </Button>
          </div>
        </Card>

        {/* AI REFORMULATION DISPLAY */}
        {reformulated && (
          <Card className="border-navy-800/30 bg-white space-y-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-navy-800" />
                <h3 className="font-bold text-slate-900 text-sm uppercase tracking-wider">
                  Academic Proposal Formulation
                </h3>
              </div>
              <div className="flex items-center space-x-2">
                {reformulated.inferredDomain && (
                  <Badge variant="info">{reformulated.inferredDomain}</Badge>
                )}
                <div className="flex items-center space-x-1 font-mono text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  <Activity className="w-3.5 h-3.5" />
                  <span>Health Score: {reformulated.healthScore}/100</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider block mb-1">
                  Academic Title:
                </span>
                <input
                  type="text"
                  disabled={loading}
                  value={reformulated.academicTitle}
                  onChange={(e) => setReformulated({ ...reformulated, academicTitle: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-navy-600 disabled:opacity-50"
                />
              </div>

              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider block mb-1">
                  Scientific Problem Statement:
                </span>
                <textarea
                  rows={3}
                  disabled={loading}
                  value={reformulated.problemStatement}
                  onChange={(e) => setReformulated({ ...reformulated, problemStatement: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded p-2 text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-navy-600 disabled:opacity-50"
                />
              </div>

              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider block mb-1">
                  Proposed Methodology Overview:
                </span>
                <textarea
                  rows={3}
                  disabled={loading}
                  value={reformulated.methodologyOverview}
                  onChange={(e) => setReformulated({ ...reformulated, methodologyOverview: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded p-2 text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-navy-600 disabled:opacity-50"
                />
              </div>

              {/* Dynamic Target Evaluation Metrics with Tag Editor */}
              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider block mb-1.5">
                  Target Evaluation Metrics:
                </span>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {customMetrics.map((metric, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center space-x-1.5 bg-navy-50 text-navy-900 border border-navy-200 px-2.5 py-1 rounded text-xs font-mono font-medium"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-navy-700 shrink-0" />
                      <span>{metric}</span>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleRemoveMetric(metric)}
                        className="text-navy-400 hover:text-red-600 ml-1 disabled:opacity-50"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex items-center space-x-2 max-w-sm">
                  <input
                    type="text"
                    disabled={loading}
                    placeholder="Add custom evaluation metric..."
                    value={newMetricInput}
                    onChange={(e) => setNewMetricInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddMetric())}
                    className="flex-1 bg-white border border-slate-300 rounded px-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-navy-600 disabled:opacity-50"
                  />
                  <Button size="sm" variant="secondary" disabled={loading} onClick={handleAddMetric} leftIcon={<Plus className="w-3 h-3" />}>
                    Add
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-200">
              <Button
                size="md"
                onClick={() => handleCreateProject(true)}
                disabled={loading}
                isLoading={loading && loadingMessage.includes('Initializing')}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Proceed to Stage 2: Literature Gate Scan
              </Button>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
