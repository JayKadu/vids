const TRANSITIONS = [
  {
    id: "none",
    label: "Cut",
    desc: "Instant hard cut",
    icon: () => (
      <div className="flex items-center justify-center w-full h-full gap-1">
        <div className="w-4 h-5 rounded-sm bg-blue-400" />
        <div className="w-px h-5 bg-gray-400" />
        <div className="w-4 h-5 rounded-sm bg-purple-400" />
      </div>
    ),
  },
  {
    id: "fade",
    label: "Fade",
    desc: "Smooth cross-dissolve",
    icon: () => (
      <div className="flex items-center justify-center w-full h-full">
        <div className="relative w-9 h-5">
          <div className="absolute inset-0 rounded-sm bg-blue-400 opacity-50" />
          <div className="absolute inset-0 rounded-sm bg-purple-400 opacity-50" />
        </div>
      </div>
    ),
  },
  {
    id: "slide",
    label: "Slide",
    desc: "Slides from right",
    icon: () => (
      <div className="flex items-center justify-center w-full h-full overflow-hidden gap-0.5">
        <div className="w-3.5 h-5 rounded-sm bg-blue-400 translate-x-1" />
        <div className="text-gray-400 text-[9px]">→</div>
        <div className="w-3.5 h-5 rounded-sm bg-purple-400 -translate-x-1" />
      </div>
    ),
  },
  {
    id: "zoom",
    label: "Zoom",
    desc: "Zooms into next slide",
    icon: () => (
      <div className="flex items-center justify-center w-full h-full">
        <div className="relative w-6 h-5">
          <div className="absolute inset-0 rounded-sm bg-blue-400 opacity-50 scale-90" />
          <div className="absolute inset-0 rounded-sm bg-purple-400 opacity-70 scale-110" />
        </div>
      </div>
    ),
  },
  {
    id: "wipe",
    label: "Wipe",
    desc: "Edge sweeps across",
    icon: () => (
      <div className="flex items-center justify-center w-full h-full">
        <div className="relative w-9 h-5 rounded-sm overflow-hidden">
          <div className="absolute inset-0 bg-blue-400" />
          <div className="absolute top-0 right-0 bottom-0 w-1/2 bg-purple-400" />
          <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/60" />
        </div>
      </div>
    ),
  },
  {
    id: "blur",
    label: "Blur",
    desc: "Fades through black",
    icon: () => (
      <div className="flex items-center justify-center w-full h-full">
        <div className="relative w-9 h-5">
          <div className="absolute inset-0 rounded-sm bg-blue-400 opacity-30 blur-[1px]" />
          <div className="absolute inset-0 rounded-sm bg-black opacity-40" />
          <div className="absolute inset-0 rounded-sm bg-purple-400 opacity-30 blur-[1px]" />
        </div>
      </div>
    ),
  },
];

export { TRANSITIONS };

export default function TransitionPicker({ value, onChange }) {
  const selected = TRANSITIONS.find((t) => t.id === value);

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
          Transition
        </p>
        <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
          {selected?.label}
        </span>
      </div>

      {/* 3×2 grid */}
      <div className="grid grid-cols-3 gap-2">
        {TRANSITIONS.map((t) => {
          const Icon = t.icon;
          const isActive = value === t.id;
          return (
            <button
              type="button"
              aria-pressed={isActive}
              key={t.id}
              onClick={() => onChange(t.id)}
              title={t.desc}
              className={`flex flex-col items-center gap-1.5 p-2 rounded-lg border transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500
                ${
                  isActive
                    ? "border-blue-500 ring-1 ring-blue-500 bg-blue-50 dark:bg-blue-900/30"
                    : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-gray-300 dark:hover:border-gray-600"
                }`}
            >
              <div
                className="w-full h-8 rounded-lg overflow-hidden
                bg-gray-100 dark:bg-gray-800 flex items-center justify-center"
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
                {t.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected description */}
      <p className="text-xs text-gray-400 dark:text-gray-500 text-center mt-2.5">
        {selected?.desc}
      </p>
    </div>
  );
}
