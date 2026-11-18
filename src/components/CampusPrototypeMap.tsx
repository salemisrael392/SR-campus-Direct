import React, { useEffect } from 'react';
import L from 'leaflet';
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CAMPUS_PROTOTYPE_CENTER,
  type PrototypeLocation,
} from '../data/campusPrototype';

interface Coordinate {
  latitude: number;
  longitude: number;
}

interface CampusPrototypeMapProps {
  locations: PrototypeLocation[];
  selectedLocationId?: string | null;
  routeStartId?: string | null;
  route?: Coordinate[] | null;
  userLocation?: Coordinate | null;
  onSelectLocation?: (location: PrototypeLocation) => void;
}

const facilityStyles: Record<
  NonNullable<PrototypeLocation['facilityKind']>,
  { color: string; icon: string }
> = {
  entrance: { color: '#15803d', icon: 'meeting_room' },
  library: { color: '#7c3aed', icon: 'menu_book' },
  'student-life': { color: '#9333ea', icon: 'groups' },
  hostel: { color: '#0369a1', icon: 'home' },
  dining: { color: '#c2410c', icon: 'restaurant' },
  workshop: { color: '#0f766e', icon: 'handyman' },
  lab: { color: '#0369a1', icon: 'science' },
  incubator: { color: '#4338ca', icon: 'lightbulb' },
  sports: { color: '#b45309', icon: 'sports_soccer' },
  support: { color: '#be123c', icon: 'support_agent' },
  campus: { color: '#1d4ed8', icon: 'school' },
};

const createMarkerIcon = (
  label: string,
  background: string,
  symbol?: string,
  shape: 'block' | 'facility' | 'selected' = 'facility',
) =>
  L.divIcon({
    className: 'campus-prototype-marker',
    html: `<span style="display:flex;align-items:center;justify-content:center;gap:3px;min-width:${shape === 'block' ? '42px' : '48px'};height:38px;padding:0 5px;border:2px solid white;border-radius:${shape === 'block' ? '999px' : '12px'};background:${background};box-shadow:0 2px 8px #0005;color:white;font:700 11px/1 sans-serif;white-space:nowrap">${symbol ? `<span class="material-symbols-outlined" style="font-size:17px;line-height:1">${symbol}</span>` : ''}<span>${label}</span></span>`,
    iconSize: [54, 42],
    iconAnchor: [27, 21],
    popupAnchor: [0, -20],
  });

const startIcon = createMarkerIcon('START', '#15803d');
const userIcon = createMarkerIcon('YOU', '#2563eb');

const locationIcon = (location: PrototypeLocation, isSelected: boolean) => {
  if (location.category === 'building') {
    return createMarkerIcon(
      location.markerLabel ?? location.name,
      isSelected ? '#1d4ed8' : '#1e40af',
      'domain',
      'block',
    );
  }

  const style = facilityStyles[location.facilityKind ?? 'campus'];
  return createMarkerIcon(
    location.markerLabel ?? 'LOC',
    isSelected ? '#1d4ed8' : style.color,
    style.icon,
  );
};

const MapFocus: React.FC<{ location?: PrototypeLocation }> = ({ location }) => {
  const map = useMap();

  useEffect(() => {
    if (location?.mapPosition) {
      map.flyTo(
        [location.mapPosition.latitude, location.mapPosition.longitude],
        Math.max(map.getZoom(), 17),
        { duration: 0.5 },
      );
    }
  }, [location, map]);

  return null;
};

const FitLocationBounds: React.FC<{ locations: PrototypeLocation[] }> = ({ locations }) => {
  const map = useMap();

  useEffect(() => {
    const points = locations.flatMap((location) =>
      location.mapPosition
        ? [[location.mapPosition.latitude, location.mapPosition.longitude] as [number, number]]
        : [],
    );

    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), {
        padding: [64, 64],
        maxZoom: 17,
        animate: false,
      });
    } else if (points.length === 1) {
      map.setView(points[0], 17, { animate: false });
    }
  }, [locations, map]);

  return null;
};

