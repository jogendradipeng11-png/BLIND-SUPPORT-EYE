import { Compass, Eye, ListChecks, Volume2 } from 'lucide-react';
import type { WorkspaceSection } from './Header';

interface MobileBottomBarProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  objectCount: number;
}

export function MobileBottomBar({
  activeSection,
  onSelectSection,
  objectCount,
}: MobileBottomBarProps) {
  const items: {
    id: WorkspaceSection;
    label: string;
    Icon: typeof Eye;
  }[] = [
    { id: 'guidance', label: 'Live Eyes', Icon: Eye },
    { id: 'objects', label: objectCount > 0 ? `Objects (${objectCount})` : 'Objects', Icon: ListChecks },
    { id: 'routes', label: 'Routes', Icon: Compass },
    { id: 'audio', label: 'Audio', Icon: Volume2 },
  ];

  return (
    <nav
      aria-label="Mobile quick sections"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-stone-200 bg-stone-50/95 backdrop-blur-md md:hidden dark:border-white/10 dark:bg-[#090B0E]/95"
    >
      <div className="grid h-14 grid-cols-4 items-center">
        {items.map(({ id, label, Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectSection(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active
                  ? 'text-amber-600 dark:text-amber-400 font-bold'
                  : 'text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-white font-medium'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] leading-none whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
