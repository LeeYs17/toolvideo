'use client';

import Image from 'next/image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ApiClient, type MediaAssetRecord, type ProjectRecord, type TimelinePayload, type UploadProgress } from '@/lib/api-client';
import { addMediaAssetToTimeline } from '@/lib/timeline-domain';
import { buildMediaFileUrl, buildMediaThumbnailUrl, getMediaPreviewKind, shouldReplacePreview } from '@/lib/media-preview';
import { findActiveVisualClip, sourceTimeFromTimelineTime } from '@/lib/timeline-time';
import { useProjectStore } from '@/store/project-store';
import { useTimelineStore } from '@/store/timeline-store';
import { usePlaybackStore } from '@/store/playback-store';
import { TimelinePanel } from './timeline-panel';
import { ExportPanel } from './export-panel';
import { historyIsDirty, useHistoryStore } from '@/store/history-store';
import { buildRecoveryRecord, deleteRecovery, getRecovery, putRecovery, shouldOfferRecovery, type RecoveryRecord } from '@/lib/recovery-storage';

const MAX_UPLOAD_FILES = 10;
const DEFAULT_PIXELS_PER_SECOND = 50;

export function EditorShell() {
  const api = useMemo(() => new ApiClient(), []);
  const { projects, activeProjectId, saveState, errorMessage, setProjects, setActiveProjectId, setSaveState } = useProjectStore();
  const { timeline, isDirty, setTimeline, setDirty } = useTimelineStore();
  const playbackState = usePlaybackStore();
  const advanceTime = usePlaybackStore((state) => state.advanceTime);

  const [projectName, setProjectName] = useState('Demo Project');
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [mediaList, setMediaList] = useState<MediaAssetRecord[]>([]);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [loadingProject, setLoadingProject] = useState(false);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState<Array<{ id: string; name: string; progress: number; status: 'uploading' | 'failed' | 'cancelled'; error?: string; abort?: AbortController }>>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [pixelsPerSecond, setPixelsPerSecond] = useState(DEFAULT_PIXELS_PER_SECOND);
  const [pendingRecovery, setPendingRecovery] = useState<RecoveryRecord | null>(null);
  const [switchTargetId, setSwitchTargetId] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const loadGenerationRef = useRef(0);

  useEffect(() => {
    if (!playbackState.isPlaying) return;

    let animationFrameId = 0;
    let previousTimestamp: number | null = null;

    const advancePlayback = (timestamp: number) => {
      if (previousTimestamp !== null) {
        advanceTime((timestamp - previousTimestamp) / 1000 * playbackState.playbackRate);
      }
      previousTimestamp = timestamp;
      animationFrameId = window.requestAnimationFrame(advancePlayback);
    };

    animationFrameId = window.requestAnimationFrame(advancePlayback);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [advanceTime, playbackState.isPlaying, playbackState.playbackRate]);

  useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  useEffect(() => {
    if (!activeProjectId || !timeline || !isDirty) return;
    const timer = window.setTimeout(() => { void putRecovery(buildRecoveryRecord(activeProjectId, timeline, useHistoryStore.getState().savedFingerprint)); }, 1200);
    return () => window.clearTimeout(timer);
  }, [activeProjectId, isDirty, timeline]);

  useEffect(() => {
    void refreshProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeProjectId && project === null) {
      void loadProject(activeProjectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  useEffect(() => {
    if (selectedMediaId && !mediaList.some((item) => item.id === selectedMediaId)) {
      setSelectedMediaId(mediaList[0]?.id ?? null);
    }
  }, [mediaList, selectedMediaId]);

  useEffect(() => {
    if (!previewVideoRef.current) return;
    const player = previewVideoRef.current;
    return () => {
      if (!player.paused) {
        player.pause();
      }
    };
  }, [selectedMediaId]);

  const activeClip = useMemo(() => {
    if (!timeline) return null;
    return findActiveVisualClip(
      timeline.tracks.flatMap((track) => track.items),
      playbackState.currentTime,
    );
  }, [timeline, playbackState.currentTime]);

  useEffect(() => {
    const activeMediaId = activeClip?.mediaAssetId ?? null;
    if (shouldFollowActiveClip(playbackState.isPlaying, activeMediaId, selectedMediaId)) {
      setSelectedMediaId(activeMediaId);
    }
  }, [activeClip?.mediaAssetId, playbackState.isPlaying, selectedMediaId]);

  const handleTimelineSeek = (time: number) => {
    setSelectedMediaId(resolveActiveVisualMediaId(timeline, time));
  };

  useEffect(() => {
    const player = previewVideoRef.current;
    if (!player || !activeClip || activeClip.mediaAssetId !== selectedMediaId) return;

    const sourceTime = sourceTimeFromTimelineTime(
      activeClip,
      activeClip.timelineStart,
      playbackState.currentTime,
    );
    if (Math.abs(player.currentTime - sourceTime) > 0.05) {
      player.currentTime = sourceTime;
    }
    player.playbackRate = playbackState.playbackRate;

    if (playbackState.isPlaying) {
      void player.play().catch(() => undefined);
    } else {
      player.pause();
    }
  }, [activeClip, playbackState.currentTime, playbackState.isPlaying, playbackState.playbackRate, selectedMediaId]);

  const selectedMedia = mediaList.find((item) => item.id === selectedMediaId) ?? null;

  const refreshProjects = async () => {
    const result = await api.listProjects();
    if (!result.ok) {
      setSaveState('error', result.error);
      return;
    }

    setProjects(result.data);
    if (!activeProjectId && result.data[0]) {
      await loadProject(result.data[0].id);
    }
  };

  const refreshMedia = async (projectId: string) => {
    setLoadingMedia(true);
    const result = await api.listMedia(projectId);
    setLoadingMedia(false);
    if (!result.ok) {
      setProjectError(result.error);
      return;
    }
    setMediaList(result.data);
  };

  const loadProject = async (projectId: string) => {
    const loadGeneration = ++loadGenerationRef.current;
    setLoadingProject(true);
    setProject(null);
    setTimeline(null);
    setProjectError(null);
    setSaveState('saved', null);

    const [projectResult, timelineResult, mediaResult] = await Promise.all([
      api.getProject(projectId),
      api.getTimeline(projectId),
      api.listMedia(projectId),
    ]);

    if (loadGeneration !== loadGenerationRef.current) return;
    setLoadingProject(false);

    if (!projectResult.ok) {
      setProjectError(projectResult.error);
      setProject(null);
      setTimeline(null);
      setSaveState('error', projectResult.error);
      playbackState.reset();
      return;
    }

    if (!timelineResult.ok) {
      setProjectError(timelineResult.error);
      setSaveState('error', timelineResult.error);
      playbackState.reset();
      return;
    }

    if (!mediaResult.ok) {
      setProjectError(mediaResult.error);
      setSaveState('error', mediaResult.error);
      playbackState.reset();
      return;
    }

    const recovery = await getRecovery(projectId);
    if (loadGeneration !== loadGenerationRef.current) return;

    setProject(projectResult.data);
    setTimeline(timelineResult.data);
    useHistoryStore.getState().baseline(projectId, timelineResult.data);
    setPendingRecovery(null);
    if (recovery && shouldOfferRecovery(recovery, timelineResult.data)) setPendingRecovery(recovery);
    setMediaList(mediaResult.data);
    setSelectedMediaId(mediaResult.data[0]?.id ?? null);
    setActiveProjectId(projectId);
    setSaveState('saved', null);
    
    // Reset playback state for new project
    playbackState.reset();
    setPixelsPerSecond(DEFAULT_PIXELS_PER_SECOND);
  };

  const createProject = async () => {
    if (!projectName.trim()) return;
    setIsCreating(true);
    setProjectError(null);
    const result = await api.createProject({
      name: projectName.trim(),
      description: 'Created from editor shell',
      width: 1920,
      height: 1080,
      fps: 30,
      duration: 10,
      aspect_ratio: '16:9',
      status: 'draft',
      media: [],
    });
    setIsCreating(false);

    if (!result.ok) {
      setProjectError(result.error);
      setSaveState('error', result.error);
      return;
    }

    await refreshProjects();
    if (result.data?.id) {
      await loadProject(result.data.id);
    }
  };

  const handleUpload = async (fileList: FileList | null) => {
    if (!activeProjectId || !fileList || fileList.length === 0) return;

    const files = Array.from(fileList).slice(0, MAX_UPLOAD_FILES);
    for (const file of files) {
      const taskId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const controller = new AbortController();
      setUploading((current) => [
        ...current,
        { id: taskId, name: file.name, progress: 0, status: 'uploading', abort: controller },
      ]);

      const result = await api.uploadMedia(activeProjectId, file, {
        signal: controller.signal,
        onProgress: (progress) => {
          setUploading((current) =>
            current.map((task) =>
              task.id === taskId ? { ...task, progress: progress.percent } : task,
            ),
          );
        },
      });

      setUploading((current) => current.filter((task) => task.id !== taskId));

      if (!result.ok) {
        setUploading((current) => [
          ...current,
          { id: taskId, name: file.name, progress: 0, status: 'failed', error: result.error },
        ]);
        setSaveState('error', result.error);
        continue;
      }

      await refreshMedia(activeProjectId);
      setSelectedMediaId(result.data.id);
      setSaveState('saved', null);
    }
  };

  const cancelUpload = (taskId: string) => {
    setUploading((current) =>
      current.map((task) => {
        if (task.id !== taskId) return task;
        task.abort?.abort();
        return { ...task, status: 'cancelled' };
      }),
    );
  };

  const handleAddToTimeline = (asset: MediaAssetRecord) => {
    if (asset.status !== 'ready') {
      setSaveState('error', 'Only ready media can be added to the timeline.');
      return;
    }

    const items = timeline?.tracks ?? [];
    const nextTimeline = addMediaAssetToTimeline(asset, {
      schema_version: 1,
      tracks: items,
      settings: timeline?.settings ?? {},
      timeline_version: timeline?.timeline_version ?? project?.timeline_version ?? 0,
    });

    if (timeline) useHistoryStore.getState().record({ operation: 'add', before: timeline, after: nextTimeline });
    useTimelineStore.setState({ timeline: nextTimeline, isDirty: true });
    setSelectedMediaId(asset.id);
    setDirty(true);
    setSaveState('dirty', 'Unsaved changes');
  };

  const handleSaveTimeline = async (): Promise<boolean> => {
    if (!activeProjectId) return false;
    const currentVersion = timeline?.timeline_version ?? project?.timeline_version ?? 0;
    setSaveState('saving', null);

    const result = await api.saveTimeline(activeProjectId, {
      schema_version: 1,
      tracks: timeline?.tracks ?? [],
      settings: timeline?.settings ?? {},
      expected_version: currentVersion,
    });

    if (!result.ok) {
      if (result.status === 409) {
        setSaveState('conflict', 'The project was updated in another session.');
      } else {
        setSaveState('error', result.error);
      }
      return false;
    }

    const savedTimeline = result.data;
    setTimeline(savedTimeline);
    setDirty(false);
    useHistoryStore.getState().markSaved(savedTimeline);
    await deleteRecovery(activeProjectId);
    setPendingRecovery(null);
    setProject((currentProject) =>
      currentProject ? { ...currentProject, timeline_version: savedTimeline.timeline_version } : currentProject,
    );
    setSaveState('saved', null);
    return true;
  };

  const handleDeleteMedia = async (mediaId: string) => {
    if (!activeProjectId) return;
    const result = await api.deleteMedia(activeProjectId, mediaId);
    if (!result.ok) {
      setProjectError(result.error);
      return;
    }
    await refreshMedia(activeProjectId);
    if (selectedMediaId === mediaId) {
      setSelectedMediaId(null);
    }
  };

  const handleProjectSelect = async (projectId: string) => {
    if (projectId === activeProjectId) return;
    if (isDirty) { setSwitchTargetId(projectId); return; }
    await loadProject(projectId);
  };

  const restoreRecovery = () => {
    if (!pendingRecovery || !timeline) return;
    const restored = { ...pendingRecovery.timeline, timeline_version: timeline.timeline_version };
    useHistoryStore.getState().baseline(pendingRecovery.projectId, timeline);
    useHistoryStore.getState().record({ operation: 'add', before: timeline, after: restored });
    useTimelineStore.setState({ timeline: restored, isDirty: historyIsDirty(restored) });
    setSaveState('dirty', pendingRecovery.serverTimelineVersion === timeline.timeline_version ? 'Recovered local draft' : 'Recovered draft has a server-version conflict');
    setPendingRecovery(null);
  };
  const discardRecovery = async () => { if (pendingRecovery) await deleteRecovery(pendingRecovery.projectId); setPendingRecovery(null); };
  const resolveSwitch = async (choice: 'save' | 'discard' | 'cancel') => {
    const target = switchTargetId; if (!target) return;
    if (choice === 'cancel') { setSwitchTargetId(null); return; }
    if (choice === 'save' && !(await handleSaveTimeline())) return;
    if (choice === 'discard' && activeProjectId) await deleteRecovery(activeProjectId);
    setSwitchTargetId(null); await loadProject(target);
  };

  const renderPreview = () => {
    if (!selectedMedia) {
      return <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-slate-600 bg-slate-900 text-slate-400">Empty preview</div>;
    }

    const mediaKind = getMediaPreviewKind(selectedMedia);
    if (mediaKind === 'empty') {
      return <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-slate-600 bg-slate-900 text-slate-400">Preview unavailable for this asset</div>;
    }

    const fileUrl = buildMediaFileUrl(process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000', activeProjectId ?? '', selectedMedia.id);
    if (mediaKind === 'video') {
      return (
        <video ref={previewVideoRef} className="max-h-[420px] w-full rounded-xl object-contain" controls src={fileUrl} />
      );
    }

    if (mediaKind === 'audio') {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center text-slate-200">
          <div className="rounded-full border border-sky-500 bg-sky-500/10 px-4 py-2 text-xs uppercase tracking-[0.25em] text-sky-300">Audio</div>
          <audio controls src={fileUrl} className="w-full max-w-md" />
          <div className="text-sm text-slate-400">{selectedMedia.original_name}</div>
        </div>
      );
    }

    return (
      <div className="relative flex h-full min-h-[320px] items-center justify-center rounded-2xl border border-slate-700 bg-slate-900 p-4">
        <div className="relative h-full w-full max-h-[420px] max-w-[640px]">
          <Image
            src={fileUrl}
            alt={selectedMedia.original_name}
            fill
            sizes="(max-width: 1024px) 100vw, 640px"
            className="rounded-xl object-contain"
            onError={(event) => {
              const target = event.currentTarget as HTMLImageElement;
              const fallback = buildMediaThumbnailUrl(process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000', activeProjectId ?? '', selectedMedia.id);
              if (shouldReplacePreview(target.currentSrc || target.src, fallback)) {
                target.src = fallback;
                return;
              }
              setFailedThumbnails((current) => ({ ...current, [selectedMedia.id]: true }));
            }}
          />
          {failedThumbnails[selectedMedia.id] ? (
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-600 bg-slate-950 text-sm text-slate-400">
              Image unavailable
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <main className="flex h-screen bg-slate-950 text-slate-100">
      <aside className="w-72 border-r border-slate-800 bg-slate-900/80 p-4">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-lg font-semibold">AI Video Editor</h1>
          <div className="rounded-full border border-sky-500 px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] text-sky-300">Alpha</div>
        </div>

        <div className="mb-4 flex gap-2">
          <input
            value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
            placeholder="Project name"
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none ring-0"
          />
          <button
            onClick={() => void createProject()}
            disabled={isCreating}
            className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {isCreating ? '...' : 'Create'}
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-slate-700 bg-slate-950/40 p-3">
          <div className="mb-2 text-[10px] uppercase tracking-[0.2em] text-slate-400">Projects</div>
          <div className="space-y-2">
            {projects.length === 0 ? (
              <div className="text-sm text-slate-400">No projects yet</div>
            ) : (
              projects.map((entry) => (
                <button
                  key={entry.id}
                  onClick={() => void handleProjectSelect(entry.id)}
                  className={`flex w-full items-center justify-between rounded-lg border px-2 py-2 text-left text-sm ${
                    activeProjectId === entry.id ? 'border-sky-500 bg-sky-500/10 text-sky-100' : 'border-slate-700 bg-slate-900/70 text-slate-200'
                  }`}
                >
                  <span>{entry.name}</span>
                  <span className="text-[10px] uppercase tracking-[0.2em] text-slate-400">v{entry.timeline_version}</span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-700 bg-slate-950/40 p-3">
          <div className="mb-1 text-[10px] uppercase tracking-[0.2em] text-slate-400">Status</div>
          <div className="text-sm text-slate-200">{saveStateText(saveState)}</div>
          {errorMessage ? <div className="mt-2 text-xs text-rose-300">{errorMessage}</div> : null}
          {projectError ? <div className="mt-2 text-xs text-rose-300">{projectError}</div> : null}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex min-w-0 flex-1 overflow-hidden">
          <section className="flex-1 border-r border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-slate-400">Preview</h2>
              {selectedMedia ? <div className="rounded-full border border-emerald-500/60 bg-emerald-500/10 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-emerald-300">{selectedMedia.status}</div> : null}
            </div>
            <div className="h-[calc(100%-2rem)]">{renderPreview()}</div>
          </section>

          <aside className="w-[320px] border-l border-slate-800 bg-slate-900/80 p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-slate-400">Properties</h2>
              <button
                onClick={() => void handleSaveTimeline()}
                disabled={!activeProjectId || !isDirty || saveState === 'saving'}
                className="rounded-lg border border-emerald-600 bg-emerald-600/10 px-3 py-1.5 text-xs font-medium text-emerald-200 disabled:opacity-50"
              >
                {saveState === 'saving' ? 'Saving...' : 'Save'}
              </button>
              <ExportPanel api={api} project={project} timeline={timeline} isDirty={isDirty} />
            </div>

            {project ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3">
                  <div className="mb-2 text-[10px] uppercase tracking-[0.2em] text-slate-400">Project</div>
                  <div className="text-sm text-slate-200">{project.name}</div>
                  <div className="mt-1 text-xs text-slate-400">v{project.timeline_version}</div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3">
                  <div className="mb-2 text-[10px] uppercase tracking-[0.2em] text-slate-400">Timeline</div>
                  <div className="text-sm text-slate-200">{timeline?.tracks.length ?? 0} tracks</div>
                  <div className="mt-1 text-xs text-slate-400">Dirty: {isDirty ? 'yes' : 'no'}</div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/30 p-3 text-sm text-slate-400">
                {loadingProject ? 'Loading project...' : 'No project selected.'}
              </div>
            )}
          </aside>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Timeline */}
          <TimelinePanel
            mediaAssetMap={Object.fromEntries(mediaList.map((m) => [m.id, m]))}
            onZoom={setPixelsPerSecond}
            pixelsPerSecond={pixelsPerSecond}
            onSeek={handleTimelineSeek}
            projectFps={project?.fps}
          />

          {/* Media Library Panel */}
          <section className="w-full border-t border-slate-800 bg-slate-900/90 p-4" style={{ maxHeight: '200px', overflowY: 'auto' }}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-slate-400">Media Library</h2>
              <label className="cursor-pointer rounded-lg border border-sky-600 bg-sky-600/10 px-2 py-1 text-xs text-sky-200">
                + Upload
                <input type="file" multiple className="hidden" onChange={(event) => void handleUpload(event.target.files)} />
              </label>
            </div>

            {uploading.length > 0 && (
              <div className="mb-3 space-y-1">
                {uploading.map((task) => (
                  <div key={task.id} className="flex items-center gap-2">
                    <span className="text-xs text-slate-300 flex-1 truncate">{task.name}</span>
                    <div className="w-20 h-1.5 bg-slate-700 rounded overflow-hidden">
                      <div className="h-full bg-sky-500" style={{ width: `${task.progress}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2 overflow-x-auto">
              {mediaList.length === 0 ? (
                <div className="text-xs text-slate-400">No media yet. Upload to begin.</div>
              ) : (
                mediaList.map((asset) => (
                  <div key={asset.id} className="flex-shrink-0 w-24 rounded border border-slate-600 bg-slate-950/60 p-1.5 text-center">
                    <button onClick={() => setSelectedMediaId(asset.id)} className="w-full text-[10px] font-medium text-slate-200 mb-1">
                      {asset.original_name.substring(0, 12)}
                    </button>
                    <button
                      onClick={() => handleAddToTimeline(asset)}
                      disabled={asset.status !== 'ready'}
                      className="w-full rounded border border-sky-600 px-1 py-0.5 text-[9px] text-sky-200 disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
      {pendingRecovery ? (
        <div role="dialog" aria-label="Recovery draft" className="fixed inset-x-4 top-4 z-50 rounded-xl border border-amber-500 bg-slate-900 p-4 shadow-2xl">
          <div className="font-medium">Có bản chỉnh sửa chưa lưu từ phiên trước.</div>
          <div className="mt-1 text-xs text-slate-400">{pendingRecovery.updatedAt} · server v{pendingRecovery.serverTimelineVersion}{timeline && pendingRecovery.serverTimelineVersion !== timeline.timeline_version ? ' · conflict' : ''}</div>
          <div className="mt-3 flex gap-2"><button onClick={restoreRecovery} className="rounded bg-amber-600 px-3 py-1 text-sm">Khôi phục bản nháp</button><button onClick={() => void discardRecovery()} className="rounded bg-slate-700 px-3 py-1 text-sm">Bỏ bản nháp</button></div>
        </div>
      ) : null}
      {switchTargetId ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"><div role="dialog" aria-label="Unsaved project switch" className="w-96 rounded-xl border border-slate-600 bg-slate-900 p-5"><div className="font-medium">Bạn có thay đổi chưa lưu.</div><div className="mt-4 flex gap-2"><button onClick={() => void resolveSwitch('save')} className="rounded bg-emerald-600 px-3 py-2">Lưu</button><button onClick={() => void resolveSwitch('discard')} className="rounded bg-rose-700 px-3 py-2">Bỏ thay đổi</button><button onClick={() => void resolveSwitch('cancel')} className="rounded bg-slate-700 px-3 py-2">Hủy chuyển</button></div></div></div>
      ) : null}
    </main>
  );
}

export function shouldFollowActiveClip(
  isPlaying: boolean,
  activeMediaId: string | null | undefined,
  selectedMediaId: string | null,
): boolean {
  return isPlaying && activeMediaId !== selectedMediaId;
}

export function resolveActiveVisualMediaId(timeline: TimelinePayload | null, time: number): string | null {
  if (!timeline) return null;
  const visualClip = findActiveVisualClip(
    timeline.tracks.flatMap((track) => track.items),
    time,
  );
  return visualClip?.mediaAssetId ?? null;
}

export function saveStateText(state: string) {
  switch (state) {
    case 'saving':
      return 'Saving';
    case 'dirty':
      return 'Unsaved';
    case 'error':
      return 'API error';
    case 'conflict':
      return 'Version conflict';
    default:
      return 'Saved';
  }
}
