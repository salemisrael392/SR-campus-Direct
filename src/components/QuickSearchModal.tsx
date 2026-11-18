import React, { useEffect, useMemo, useState } from 'react';
import type { CampusMapData } from '../hooks/useCampusMap';

interface CampusQuickSearchItem {
  id: string;
  name: string;
  description: string;
  roomCode?: string;
}

interface QuickSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectDestination: (destName: string, roomCode?: string) => void;
  mapData?: CampusMapData | null;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectDestination,
  mapData = null,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
      }
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const matches = useMemo<CampusQuickSearchItem[]>(() => {
    const items: CampusQuickSearchItem[] = [];
    const seen = new Set<string>();

    for (const building of mapData?.buildings ?? []) {
      const item = {
        id: `building-${building.id}`,
        name: building.name,
        description: building.description || 'Approved campus building record',
        roomCode: building.code || undefined,
      };
      if (!seen.has(item.name)) {
        items.push(item);
        seen.add(item.name);
      }
    }

    for (const place of mapData?.places ?? []) {
      const item = {
        id: `place-${place.id}`,
        name: place.name,
        description: place.description || 'Approved campus place record',
        roomCode: place.name,
      };
      if (!seen.has(item.name)) {
        items.push(item);
        seen.add(item.name);
      }
    }

    const search = query.trim().toLowerCase();
    if (!search) return items;

    return items.filter((item) => {
      const term = `${item.name} ${item.description} ${item.roomCode || ''}`.toLowerCase();
      return term.includes(search);
    });
  }, [mapData, query]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-24 bg-black/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="relative p-3.5 border-b border-slate-100 flex items-center">
          <span className="material-symbols-outlined text-[22px] text-slate-400 mr-2.5">search</span>
          <input
            autoFocus
            type="text"
            placeholder="Search approved campus buildings, places, and room names..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="w-full text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-xs font-mono hover:bg-slate-200"
          >
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {matches.map((dest) => (
            <button
              key={dest.id}
              onClick={() => {
                onSelectDestination(dest.name, dest.roomCode);
                onClose();
              }}
              className="w-full p-2.5 rounded-lg hover:bg-slate-50 flex items-center justify-between text-left transition-colors group"
            >
              <div className="min-w-0 pr-2">
                <span className="text-xs font-bold text-slate-900 group-hover:text-secondary block truncate">
                  {dest.name}
                </span>
                <span className="text-[11px] text-slate-500 block truncate">
                  {dest.description}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {dest.roomCode && (
                  <span className="px-2 py-0.5 bg-slate-100 text-slate-700 font-mono text-[11px] rounded font-semibold">
                    {dest.roomCode}
                  </span>
                )}
                <span className="material-symbols-outlined text-[16px] text-slate-400 group-hover:text-secondary">
                  arrow_forward
                </span>
              </div>
            </button>
          ))}

          {matches.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-500">
              {mapData && mapData.places.length + mapData.buildings.length > 0
                ? `No approved campus records match “${query}”.`
                : 'No approved campus records are available yet.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
