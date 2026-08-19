export function PropertiesPanel() {
  return (
    <aside className="w-[320px] border-l border-slate-800 bg-slate-900/80 p-4">
      <h2 className="mb-4 text-sm font-medium uppercase tracking-[0.2em] text-slate-400">Properties</h2>

      <div className="space-y-4">
        <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3">
          <label className="mb-2 block text-xs uppercase tracking-[0.15em] text-slate-400">Clip</label>
          <div className="text-sm text-slate-200">clip_01.mp4</div>
        </div>

        <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3">
          <label className="mb-2 block text-xs uppercase tracking-[0.15em] text-slate-400">Trim</label>
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
            <div className="rounded bg-slate-800 p-2">In: 00:00</div>
            <div className="rounded bg-slate-800 p-2">Out: 00:05</div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3">
          <label className="mb-2 block text-xs uppercase tracking-[0.15em] text-slate-400">Effect</label>
          <div className="text-sm text-slate-200">None</div>
        </div>
      </div>
    </aside>
  );
}
