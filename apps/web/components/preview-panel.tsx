export function PreviewPanel() {
  return (
    <section className="flex-1 border-r border-slate-800 bg-slate-950/70 p-4">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-slate-400">Preview</h2>
        <div className="rounded-full border border-emerald-500/60 bg-emerald-500/10 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-emerald-300">
          Ready
        </div>
      </div>

      <div className="flex h-[calc(100%-2rem)] items-center justify-center rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900">
        <div className="flex h-64 w-[80%] max-w-xl items-center justify-center rounded-xl border border-dashed border-slate-600 bg-slate-800/40 text-center text-slate-400">
          Player preview area
        </div>
      </div>
    </section>
  );
}
