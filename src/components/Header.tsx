import { Pause, Play } from 'lucide-react';

export type WorkspaceSection = 'guidance' | 'objects' | 'routes' | 'audio';

interface HeaderProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  isGuidanceActive: boolean;
  onToggleGuidance: () => void;
}

export function Header({
  activeSection,
  onSelectSection,
  isGuidanceActive,
  onToggleGuidance,
}: HeaderProps) {
  const navItems: { id: WorkspaceSection; label: string }[] = [
    { id: 'guidance', label: 'Live Eyes' },
    { id: 'objects', label: 'Objects' },
    { id: 'routes', label: 'Memory & Maps' },
    { id: 'audio', label: 'AI & Voice' },
  ];

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-stone-200 bg-stone-50/95 backdrop-blur-md dark:border-white/10 dark:bg-[#090B0E]/95">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#main-workspace"
          className="font-display text-lg font-extrabold tracking-tight text-stone-950 whitespace-nowrap shrink-0 dark:text-stone-50"
        >
          ClearWay
        </a>

        {/* Zone 2: 4 Single-line Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[44px] px-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-amber-500 text-stone-950 dark:border-amber-400 dark:text-amber-400 font-semibold'
                    : 'border-transparent text-stone-600 hover:text-stone-950 dark:text-stone-300 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleGuidance}
            aria-pressed={isGuidanceActive}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold whitespace-nowrap shrink-0 transition-transform active:scale-[0.98] cursor-pointer ${
              isGuidanceActive
                ? 'bg-stone-900 text-amber-400 border border-amber-400/50 hover:bg-stone-800 dark:bg-stone-900 dark:text-amber-300'
                : 'bg-amber-400 text-stone-950 hover:bg-amber-300'
            }`}
          >
            {isGuidanceActive ? (
              <>
                <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Pause Guidance</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Start Guidance</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