export const CampusPrototypeMap: React.FC<CampusPrototypeMapProps> = ({
  locations,
  selectedLocationId = null,
  routeStartId = null,
  route = null,
  userLocation = null,
  onSelectLocation,
}) => {
  const selectedLocation = locations.find((location) => location.id === selectedLocationId);
  const mapLocations = locations.filter((location) => location.mapPosition);

  return (
    <div className="relative isolate h-[480px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm sm:h-[560px] xl:h-[620px]">
      <MapContainer
        center={[CAMPUS_PROTOTYPE_CENTER.latitude, CAMPUS_PROTOTYPE_CENTER.longitude]}
        zoom={16}
        minZoom={13}
        maxZoom={20}
        scrollWheelZoom
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={20}
          maxNativeZoom={19}
          keepBuffer={4}
        />
        <FitLocationBounds locations={locations} />
        <MapFocus location={selectedLocation} />
        {mapLocations.map((location) => {
          const position = location.mapPosition;
          if (!position) return null;
          const isSelected = location.id === selectedLocationId;
          const isRouteStart = location.id === routeStartId && !isSelected;

          return (
            <Marker
              key={location.id}
              position={[position.latitude, position.longitude]}
              title={location.name}
              alt={location.name}
              icon={isRouteStart ? startIcon : locationIcon(location, isSelected)}
              zIndexOffset={isSelected || isRouteStart ? 1000 : 0}
              eventHandlers={{
                click: () => onSelectLocation?.(location),
              }}
            >
              <Popup className="campus-prototype-popup">
                <div className="max-w-64">
                  <strong className="text-sm">{location.name}</strong>
                  <p className="mt-1 text-xs leading-relaxed">
                    {location.description}
                  </p>
                  <p className="mt-2 text-[10px] font-semibold text-amber-800">
                    Approximate prototype position · not a verified facility coordinate
                  </p>
                  {location.sourceUrl && location.sourceLabel && (
                    <a
                      className="mt-2 inline-block text-xs text-blue-700 underline"
                      href={location.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {location.sourceLabel}
                    </a>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
        {userLocation && (
          <Marker
            position={[userLocation.latitude, userLocation.longitude]}
            icon={userIcon}
            zIndexOffset={1100}
          >
            <Popup>Your current GPS position</Popup>
          </Marker>
        )}
        {route && route.length > 1 && (
          <Polyline
            positions={route.map(
              ({ latitude, longitude }): [number, number] => [latitude, longitude],
            )}
            pathOptions={{
              color: '#1d4ed8',
              weight: 7,
              dashArray: '12 9',
              opacity: 0.95,
              lineCap: 'round',
            }}
          />
        )}
      </MapContainer>
      <div className="pointer-events-none absolute left-3 top-3 z-[500] max-w-[85%] rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-2 text-[11px] font-semibold leading-relaxed text-amber-950 shadow-sm">
        Prototype positions · approximate Ananthasagar address area · not surveyed campus locations
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-[10px] font-semibold text-slate-700 shadow-sm">
        <span className="flex items-center gap-1"><span className="rounded-full bg-blue-800 px-1.5 py-0.5 text-white">B1</span> Academic block</span>
        <span className="flex items-center gap-1"><span className="rounded bg-green-700 px-1.5 py-0.5 text-white">ENT</span> Entrance</span>
        <span className="flex items-center gap-1"><span className="rounded bg-teal-700 px-1.5 py-0.5 text-white">WSH</span> Workshop</span>
        <span className="flex items-center gap-1"><span className="rounded bg-sky-800 px-1.5 py-0.5 text-white">HST</span> Housing</span>
        <span className="flex items-center gap-1"><span className="rounded bg-orange-700 px-1.5 py-0.5 text-white">DIN</span> Dining</span>
        <span className="flex items-center gap-1"><span className="rounded bg-indigo-700 px-1.5 py-0.5 text-white">SRX</span> Incubator</span>
        <span className="flex items-center gap-1"><span className="rounded bg-amber-700 px-1.5 py-0.5 text-white">SPT</span> Sports</span>
        <span className="flex items-center gap-1"><span className="rounded bg-green-700 px-1.5 py-0.5 text-white">START</span> Start</span>
        <span className="flex items-center gap-1"><span className="rounded bg-blue-700 px-1.5 py-0.5 text-white">B1</span> Selected destination</span>
      </div>
      {mapLocations.length === 0 && (
        <div className="absolute inset-0 z-[500] grid place-items-center bg-white/90 p-6 text-center text-sm text-slate-600">
          No mapped prototype locations are available for this search. Search-only facilities have no verified position.
        </div>
      )}
    </div>
  );
};
