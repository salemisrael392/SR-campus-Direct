import { useCallback, useEffect, useState } from 'react';

const API_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'
).replace(/\/+$/, '');

export interface CampusRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string | null;
  timezone: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  updated_at: string;
}

export interface CampusBuildingRecord {
  id: string;
  campus_id: string;
  name: string;
  code: string | null;
  description: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  footprint: unknown | null;
}

export interface CampusFloorRecord {
  id: string;
  building_id: string;
  label: string;
  level_number: number;
  sort_order: number;
}

export interface CampusPlaceRecord {
  id: string;
  campus_id: string;
  building_id: string | null;
  floor_id: string | null;
  name: string;
  slug: string | null;
  description: string | null;
  category: string;
  aliases: string[] | null;
  accessibility: unknown;
  status: string;
  latitude: number | null;
  longitude: number | null;
  indoor_x: number | null;
  indoor_y: number | null;
}

export interface CampusRouteNodeRecord {
  id: string;
  campus_id: string;
  building_id: string | null;
  floor_id: string | null;
  place_id: string | null;
  node_type: string;
  latitude: number | null;
  longitude: number | null;
  geometry: unknown | null;
  indoor_x: number | null;
  indoor_y: number | null;
}

export interface CampusPathwayRecord {
  id: string;
  from_node_id: string;
  to_node_id: string;
  distance_meters: number;
  traversal_type: string;
  accessible: boolean;
  covered: boolean;
  indoor: boolean;
  stair_free: boolean;
  geometry: unknown | null;
}

export interface CampusMapData {
  campus: CampusRecord;
  buildings: CampusBuildingRecord[];
  floors: CampusFloorRecord[];
  places: CampusPlaceRecord[];
  route_nodes: CampusRouteNodeRecord[];
  pathways: CampusPathwayRecord[];
}

interface CampusListResponse {
  items: CampusRecord[];
  total: number;
}

interface CampusMapResponse {
  campus: CampusRecord;
  buildings: CampusBuildingRecord[];
  floors: CampusFloorRecord[];
  places: CampusPlaceRecord[];
  route_nodes: CampusRouteNodeRecord[];
  pathways: CampusPathwayRecord[];
}

function getErrorMessage(
  data: unknown,
  fallback: string,
): string {
  if (
    typeof data === 'object' &&
    data !== null &&
    'detail' in data &&
    typeof data.detail === 'string'
  ) {
    return data.detail;
  }

  return fallback;
}

export function useCampusMap(
  authToken: string | null,
  enabled = true,
) {
  const [campuses, setCampuses] = useState<CampusRecord[]>([]);
  const [selectedCampusId, setSelectedCampusId] =
    useState<string | null>(null);

  const [mapData, setMapData] = useState<CampusMapData | null>(null);

  const [isLoadingCampuses, setIsLoadingCampuses] = useState(false);
  const [isLoadingMap, setIsLoadingMap] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const loadCampuses = useCallback(async () => {
    if (!authToken || !enabled) {
      setCampuses([]);
      setSelectedCampusId(null);
      setMapData(null);
      setError(null);
      return;
    }

    setIsLoadingCampuses(true);
    setError(null);

    try {
      const response = await fetch(`${API_URL}/campuses`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`,
          Accept: 'application/json',
        },
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Could not load active campuses.'),
        );
      }

      if (
        !data ||
        !Array.isArray(data.items)
      ) {
        throw new Error('The server returned an invalid campus list.');
      }

      const result = data as CampusListResponse;

      setCampuses(result.items);

      setSelectedCampusId((current) => {
        if (
          current &&
          result.items.some((campus) => campus.id === current)
        ) {
          return current;
        }

        return result.items.length === 1
          ? result.items[0].id
          : null;
      });

      setMapData(null);

      if (result.items.length === 0) {
        setError('No active campus has been registered yet.');
      }
    } catch (err) {
      setCampuses([]);
      setSelectedCampusId(null);
      setMapData(null);

      setError(
        err instanceof TypeError
          ? 'Unable to reach the campus server.'
          : err instanceof Error
            ? err.message
            : 'Could not load active campuses.',
      );
    } finally {
      setIsLoadingCampuses(false);
    }
  }, [authToken, enabled]);

  useEffect(() => {
    let cancelled = false;

    if (!authToken || !enabled) {
      setCampuses([]);
      setSelectedCampusId(null);
      setMapData(null);
      setError(null);
      setIsLoadingCampuses(false);
      setIsLoadingMap(false);
      return;
    }

    const load = async () => {
      setIsLoadingCampuses(true);
      setError(null);

      try {
        const response = await fetch(`${API_URL}/campuses`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: 'application/json',
          },
        });

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(
            getErrorMessage(data, 'Could not load active campuses.'),
          );
        }

        if (!data || !Array.isArray(data.items)) {
          throw new Error('The server returned an invalid campus list.');
        }

        if (cancelled) return;

        const result = data as CampusListResponse;

        setCampuses(result.items);

        setSelectedCampusId((current) => {
          if (
            current &&
            result.items.some((campus) => campus.id === current)
          ) {
            return current;
          }

          return result.items.length === 1
            ? result.items[0].id
            : null;
        });

        if (result.items.length === 0) {
          setError('No active campus has been registered yet.');
        }
      } catch (err) {
        if (!cancelled) {
          setCampuses([]);
          setSelectedCampusId(null);
          setMapData(null);

          setError(
            err instanceof TypeError
              ? 'Unable to reach the campus server.'
              : err instanceof Error
                ? err.message
                : 'Could not load active campuses.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingCampuses(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [authToken, enabled]);

  useEffect(() => {
    let cancelled = false;

    if (!authToken || !enabled || !selectedCampusId) {
      setMapData(null);
      setIsLoadingMap(false);
      return;
    }

    const loadMap = async () => {
      setIsLoadingMap(true);
      setError(null);
      setMapData(null);

      try {
        const response = await fetch(
          `${API_URL}/campuses/${encodeURIComponent(selectedCampusId)}/map`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${authToken}`,
              Accept: 'application/json',
            },
          },
        );

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(
            getErrorMessage(data, 'Could not load campus map data.'),
          );
        }

        if (
          !data ||
          !data.campus ||
          !Array.isArray(data.buildings) ||
          !Array.isArray(data.floors) ||
          !Array.isArray(data.places) ||
          !Array.isArray(data.route_nodes) ||
          !Array.isArray(data.pathways)
        ) {
          throw new Error('The server returned an invalid campus map.');
        }

        if (!cancelled) {
          setMapData(data as CampusMapResponse);
        }
      } catch (err) {
        if (!cancelled) {
          setMapData(null);

          setError(
            err instanceof TypeError
              ? 'Unable to reach the campus map service.'
              : err instanceof Error
                ? err.message
                : 'Could not load campus map data.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingMap(false);
        }
      }
    };

    void loadMap();

    return () => {
      cancelled = true;
    };
  }, [authToken, enabled, selectedCampusId]);

  const refresh = useCallback(() => {
    void loadCampuses();
  }, [loadCampuses]);

  return {
    campuses,
    selectedCampusId,
    setSelectedCampusId,
    mapData,
    isLoadingCampuses,
    isLoadingMap,
    isLoading: isLoadingCampuses || isLoadingMap,
    error,
    refresh,
  };
}
