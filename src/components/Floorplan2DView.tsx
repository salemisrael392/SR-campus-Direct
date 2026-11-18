import React from 'react';
import {
  CAMPUS_PROTOTYPE_ROOMS,
  type PrototypeFloor,
} from '../data/campusPrototype';

interface Floorplan2DViewProps {
  currentLevel?: PrototypeFloor;
  onSelectLevel?: (level: PrototypeFloor) => void;
  selectedRoom?: string;
  onSelectRoom?: (roomId: string) => void;
}

const floors: Array<{ id: PrototypeFloor; label: string }> = [
  { id: 'L1', label: 'Ground floor' },
  { id: 'L2', label: 'First floor' },
  { id: 'L3', label: 'Second floor' },
];

export const Floorplan2DView: React.FC<Floorplan2DViewProps> = ({
  currentLevel = 'L1',
  onSelectLevel,
  selectedRoom,
  onSelectRoom,
}) => {
  const rooms = CAMPUS_PROTOTYPE_ROOMS.filter((room) => room.floor === currentLevel);
  const floorLabel = floors.find((floor) => floor.id === currentLevel)?.label;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-amber-950">
            Block 1 · illustrative indoor demo
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-amber-900">
            Not an architectural plan. Room numbers and the relative placement of sample rooms, corridor, stairs, toilet, and office are illustrative, not verified.
          </p>
        </div>
        <div className="flex shrink-0 gap-1 rounded-lg bg-white/80 p-1">
          {floors.map((floor) => (
            <button
              key={floor.id}
              type="button"
              onClick={() => onSelectLevel?.(floor.id)}
              aria-pressed={currentLevel === floor.id}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                currentLevel === floor.id
                  ? 'bg-secondary text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {floor.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4 sm:p-6">
        <div className="mb-3 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-800">{floorLabel}</span>
          <span className="text-slate-500">Prototype sample rooms only</span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] gap-2 rounded-xl border-2 border-slate-300 bg-slate-50 p-3 sm:gap-3 sm:p-5">
          <div className="flex flex-col gap-2">
            {rooms.slice(0, 2).map((room) => (
              <button
                type="button"
                key={room.id}
                onClick={() => onSelectRoom?.(room.id)}
                className={`min-h-16 rounded-lg border p-2 text-xs font-bold ${
                  selectedRoom === room.id
                    ? 'border-blue-600 bg-blue-100 text-blue-900'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {room.name}
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  sample
                </span>
              </button>
            ))}
            <div className="grid min-h-14 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-100 p-2 text-center text-[10px] text-slate-500">
              Office · example
            </div>
          </div>

          <div className="relative flex min-h-56 flex-col items-center justify-center gap-3 rounded-lg border border-blue-200 bg-blue-50/80 p-3">
            <span className="text-[10px] font-bold uppercase tracking-widest text-blue-800">
              Illustrative corridor
            </span>
            <div className="h-1 w-full border-t-2 border-dashed border-blue-300" />
            {selectedRoom && rooms.some((room) => room.id === selectedRoom) && (
              <span className="rounded-full bg-blue-700 px-3 py-1 text-[10px] font-bold text-white">
                Demo route → {rooms.find((room) => room.id === selectedRoom)?.name}
              </span>
            )}
            <div className="flex w-full flex-wrap justify-center gap-2">
              <span className="rounded border border-slate-300 bg-white px-2 py-1 text-[10px] text-slate-600">
                Stairs · example
              </span>
              <span className="rounded border border-slate-300 bg-white px-2 py-1 text-[10px] text-slate-600">
                Toilet · example
              </span>
            </div>
            <div className="h-1 w-full border-t-2 border-dashed border-blue-300" />
          </div>

          <div className="flex flex-col gap-2">
            {rooms.slice(2).map((room) => (
              <button
                type="button"
                key={room.id}
                onClick={() => onSelectRoom?.(room.id)}
                className={`min-h-16 rounded-lg border p-2 text-xs font-bold ${
                  selectedRoom === room.id
                    ? 'border-blue-600 bg-blue-100 text-blue-900'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {room.name}
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  sample
                </span>
              </button>
            ))}
            <div className="grid min-h-14 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-100 p-2 text-center text-[10px] text-slate-500">
              Stair landing · example
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
