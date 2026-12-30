import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, ArrowRight, Check } from 'lucide-react';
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

  // Simplified AI Refinement State (Title + Brief Description only)
  const [reformulated, setReformulated] = useState<{
    academicTitle: string;
    briefDescription: string;
    inferredDomain?: string;
  } | null>(null);

  const handleReformulate = async () => {
    const combinedInput = [projectTitle.trim(), rawInput.trim()].filter(Boolean).join('\n\n');
    if (!combinedInput) {
      setError('Please enter a project title or description before refining with AI.');
      return;
    }
    setError(null);
    setLoading(true);
    setLoadingMessage('Gemini AI is refining your title and generating a concise academic description...');

    try {
      const response = await api.post('/ai/reformulate', {
        rawInput: combinedInput
      });
      const data = response.data.reformulation;
      setReformulated({
        academicTitle: data.academicTitle || projectTitle.trim(),
        briefDescription: data.briefDescription || rawInput.trim(),
        inferredDomain: data.inferredDomain
      });
    } catch (err: any) {
      console.error('Reformulation error:', err);
      setError(
        err.response?.data?.error ||
          'AI refinement is unavailable right now. You can proceed directly to Stage 2 with your input.'
      );
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  const handleApplyRefinement = () => {
    if (!reformulated) return;
    setProjectTitle(reformulated.academicTitle);
    setRawInput(reformulated.briefDescription);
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

      const descriptionToSave =
        useAiResult && reformulated?.briefDescription
          ? reformulated.briefDescription.trim()
          : cleanDesc;

      const response = await api.post('/project/create', {
        title: titleToSave,
        rawInput: descriptionToSave || titleToSave,
        academicTitle: titleToSave,
        problemStatement: descriptionToSave,
        methodologyOverview: descriptionToSave,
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

        {/* SIMPLIFIED AI REFINEMENT DISPLAY (Title + Brief Description) */}
        {reformulated && (
          <Card className="border-navy-800/30 bg-white space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-navy-800" />
                <h3 className="font-bold text-slate-900 text-sm uppercase tracking-wider">
                  Refined Title & Description
                </h3>
              </div>
              {reformulated.inferredDomain && (
                <Badge variant="info">{reformulated.inferredDomain}</Badge>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider block mb-1">
                  Refined Title:
                </span>
                <input
                  type="text"
                  disabled={loading}
                  value={reformulated.academicTitle}
                  onChange={(e) => setReformulated({ ...reformulated, academicTitle: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-navy-600 disabled:opacity-50"
                />
              </div>

              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider block mb-1">
                  Refined Brief Description:
                </span>
                <textarea
                  rows={4}
                  disabled={loading}
                  value={reformulated.briefDescription}
                  onChange={(e) => setReformulated({ ...reformulated, briefDescription: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded p-2.5 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-navy-600 disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <Button
                variant="secondary"
                size="md"
                onClick={handleApplyRefinement}
                disabled={loading}
                leftIcon={<Check className="w-4 h-4" />}
              >
                Use in Form Above
              </Button>
              <Button
                size="md"
                onClick={() => handleCreateProject(true)}
                disabled={loading}
                isLoading={loading && loadingMessage.includes('Initializing')}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Proceed to Stage 2 with Refined
              </Button>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
