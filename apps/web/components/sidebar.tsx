const navItems = ['Library', 'Timeline', 'Effects', 'AI Plan', 'Exports'];

export function Sidebar() {
  return (
    <aside className="w-64 border-r border-slate-800 bg-slate-900/80 p-4">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-lg font-semibold">AI Video Editor</h1>
        <div className="rounded-full border border-sky-500 px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] text-sky-300">
          Alpha
        </div>
      </div>

      <nav className="space-y-2">
        {navItems.map((item, index) => (
          <button
            key={item}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
              index === 1 ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800/80'
            }`}
          >
            <span>{item}</span>
            <span className="text-xs text-slate-500">{index + 1}</span>
          </button>
        ))}
      </nav>

      <div className="mt-8 rounded-xl border border-slate-700 bg-slate-950/40 p-3">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Project</p>
        <p className="mt-2 text-sm font-medium">Demo Timeline</p>
        <p className="mt-1 text-xs text-slate-400">schemaVersion: 1</p>
      </div>
    </aside>
  );
}
