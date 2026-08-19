'use client';

import { useProjectStore } from '@/store/project-store';

export function ProjectList() {
  const { projects } = useProjectStore();

  return (
    <div className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/40 p-3">
      <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Projects</p>
      {projects.length === 0 ? (
        <p className="text-sm text-slate-500">No projects yet</p>
      ) : (
        projects.map((project: { id: string; name: string; timeline_version: number; status: string }) => (
          <div key={project.id} className="rounded-lg border border-slate-700 bg-slate-900/70 p-2 text-sm">
            <div className="font-medium text-slate-100">{project.name}</div>
            <div className="mt-1 text-xs text-slate-400">v{project.timeline_version} • {project.status}</div>
          </div>
        ))
      )}
    </div>
  );
}
