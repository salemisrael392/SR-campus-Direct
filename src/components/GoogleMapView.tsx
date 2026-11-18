
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import type {
  CampusMapData,
  CampusBuildingRecord,
  CampusPlaceRecord,
} from '../hooks/useCampusMap';

interface Coordinate {
  lat: number;
  lng: number;
}

interface GoogleMapViewProps {
  mapData?: CampusMapData | null;
  isLoading?: boolean;
  error?: string | null;
  selectedDestinationId?: string;
  onSelectDestination?: (name: string, roomCode?: string) => void;
  onShowToast: (msg: string) => void;
  routeStart?: { id: string; name: string; lat: number; lng: number } | null;
  routeEnd?: { id: string; name: string; lat: number; lng: number } | null;
  routePolyline?: Coordinate[] | null;
  userLocation?: Coordinate | null;
  onUserLocationDetected?: (loc: Coordinate) => void;
}

const hasCoordinates = (
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): latitude is number =>
  typeof latitude === 'number' &&
  Number.isFinite(latitude) &&
  typeof longitude === 'number' &&
  Number.isFinite(longitude);

function createMarkerIcon(color: string, label?: string) {
  return L.divIcon({
    className: 'campus-leaflet-marker',
    html: `<div style="
      width:32px;height:32px;border-radius:50% 50% 50% 0;
      transform:rotate(-45deg);background:${color};
      border:3px solid white;box-shadow:0 2px 7px #0005;
      display:flex;align-items:center;justify-content:center;
      color:white;font-size:12px;font-weight:800;">
      <span style="transform:rotate(45deg)">${label ?? ''}</span>
    </div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -30],
  });
}

const buildingIcon = createMarkerIcon('#475569', 'B');
const selectedBuildingIcon = createMarkerIcon('#0051d5', 'B');
const placeIcon = createMarkerIcon('#dc2626', 'P');
const selectedPlaceIcon = createMarkerIcon('#0051d5', 'P');
const startIcon = createMarkerIcon('#16a34a', 'S');
const endIcon = createMarkerIcon('#dc2626', 'E');
const gpsIcon = L.divIcon({
  className: 'campus-gps-marker',
  html: '<div style="width:20px;height:20px;border-radius:50%;background:#2563eb;border:3px solid white;box-shadow:0 0 0 9px #3b82f655"></div>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

const MapCameraController: React.FC<{
  center: Coordinate;
  centerTrigger: number;
  userLocation: Coordinate | null;
}> = ({ center, centerTrigger, userLocation }) => {
  const map = useMap();

  useEffect(() => {
    map.setView(
      [center.lat, center.lng],
      map.getZoom(),
      { animate: true },
    );
  }, [map, center]);

  useEffect(() => {
    if (centerTrigger > 0) {
      map.setView([center.lat, center.lng], 17, { animate: true });
    }
  }, [map, center, centerTrigger]);

  useEffect(() => {
    if (userLocation) {
      map.panTo([userLocation.lat, userLocation.lng], { animate: true });
    }
  }, [map, userLocation]);

  return null;
};

export const GoogleMapView = React.memo<GoogleMapViewProps>(({
  mapData = null,
  isLoading = false,
  error = null,
  selectedDestinationId,
  onSelectDestination,
  onShowToast,
  routeStart = null,
  routeEnd = null,
  routePolyline = null,
  userLocation: initialUserLocation,
  onUserLocationDetected,
}) => {
  const [selectedPlaceId, setSelectedPlaceId] =
    useState<string | null>(selectedDestinationId || null);
  const [selectedBuildingId, setSelectedBuildingId] =
    useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [centerTrigger, setCenterTrigger] = useState(0);
  const [isLocating, setIsLocating] = useState(false);
  const [userLocation, setUserLocation] =
    useState<Coordinate | null>(initialUserLocation || null);

  useEffect(() => {
    setUserLocation(initialUserLocation || null);
  }, [initialUserLocation]);

  useEffect(() => {
    setSelectedPlaceId(selectedDestinationId || null);
  }, [selectedDestinationId]);

  const buildings = useMemo(() => mapData?.buildings || [], [mapData]);
  const places = useMemo(() => mapData?.places || [], [mapData]);

  const selectedPlace = useMemo(
    () => places.find((place) => place.id === selectedPlaceId) || null,
    [places, selectedPlaceId],
  );

  const selectedBuilding = useMemo(
    () => buildings.find((building) => building.id === selectedBuildingId) || null,
    [buildings, selectedBuildingId],
  );

  const mapCenter = useMemo<Coordinate | null>(() => {
    if (mapData?.campus && hasCoordinates(
      mapData.campus.latitude,
      mapData.campus.longitude,
    )) {
      return {
        lat: mapData.campus.latitude,
        lng: mapData.campus.longitude as number,
      };
    }

    const building = buildings.find((item) =>
      hasCoordinates(item.latitude, item.longitude),
    );
    if (building) {
      return {
        lat: building.latitude as number,
        lng: building.longitude as number,
      };
    }

    const place = places.find((item) =>
      hasCoordinates(item.latitude, item.longitude),
    );
    if (place) {
      return {
        lat: place.latitude as number,
        lng: place.longitude as number,
      };
    }

    return userLocation;
  }, [mapData, buildings, places, userLocation]);

  const mappedBuildings = useMemo(
    () => buildings.filter((item) =>
      hasCoordinates(item.latitude, item.longitude),
    ),
    [buildings],
  );

  const mappedPlaces = useMemo(
    () => places.filter((item) =>
      hasCoordinates(item.latitude, item.longitude),
    ),
    [places],
  );

  const handleBuildingSelect = useCallback(
    (building: CampusBuildingRecord) => {
      setSelectedBuildingId(building.id);
      setSelectedPlaceId(null);
      onShowToast(`Selected ${building.name}`);
    },
    [onShowToast],
  );

  const handlePlaceSelect = useCallback(
    (place: CampusPlaceRecord) => {
      setSelectedPlaceId(place.id);
      setSelectedBuildingId(null);
      onShowToast(`Selected ${place.name}`);
    },
    [onShowToast],
  );

  const handleGetDirections = useCallback(
    (place: CampusPlaceRecord) => {
      onSelectDestination?.(place.name);
      onShowToast(`Selected destination: ${place.name}`);
    },
    [onSelectDestination, onShowToast],
  );

  const handleLocateUser = useCallback(() => {
    if (!navigator.geolocation) {
      onShowToast('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    onShowToast('Requesting your current location...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const detected = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setUserLocation(detected);
        onUserLocationDetected?.(detected);
        setIsLocating(false);
        onShowToast('Your current GPS location was detected.');
      },
      (positionError) => {
        setIsLocating(false);
        const message =
          positionError.code === positionError.PERMISSION_DENIED
            ? 'Location permission was denied.'
            : positionError.code === positionError.TIMEOUT
              ? 'Location request timed out. Please try again.'
              : 'Unable to determine your current location.';
        onShowToast(message);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }, [onShowToast, onUserLocationDetected]);

  if (isLoading) {
    return (
      <div className="w-full h-[550px] rounded-2xl border bg-white flex flex-col items-center justify-center gap-3">
        <span className="material-symbols-outlined text-3xl animate-spin">progress_activity</span>
        <p className="text-sm font-semibold text-slate-700">Loading campus map data...</p>
        <p className="text-xs text-slate-500">Retrieving registered campus locations.</p>
      </div>
    );
  }

  if (error || !mapData) {
    return (
      <div className="w-full h-[400px] rounded-2xl border bg-white flex flex-col items-center justify-center p-6 text-center gap-3">
        <span className="material-symbols-outlined text-3xl text-slate-400">map</span>
        <h3 className="text-sm font-bold text-slate-900">
          {error ? 'Campus map unavailable' : 'Campus map data is not available'}
        </h3>
        <p className="text-xs text-slate-600 max-w-md">
          {error || 'Sign in and select an available campus to load its registered buildings and locations.'}
        </p>
      </div>
    );
  }

  if (!mapCenter) {
    return (
      <div className="w-full h-[400px] rounded-2xl border bg-white flex flex-col items-center justify-center p-6 text-center gap-3">
        <span className="material-symbols-outlined text-4xl text-slate-300">location_off</span>
        <h3 className="text-sm font-bold text-slate-800">No verified map coordinates</h3>
        <p className="text-xs text-slate-500 max-w-md">
          This campus does not yet have a registered geographic location.
          Map positioning will become available after its coordinates are verified and saved.
        </p>
      </div>
    );
  }

  return (
    <div
      id="campus-map-container"
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 shadow-md bg-slate-100 transition-all ${
        isFullscreen ? 'fixed inset-4 z-[1000] rounded-2xl' : 'h-[550px] lg:h-[650px]'
      }`}
    >
      <div className="absolute top-3 inset-x-3 z-[1001] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center bg-white/95 shadow-md rounded-lg p-1 border border-slate-200 gap-2">
          <span className="px-2 text-[11px] font-semibold text-slate-600">
            {mappedBuildings.length} buildings
          </span>
          <span className="px-2 text-[11px] font-semibold text-slate-600">
            {mappedPlaces.length} places
          </span>
          <span className="px-2 text-[10px] text-slate-400">OpenStreetMap</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleLocateUser}
            disabled={isLocating}
            title="Locate my current position"
            className="flex items-center gap-1 bg-white hover:bg-slate-50 text-secondary font-semibold text-xs px-3 py-1.5 rounded-lg border border-slate-200 shadow-md"
          >
            <span className={`material-symbols-outlined text-[17px] ${isLocating ? 'animate-spin' : ''}`}>
              {isLocating ? 'sync' : 'my_location'}
            </span>
            <span className="hidden md:inline">Locate Me</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((current) => !current)}
            className="w-8 h-8 bg-white text-slate-700 rounded-lg border border-slate-200 shadow-md flex items-center justify-center"
            aria-label="Toggle fullscreen"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            <span className="material-symbols-outlined text-[18px]">
              {isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
            </span>
          </button>
        </div>
      </div>

      <MapContainer
        center={[mapCenter.lat, mapCenter.lng]}
        zoom={17}
        scrollWheelZoom
        className="w-full h-full z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapCameraController
          center={mapCenter}
          centerTrigger={centerTrigger}
          userLocation={userLocation}
        />

        {mappedBuildings.map((building) => (
          <Marker
            key={`building-${building.id}`}
            position={[building.latitude as number, building.longitude as number]}
            icon={building.id === selectedBuildingId ? selectedBuildingIcon : buildingIcon}
            eventHandlers={{
              click: () => handleBuildingSelect(building),
            }}
          >
            <Popup>
              <strong>{building.name}</strong>
              {building.code && <div>Code: {building.code}</div>}
              {building.description && <p>{building.description}</p>}
            </Popup>
          </Marker>
        ))}

        {mappedPlaces.map((place) => (
          <Marker
            key={`place-${place.id}`}
            position={[place.latitude as number, place.longitude as number]}
            icon={place.id === selectedPlaceId ? selectedPlaceIcon : placeIcon}
            eventHandlers={{
              click: () => handlePlaceSelect(place),
            }}
          >
            <Popup>
              <div className="min-w-[190px] max-w-[260px]">
                <span className="text-[10px] font-bold text-blue-700 uppercase">
                  {place.category}
                </span>
                <h4 className="text-sm font-bold mt-1">{place.name}</h4>
                {place.description && <p className="text-xs mt-1">{place.description}</p>}
                <button
                  type="button"
                  onClick={() => handleGetDirections(place)}
                  className="mt-3 w-full px-3 py-1.5 bg-blue-700 text-white text-xs font-bold rounded-lg"
                >
                  Get Directions
                </button>
              </div>
            </Popup>
          </Marker>
        ))}

        {userLocation && (
          <Marker position={[userLocation.lat, userLocation.lng]} icon={gpsIcon}>
            <Popup>Your current GPS location</Popup>
          </Marker>
        )}

        {routeStart && (
          <Marker position={[routeStart.lat, routeStart.lng]} icon={startIcon}>
            <Popup>Start: {routeStart.name}</Popup>
          </Marker>
        )}

        {routeEnd && (
          <Marker position={[routeEnd.lat, routeEnd.lng]} icon={endIcon}>
            <Popup>Destination: {routeEnd.name}</Popup>
          </Marker>
        )}

        {routePolyline && routePolyline.length >= 2 && (
            <Polyline
              positions={routePolyline.map(
                (point): [number, number] => [point.lat, point.lng],
             )}
             pathOptions={{ color: '#2563eb', weight: 5, opacity: 0.9 }}
            />
        )}


      </MapContainer>

      {selectedBuilding && (
        <div className="absolute bottom-3 left-3 z-[1001] max-w-sm w-[calc(100%-1.5rem)] sm:w-auto bg-white/95 rounded-xl p-3 shadow-xl border border-slate-200">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-blue-700 uppercase">Registered building</p>
              <h4 className="text-sm font-bold mt-1">{selectedBuilding.name}</h4>
              {selectedBuilding.code && <p className="text-xs text-slate-500 mt-1">Code: {selectedBuilding.code}</p>}
              {selectedBuilding.description && <p className="text-xs text-slate-600 mt-2">{selectedBuilding.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => setSelectedBuildingId(null)}
              aria-label="Close building information"
              className="text-slate-400 hover:text-slate-700"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        </div>
      )}

      <div className="absolute bottom-4 right-4 z-[1001]">
        <button
          type="button"
          onClick={() => setCenterTrigger((current) => current + 1)}
          title="Center on registered campus location"
          className="w-10 h-10 bg-white text-blue-700 rounded-lg border border-slate-200 shadow-md flex items-center justify-center"
        >
          <span className="material-symbols-outlined text-[20px]">center_focus_strong</span>
        </button>
      </div>
    </div>
  );
});

GoogleMapView.displayName = 'GoogleMapView';
