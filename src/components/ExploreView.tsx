import React, { useMemo, useState } from 'react';
import {
  CAMPUS_PROTOTYPE_LOCATIONS,
  CAMPUS_PROTOTYPE_SOURCES,
  searchPrototypeLocations,
  type PrototypeLocation,
} from '../data/campusPrototype';
import type {
  CampusMapData,
  CampusRecord,
} from '../hooks/useCampusMap';
import { CampusPrototypeMap } from './CampusPrototypeMap';

interface ExploreViewProps {
  mapData?: CampusMapData | null;
  campuses?: CampusRecord[];
  selectedCampusId?: string | null;
  onSelectCampus?: (id: string) => void;
  isLoading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  onNavigateTo: (destName: string, roomCode?: string) => void;
  onShowToast: (msg: string) => void;
  onOpenAccessibilitySettings?: () => void;
}

const locationStatus = (location: PrototypeLocation) => {
  if (!location.mapPosition) {
    return location.informationStatus === 'official description'
      ? 'Description reference only · no verified position'
      : 'Search-only prototype · no verified position';
  }

  return location.informationStatus === 'official description'
    ? 'Official description · approximate demonstration position'
    : 'Prototype example · approximate demonstration position';
};

export const ExploreView: React.FC<ExploreViewProps> = ({
  onNavigateTo,
  onShowToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);

  const filteredLocations = useMemo(
    () => searchPrototypeLocations(searchQuery),
    [searchQuery],
  );

  const selectedLocation = CAMPUS_PROTOTYPE_LOCATIONS.find(
    (location) => location.id === selectedLocationId,
  );

  const handleSelectLocation = (location: PrototypeLocation) => {
    setSelectedLocationId(location.id);
  };

  const handleDirections = (location: PrototypeLocation) => {
    const destination =
      location.category === 'room'
        ? `${location.building} ${location.name}`
        : location.name;
    onNavigateTo(destination);
    onShowToast(`Selected ${destination} for prototype route planning.`);
  };

  const googleMapsUrl =
    'https://www.google.com/maps/dir/?api=1&destination=' +
    encodeURIComponent(
      'SR University, Ananthasagar, Hasanparthy, Warangal Urban, Telangana 506371, India',
    );

  return (
    <div className="flex w-full flex-col space-y-5">
      <header className="page-heading">
        <p className="page-eyebrow">Explore</p>
        <h1 className="page-title">Campus map</h1>
        <p className="page-description">
          Browse campus locations and use Google Maps for outdoor directions.
        </p>
      </header>

      <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950">
        <strong>Prototype map, not an official campus map.</strong> Block labels and indoor rooms below are examples; their names, positions, and layout have not been verified. Facility descriptions link to official SR University information where available. All map markers are approximate.
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-xl">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[19px] text-slate-400">
            search
          </span>
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search blocks, facilities, or sample rooms..."
            aria-label="Search prototype campus locations"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm text-slate-800 shadow-xs focus:border-secondary focus:outline-none focus:ring-2 focus:ring-secondary/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <span className="material-symbols-outlined text-[17px]">close</span>
            </button>
          )}
        </div>
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <span className="material-symbols-outlined text-[16px]">open_in_new</span>
          Outdoor directions in Google Maps
        </a>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <aside className="order-2 flex max-h-[690px] flex-col gap-3 overflow-y-auto lg:col-span-4">
          {selectedLocation && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wide text-secondary">
                {locationStatus(selectedLocation)}
              </div>
              <h2 className="mt-1 text-lg font-bold text-slate-900">
                {selectedLocation.name}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {selectedLocation.description}
              </p>
              {selectedLocation.floor && (
                <p className="mt-2 text-xs font-medium text-slate-500">
                  {selectedLocation.building} · {selectedLocation.floor}
                </p>
              )}
              {selectedLocation.sourceUrl && selectedLocation.sourceLabel && (
                <a
                  href={selectedLocation.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 underline"
                >
                  {selectedLocation.sourceLabel}
                  <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => handleDirections(selectedLocation)}
                className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg bg-secondary px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                <span className="material-symbols-outlined text-[16px]">route</span>
                Plan illustrative route
              </button>
              {selectedLocation.mapPosition && (
                <p className="mt-2 text-[11px] text-amber-800">
                  Approximate prototype position; not suitable for navigation.
                </p>
              )}
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
            <h3 className="mb-2 border-b border-slate-100 pb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              Prototype locations ({filteredLocations.length})
            </h3>
            {filteredLocations.length ? (
              <div className="space-y-1.5">
                {filteredLocations.map((location) => (
                  <button
                    type="button"
                    key={location.id}
                    onClick={() => handleSelectLocation(location)}
                    className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                      selectedLocationId === location.id
                        ? 'border-secondary bg-blue-50'
                        : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block text-xs font-bold text-slate-900">
                      {location.name}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      {location.category === 'room'
                        ? `${location.building} · ${location.floor} · illustrative room`
                        : locationStatus(location)}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-5 text-center text-xs text-slate-500">
                No prototype locations match “{searchQuery.trim()}”. Clear the search to see all examples.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-500">
            <h3 className="mb-1 font-bold text-slate-700">Official information sources</h3>
            <ul className="space-y-1">
              {CAMPUS_PROTOTYPE_SOURCES.map((source) => (
                <li key={source.url}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-700 underline"
                  >
                    {source.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        <div className="order-1 space-y-2 lg:col-span-8">
          <CampusPrototypeMap
            locations={filteredLocations}
            selectedLocationId={selectedLocationId}
            onSelectLocation={handleSelectLocation}
          />
          <p className="text-[11px] text-slate-500">
            The map shows approximate prototype markers on OpenStreetMap tiles. It does not show surveyed building footprints or pedestrian paths.
          </p>
        </div>
      </div>
    </div>
  );
};
