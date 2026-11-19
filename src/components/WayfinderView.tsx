import React, { useEffect, useMemo, useState } from 'react';
import type { RouteMode } from '../types';
import {
  CAMPUS_PROTOTYPE_LOCATIONS,
  findPrototypeLocation,
  type PrototypeCoordinate,
  type PrototypeFloor,
  type PrototypeLocation,
} from '../data/campusPrototype';
import type { CampusMapData } from '../hooks/useCampusMap';
import type { ClassDestinationHandoff } from '../data/resolveClassDestination';
import { CampusPrototypeMap } from './CampusPrototypeMap';
import { Floorplan2DView } from './Floorplan2DView';
import { Wayfinder3DView } from './Wayfinder3DView';

interface WayfinderViewProps {
  origin?: string;
  destination?: string;
  mapData?: CampusMapData | null;
  selectedCampusId?: string | null;
  classDestinationHandoff?: ClassDestinationHandoff | null;
  onConsumeClassDestination?: (requestId: string) => void;
  initialStartId?: string;
  onStartingPointChange?: (startId: string) => void;
  onShowToast: (msg: string) => void;
  onStartVoiceNav: () => void;
  onOpenChatSupport: () => void;
  onCallSecurity: () => void;
}

type StartPoint = PrototypeLocation | 'current-location';
type ViewMode = 'map' | '3d' | '2d';

const displayName = (point: StartPoint | undefined) =>
  point === 'current-location' ? 'Your current location' : point?.name ?? '';

