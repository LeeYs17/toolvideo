'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiClient, type ProjectRecord, type RenderJobRecord, type TimelinePayload } from '@/lib/api-client';

type Props = { api: ApiClient; project: ProjectRecord | null; timeline: TimelinePayload | null; isDirty: boolean };
const terminal = new Set(['succeeded', 'failed', 'cancelled']);
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function ExportPanel({ api, project, timeline, isDirty }: Props) {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<RenderJobRecord['preset']>('standard');
  const [job, setJob] = useState<RenderJobRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projectIdRef = useRef(project?.id);

  useIsomorphicLayoutEffect(() => {
    projectIdRef.current = project?.id;
    setJob(null); setError(null); setOpen(false); setSubmitting(false); setCancelling(false);
  }, [project?.id]);

  useEffect(() => {
    if (!open || !job || terminal.has(job.status)) return;
    const projectId = project?.id;
    const timer = window.setInterval(() => {
      void api.getRender(job.id).then((result) => {
        if (projectIdRef.current !== projectId) return;
        if (result.ok) setJob(result.data); else setError(result.error);
      });
    }, 750);
    return () => window.clearInterval(timer);
  }, [api, job, open, project?.id]);

  const start = async () => {
    if (!project || !timeline || isDirty || submitting) return;
    setSubmitting(true); setError(null);
    const result = await api.createRender(project.id, preset, timeline.timeline_version);
    setSubmitting(false);
    if (projectIdRef.current !== project.id) return;
    if (result.ok) setJob(result.data); else setError(result.error);
  };
  const cancel = async () => {
    if (!job || terminal.has(job.status) || cancelling) return;
    const projectId = project?.id;
    setCancelling(true);
    const result = await api.cancelRender(job.id);
    if (projectIdRef.current !== projectId) return;
    setCancelling(false);
    if (result.ok) setJob(result.data); else setError(result.error);
  };
  const duration = Number(timeline?.settings.timelineEnd ?? project?.duration ?? 0);
  return <>
    <button onClick={() => setOpen(true)} disabled={!project} className="rounded-lg border border-sky-600 bg-sky-600/10 px-3 py-1.5 text-xs font-medium text-sky-200 disabled:opacity-50">Export</button>
    {open ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"><div role="dialog" aria-label="Export timeline" className="w-[440px] rounded-xl border border-slate-600 bg-slate-900 p-5 shadow-2xl">
      <div className="flex items-center justify-between"><h2 className="font-semibold">Export MP4</h2><button aria-label="Close export" onClick={() => setOpen(false)}>×</button></div>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm"><div>Resolution</div><div>{project?.width}×{project?.height}</div><div>FPS</div><div>{project?.fps}</div><div>Duration</div><div>{duration.toFixed(2)}s</div></dl>
      <label className="mt-4 block text-sm">Quality<select aria-label="Render preset" value={preset} onChange={(event) => setPreset(event.target.value as RenderJobRecord['preset'])} className="ml-3 rounded bg-slate-800 p-2"><option value="draft">Draft</option><option value="standard">Standard</option><option value="high">High</option></select></label>
      <div className={`mt-4 rounded p-3 text-sm ${isDirty ? 'bg-amber-950 text-amber-200' : 'bg-emerald-950 text-emerald-200'}`}>{isDirty ? 'Save the timeline before rendering.' : 'Timeline saved and ready. Visual overlaps across tracks are not supported.'}</div>
      {job ? <div className="mt-4" aria-live="polite"><div className="flex justify-between text-sm"><span>{job.status}</span><span>{Math.round(job.progress)}%</span></div><div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress} className="mt-2 h-2 overflow-hidden rounded bg-slate-700"><div className="h-full bg-sky-500" style={{width:`${job.progress}%`}} /></div><div className="mt-2 text-xs text-slate-400">{job.current_step}</div></div> : null}
      {error || job?.error_message ? <div className="mt-3 text-sm text-rose-300">{error ?? job?.error_message}</div> : null}
      <div className="mt-5 flex gap-2"><button onClick={() => void start()} disabled={isDirty || submitting || (!!job && !terminal.has(job.status))} className="rounded bg-sky-600 px-3 py-2 text-sm disabled:opacity-40">{submitting ? 'Starting…' : 'Start render'}</button>{job && !terminal.has(job.status) ? <button disabled={cancelling} onClick={() => void cancel()} className="rounded bg-rose-700 px-3 py-2 text-sm disabled:opacity-40">{cancelling ? 'Cancelling…' : 'Cancel render'}</button> : null}{job?.status === 'succeeded' ? <a href={api.getRenderFileUrl(job.id)} download className="rounded bg-emerald-700 px-3 py-2 text-sm">Download MP4</a> : null}</div>
    </div></div> : null}
  </>;
}
