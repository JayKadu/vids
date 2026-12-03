const RESOLUTIONS = [
  {
    id: "16:9",
    label: "Landscape",
    dims: "1920×1080",
    desc: "YouTube, standard video",
    icon: () => <div className="w-9 h-5 rounded-sm bg-blue-400" />,
  },
  {
    id: "9:16",
    label: "Vertical",
    dims: "1080×1920",
    desc: "Reels, Shorts, Stories",
    icon: () => <div className="w-3 h-6 rounded-sm bg-blue-400" />,
  },
  {
    id: "1:1",
    label: "Square",
    dims: "1080×1080",
    desc: "Instagram feed",
    icon: () => <div className="w-5 h-5 rounded-sm bg-blue-400" />,
  },
];

export { RESOLUTIONS };

export default function ResolutionPicker({ value, onChange }) {
  const selected = RESOLUTIONS.find((r) => r.id === value) || RESOLUTIONS[0];

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">
          Export Resolution
        </p>
        <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
          {selected.label}
        </span>
      </div>

      {/* 3-up grid */}
      <div className="grid grid-cols-3 gap-2">
        {RESOLUTIONS.map((r) => {
          const Icon = r.icon;
          const isActive = value === r.id;
          return (
            <button
              key={r.id}
              onClick={() => onChange(r.id)}
              title={`${r.dims} — ${r.desc}`}
              className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border-2 transition-all
                ${
                  isActive
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30 dark:border-blue-500"
                    : "border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-500"
                }`}
            >
              <div
                className="w-full h-8 rounded-lg overflow-hidden
                bg-gray-100 dark:bg-gray-700 flex items-center justify-center"
              >
                <Icon />
              </div>
              <span
                className={`text-[11px] font-medium leading-none
                ${
                  isActive
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-gray-600 dark:text-gray-300"
                }`}
              >
                {r.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected description */}
      <p className="text-xs text-gray-400 dark:text-gray-500 text-center mt-2.5">
        {selected.dims} — {selected.desc}
      </p>
    </div>
  );
}