export const WayfinderView: React.FC<WayfinderViewProps> = ({
  origin = '',
  destination = '',
  classDestinationHandoff = null,
  onConsumeClassDestination,
  initialStartId,
  onStartingPointChange,
  onShowToast,
  onOpenChatSupport,
  onCallSecurity,
}) => {
  const [startId, setStartId] = useState(
    () =>
      CAMPUS_PROTOTYPE_LOCATIONS.some((location) => location.id === initialStartId)
        ? initialStartId ?? 'prototype-main-entrance'
        : findPrototypeLocation(origin)?.id ?? 'prototype-main-entrance',
  );
  const [destinationId, setDestinationId] = useState(
    () => findPrototypeLocation(destination)?.id ?? 'prototype-block-1',
  );
  const [unmatchedDestination, setUnmatchedDestination] = useState('');
  const [routeMode, setRouteMode] = useState<RouteMode>('fast');
  const [avoidStairs, setAvoidStairs] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('map');
  const [selectedLevel, setSelectedLevel] = useState<PrototypeFloor>('L1');
  const [userLocation, setUserLocation] = useState<PrototypeCoordinate | null>(null);
  const [classNavigation, setClassNavigation] =
    useState<ClassDestinationHandoff | null>(null);

  useEffect(() => {
    if (!destination.trim()) {
      setUnmatchedDestination('');
      return;
    }

    const match = findPrototypeLocation(destination);
    if (match) {
      setDestinationId(match.id);
      setUnmatchedDestination('');
    } else {
      setDestinationId('');
      setUnmatchedDestination(destination);
    }
  }, [destination]);

  useEffect(() => {
    if (!classDestinationHandoff) return;

    setDestinationId(classDestinationHandoff.destinationId);
    setUnmatchedDestination('');
    setClassNavigation(classDestinationHandoff);
    onConsumeClassDestination?.(classDestinationHandoff.requestId);
  }, [classDestinationHandoff?.requestId, onConsumeClassDestination]);

  const locationsById = useMemo(
    () => new Map(CAMPUS_PROTOTYPE_LOCATIONS.map((location) => [location.id, location])),
    [],
  );
  const currentLocation: PrototypeLocation | undefined = userLocation
    ? {
        id: 'current-location',
        name: 'Your current location',
        category: 'facility',
        description: 'Live GPS location from this device.',
        aliases: [],
        mapPosition: userLocation,
        informationStatus: 'prototype example',
      }
    : undefined;

  const startLocation = startId === 'current-location'
    ? 'current-location'
    : locationsById.get(startId);
  const endLocation = destinationId === 'current-location'
    ? currentLocation
    : locationsById.get(destinationId);
  const startCoordinates =
    startLocation === 'current-location'
      ? userLocation
      : startLocation?.mapPosition ?? null;
  const endCoordinates = endLocation?.mapPosition ?? null;
  const indoorDestination = endLocation?.category === 'room';
  const lineCoordinates = !indoorDestination && startCoordinates && endCoordinates
    ? [startCoordinates, endCoordinates]
    : null;

  useEffect(() => {
    if (endLocation?.floor) {
      setSelectedLevel(endLocation.floor);
      setViewMode('2d');
    }
  }, [endLocation]);

  const routeNotice = unmatchedDestination
    ? `“${unmatchedDestination}” is not in the prototype location list. Search and select an available example instead.`
    : !endLocation
      ? 'Choose a destination to preview an illustrative route.'
      : startId === destinationId
        ? 'Choose different starting and destination points.'
        : indoorDestination
          ? 'Indoor room examples are shown only in the illustrative floor demo. No verified building entrance or indoor path is available.'
          : !lineCoordinates
            ? 'A prototype map position is not available for one of these selections.'
            : 'Illustrative straight-line connection only. No pedestrian route, distance, travel time, or accessibility is verified.';

  const routeAvailable = Boolean(
    endLocation && startLocation && startId !== destinationId && (lineCoordinates || indoorDestination),
  );
  const routeDestinationName = classNavigation
    ? classNavigation.roomName
      ? `${classNavigation.buildingName} — ${classNavigation.roomName}`
      : classNavigation.buildingName
    : displayName(endLocation);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      onShowToast('Geolocation is not supported by your browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserLocation({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: 'approximate prototype position',
        });
        setStartId('current-location');
        onShowToast('Using your current GPS position as the prototype route origin.');
      },
      (error) => {
        const message =
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied.'
            : error.code === error.TIMEOUT
              ? 'Location request timed out. Please try again.'
              : 'Unable to determine your current location.';
        onShowToast(message);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const handleSwap = () => {
    if (!endLocation) return;
    const previousStart = startId;
    setStartId(destinationId);
    if (destinationId !== 'current-location') {
      onStartingPointChange?.(destinationId);
    }
    setDestinationId(previousStart);
    setUnmatchedDestination('');
    setClassNavigation(null);
  };

  const handleShare = () => {
    const shareText = endLocation
      ? `Illustrative SR University prototype route: ${displayName(startLocation)} to ${endLocation.name}. This is not a verified pedestrian route.`
      : 'SR University campus navigation prototype';

    if (navigator.share) {
      navigator.share({ title: 'SR University Route Prototype', text: shareText })
        .catch(() => undefined);
      return;
    }

    navigator.clipboard?.writeText(shareText).catch(() => undefined);
    onShowToast('Prototype route summary prepared for sharing.');
  };

  const handleSelectMapLocation = (location: PrototypeLocation) => {
    setDestinationId(location.id);
    setUnmatchedDestination('');
    setClassNavigation(null);
  };

  const handleSelectRoom = (roomId: string) => {
    const room = locationsById.get(roomId);
    if (room) {
      setDestinationId(room.id);
      setUnmatchedDestination('');
      setClassNavigation(null);
    }
  };

  const googleMapsDestination =
    'SR University, Ananthasagar, Hasanparthy, Warangal Urban, Telangana 506371, India';
  const googleMapsUrl =
    'https://www.google.com/maps/dir/?api=1&destination=' +
    encodeURIComponent(googleMapsDestination);

  return (
    <div className="flex w-full flex-col space-y-5">
      <header className="page-heading">
        <p className="page-eyebrow">Navigation</p>
        <h1 className="page-title">Wayfinder</h1>
        <p className="page-description">
          Select a starting point and destination to view available campus directions.
        </p>
      </header>

      <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950">
        <strong>Prototype Wayfinder.</strong> The route line is illustrative only and does not represent a verified campus path. For outdoor directions, use Google Maps for the university address; block-level markers are not verified.
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-[1fr_auto_1fr_auto]">
          <label className="block text-xs font-semibold text-slate-600">
            Starting point
            <select
              value={startId}
              onChange={(event) => {
                setStartId(event.target.value);
                if (event.target.value !== 'current-location') {
                  onStartingPointChange?.(event.target.value);
                }
                if (event.target.value !== 'current-location') {
                  setUserLocation(null);
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="prototype-campus">SR University main campus · approximate</option>
              {currentLocation && (
                <option value="current-location">Your current GPS location</option>
              )}
              {CAMPUS_PROTOTYPE_LOCATIONS
                .filter((location) => location.id !== 'prototype-campus')
                .map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Reverse route"
            className="h-9 w-9 justify-self-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"
            title="Swap start and destination"
          >
            <span className="material-symbols-outlined text-[18px]">swap_horiz</span>
          </button>

          <label className="block text-xs font-semibold text-slate-600">
            Destination
            <select
              value={destinationId}
              onChange={(event) => {
                setDestinationId(event.target.value);
                setUnmatchedDestination('');
                setClassNavigation(null);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="">Select a prototype destination</option>
              {['building', 'facility', 'room'].map((category) => (
                <optgroup
                  key={category}
                  label={category === 'room' ? 'Illustrative sample rooms' : category === 'building' ? 'Prototype blocks' : 'Facilities'}
                >
                  {[
                    ...CAMPUS_PROTOTYPE_LOCATIONS.filter((location) => location.category === category),
                    ...(category === 'facility' && currentLocation ? [currentLocation] : []),
                  ]
                    .map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              title="Use live device location"
            >
              <span className="material-symbols-outlined text-[16px]">my_location</span>
              GPS
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="flex items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-slate-700 hover:bg-slate-50"
              title="Share prototype route"
            >
              <span className="material-symbols-outlined text-[16px]">share</span>
            </button>
          </div>
        </div>

        {classNavigation && (
          <div
            role="status"
            className="mt-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-950"
          >
            <p className="font-semibold">
              {classNavigation.classTitle} · {routeDestinationName}
            </p>
            <p className="mt-1 leading-relaxed">
              Original timetable location: {classNavigation.originalBuilding || 'Building not specified'}
              {' · '}
              {classNavigation.originalRoom || 'Room not specified'}
              {classNavigation.originalFloor
                ? ` · ${classNavigation.originalFloor}`
                : ''}.
              {classNavigation.roomStatus === 'resolved'
                ? ' Room selected from the illustrative prototype list; no verified indoor route is available.'
                : classNavigation.roomStatus === 'unresolved'
                  ? ` The room “${classNavigation.originalRoom}” could not be matched, so the building or facility is selected instead.`
                  : ' No room was supplied; the building or facility is selected.'}
            </p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="text-xs text-slate-600">
            {startLocation && endLocation
            ? `${displayName(startLocation)} → ${routeDestinationName}`
              : 'Select a starting point and destination'}
          </div>
          <div className="flex flex-wrap gap-2">
            {([
              ['fast', 'Demo line'],
              ['accessible', 'Step-free preference'],
              ['sheltered', 'Sheltered preference'],
            ] as const).map(([mode, label]) => (
              <button
                type="button"
                key={mode}
                onClick={() => setRouteMode(mode)}
                aria-pressed={routeMode === mode}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                  routeMode === mode
                    ? 'bg-slate-800 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAvoidStairs((value) => !value)}
              aria-pressed={avoidStairs}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                avoidStairs ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Avoid stairs
            </button>
          </div>
        </div>
        {(routeMode !== 'fast' || avoidStairs) && (
          <p className="mt-2 text-[11px] text-amber-800">
            This preference is recorded for the prototype display only; no route accessibility or shelter properties have been verified.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <aside className="order-2 space-y-4 lg:col-span-3">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Demonstration route
              </h2>
              <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-900">
                NOT VERIFIED
              </span>
            </div>
            {routeAvailable ? (
              <div className="mt-3 space-y-2 text-xs text-slate-700">
                <p className="font-semibold">{displayName(startLocation)} → {endLocation?.name}</p>
                <p className="leading-relaxed text-slate-500">{routeNotice}</p>
                {indoorDestination && (
                  <button
                    type="button"
                    onClick={() => setViewMode('2d')}
                    className="text-xs font-semibold text-blue-700 underline"
                  >
                    View illustrative floor demo
                  </button>
                )}
              </div>
            ) : (
              <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                {routeNotice}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-400"
                title="Voice guidance is unavailable for unverified prototype routes"
              >
                <span className="material-symbols-outlined text-[16px]">record_voice_over</span>
                Voice guidance unavailable
              </button>
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                Google Maps · campus address
              </a>
            </div>
          </section>

          <section className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3">
            <button
              type="button"
              onClick={onOpenChatSupport}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span className="material-symbols-outlined text-[16px]">chat</span>
              Need help?
            </button>
            <button
              type="button"
              onClick={onCallSecurity}
              className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700"
            >
              <span className="material-symbols-outlined text-[16px]">call</span>
              Campus Security
            </button>
          </section>
        </aside>

        <section className="order-1 space-y-3 lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
            <h2 className="text-xs font-bold text-slate-800">Prototype views</h2>
            <div className="flex rounded-lg bg-slate-100 p-0.5">
              {([
                ['map', 'map', 'Outdoor map'],
                ['3d', 'view_in_ar', '3D demo'],
                ['2d', 'floor', 'Indoor demo'],
              ] as const).map(([mode, icon, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  aria-pressed={viewMode === mode}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                    viewMode === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">{icon}</span>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {viewMode === 'map' && (
            <CampusPrototypeMap
              locations={CAMPUS_PROTOTYPE_LOCATIONS}
              selectedLocationId={destinationId}
              routeStartId={startId}
              route={routeAvailable ? lineCoordinates : null}
              userLocation={userLocation}
              onSelectLocation={handleSelectMapLocation}
            />
          )}

          {viewMode === '3d' && (
            <div>
              <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                Illustrative 3D scene only; it is not a surveyed building or route.
              </p>
              <Wayfinder3DView
                destinationLabel={endLocation?.name ?? 'Select a destination'}
                remainingDistance="Illustrative only · no verified path"
                onRecenter={() => onShowToast('Recentered the illustrative 3D demo.')}
              />
            </div>
          )}

          {viewMode === '2d' && (
            <Floorplan2DView
              currentLevel={selectedLevel}
              onSelectLevel={(level) => setSelectedLevel(level as PrototypeFloor)}
              selectedRoom={indoorDestination ? endLocation?.id : undefined}
              onSelectRoom={handleSelectRoom}
            />
          )}

          {viewMode === 'map' && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              Dashed lines indicate direct-line demonstrations only. The outdoor basemap is OpenStreetMap; Google Maps links search the university address rather than claiming exact block directions.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
