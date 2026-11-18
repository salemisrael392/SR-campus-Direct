
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Polyline,
  Polygon,
  Popup,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

import type {
  CampusMapData,
  CampusRecord,
  CampusRouteNodeRecord,
} from '../hooks/useCampusMap';

const API_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'
).replace(/\/+$/, '');

type SurveyCategory =
  | 'building'
  | 'classroom'
  | 'laboratory'
  | 'library'
  | 'study_area'
  | 'toilet'
  | 'cafeteria'
  | 'office'
  | 'parking'
  | 'transport'
  | 'accessibility'
  | 'other';

type SubmissionType = 'new' | 'correction';
type SurveyWorkflow = 'map' | 'legacy';
type SurveyFeatureType =
  | 'building'
  | 'place'
  | 'room'
  | 'facility'
  | 'entrance'
  | 'navigation_node'
  | 'pathway';
type NavigationNodeType = 'entrance' | 'junction' | 'doorway' | 'access_point';
type PathwayTraversalType =
  | 'walkway'
  | 'stairs'
  | 'ramp'
  | 'corridor'
  | 'road'
  | 'other';
type OptionalBoolean = boolean | '';

interface Coordinate {
  lat: number;
  lng: number;
}

type ReviewStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'revision_requested';

interface SurveySubmission {
  id: string;
  submission_type: SubmissionType;
  category: SurveyCategory;
  name: string;
  description: string | null;
  building_name: string | null;
  floor_label: string | null;
  room_number: string | null;
  latitude: number;
  longitude: number;
  campus_id?: string | null;
  feature_type?: SurveyFeatureType | null;
  status: ReviewStatus;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SurveyViewProps {
  authToken: string;
  onShowToast: (message: string) => void;
  campuses: CampusRecord[];
  selectedCampusId: string | null;
  onSelectCampus: (campusId: string) => void;
  mapData: CampusMapData | null;
  isLoadingCampuses: boolean;
  campusError: string | null;
}

interface SurveyForm {
  workflow: SurveyWorkflow;
  submission_type: SubmissionType;
  feature_type: SurveyFeatureType;
  campus_id: string;
  target_feature_id: string;
  target_building_id: string;
  target_floor_id: string;
  node_type: NavigationNodeType | '';
  pathway_start_node_id: string;
  pathway_end_node_id: string;
  pathway_traversal_type: PathwayTraversalType | '';
  pathway_accessible: OptionalBoolean;
  pathway_covered: OptionalBoolean;
  pathway_indoor: OptionalBoolean;
  pathway_stair_free: OptionalBoolean;
  category: SurveyCategory | '';
  name: string;
  description: string;
  building_name: string;
  floor_label: string;
  room_number: string;
  latitude: string;
  longitude: string;
}

const INITIAL_FORM: SurveyForm = {
  workflow: 'map',
  submission_type: 'new',
  feature_type: 'place',
  campus_id: '',
  target_feature_id: '',
  target_building_id: '',
  target_floor_id: '',
  node_type: '',
  pathway_start_node_id: '',
  pathway_end_node_id: '',
  pathway_traversal_type: '',
  pathway_accessible: '',
  pathway_covered: '',
  pathway_indoor: '',
  pathway_stair_free: '',
  category: '',
  name: '',
  description: '',
  building_name: '',
  floor_label: '',
  room_number: '',
  latitude: '',
  longitude: '',
};

const CATEGORIES: { value: SurveyCategory; label: string }[] = [
  { value: 'building', label: 'Building' },
  { value: 'classroom', label: 'Classroom' },
  { value: 'laboratory', label: 'Laboratory' },
  { value: 'library', label: 'Library' },
  { value: 'study_area', label: 'Study area' },
  { value: 'toilet', label: 'Toilet / Restroom' },
  { value: 'cafeteria', label: 'Cafeteria' },
  { value: 'office', label: 'Office' },
  { value: 'parking', label: 'Parking' },
  { value: 'transport', label: 'Transport' },
  { value: 'accessibility', label: 'Accessibility' },
  { value: 'other', label: 'Other' },
];

const FEATURE_TYPES: { value: SurveyFeatureType; label: string }[] = [
  { value: 'building', label: 'Building' },
  { value: 'place', label: 'Place' },
  { value: 'room', label: 'Room' },
  { value: 'facility', label: 'Facility' },
  { value: 'entrance', label: 'Entrance' },
  { value: 'navigation_node', label: 'Navigation node' },
  { value: 'pathway', label: 'Pathway' },
];

const NODE_TYPES: { value: NavigationNodeType; label: string }[] = [
  { value: 'entrance', label: 'Entrance' },
  { value: 'junction', label: 'Junction' },
  { value: 'doorway', label: 'Doorway' },
  { value: 'access_point', label: 'Access point' },
];

const TRAVERSAL_TYPES: { value: PathwayTraversalType; label: string }[] = [
  { value: 'walkway', label: 'Walkway' },
  { value: 'stairs', label: 'Stairs' },
  { value: 'ramp', label: 'Ramp' },
  { value: 'corridor', label: 'Corridor' },
  { value: 'road', label: 'Road' },
  { value: 'other', label: 'Other' },
];

const STATUS_STYLES: Record<ReviewStatus, string> = {
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  rejected: 'bg-red-50 text-red-700 ring-red-200',
  revision_requested: 'bg-blue-50 text-blue-700 ring-blue-200',
};

const STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  revision_requested: 'Revision requested',
};

function getErrorMessage(data: unknown, fallback: string): string {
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

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  return date.toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatCategory(value: SurveyCategory): string {
  return CATEGORIES.find((item) => item.value === value)?.label ?? value;
}

function formatFeatureType(value: SurveyFeatureType): string {
  return FEATURE_TYPES.find((item) => item.value === value)?.label ?? value;
}

function isCoordinate(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): latitude is number {
  return (
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude)
  );
}

function readGeometryCoordinates(value: unknown): Coordinate[] {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('type' in value) ||
    !('coordinates' in value)
  ) {
    return [];
  }

  const geometry = value as {
    type: string;
    coordinates: unknown;
  };

  let rawPoints: unknown[] = [];

  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates;
    if (Array.isArray(rings) && Array.isArray(rings[0])) {
      rawPoints = rings[0];
    }
  } else if (geometry.type === 'MultiPolygon') {
    const polygons = geometry.coordinates;
    if (
      Array.isArray(polygons) &&
      Array.isArray(polygons[0]) &&
      Array.isArray(polygons[0][0])
    ) {
      rawPoints = polygons[0][0];
    }
  } else if (geometry.type === 'LineString') {
    if (Array.isArray(geometry.coordinates)) {
      rawPoints = geometry.coordinates;
    }
  } else if (geometry.type === 'Point') {
    if (Array.isArray(geometry.coordinates)) {
      rawPoints = [geometry.coordinates];
    }
  }

  const points = rawPoints.flatMap((item): Coordinate[] => {
    if (
      !Array.isArray(item) ||
      typeof item[0] !== 'number' ||
      typeof item[1] !== 'number' ||
      !Number.isFinite(item[0]) ||
      !Number.isFinite(item[1])
    ) {
      return [];
    }

    return [{ lat: item[1], lng: item[0] }];
  });

  if (
    geometry.type === 'Polygon' &&
    points.length > 1 &&
    points[0].lat === points[points.length - 1].lat &&
    points[0].lng === points[points.length - 1].lng
  ) {
    points.pop();
  }

  return points;
}

/**
 * Captures clicks on the Leaflet map and returns coordinates
 * in the same { lat, lng } format used by the survey form.
 */
const SurveyMapClickHandler: React.FC<{
  onMapClick: (point: Coordinate) => void;
}> = ({ onMapClick }) => {
  useMapEvents({
    click(event) {
      onMapClick({
        lat: event.latlng.lat,
        lng: event.latlng.lng,
      });
    },
  });

  return null;
};

export const SurveyView: React.FC<SurveyViewProps> = ({
  authToken,
  onShowToast,
  campuses,
  selectedCampusId,
  onSelectCampus,
  mapData,
  isLoadingCampuses,
  campusError,
}) => {
  const [form, setForm] = useState<SurveyForm>(INITIAL_FORM);
  const [geometryPoints, setGeometryPoints] = useState<Coordinate[]>([]);
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const [submissions, setSubmissions] = useState<SurveySubmission[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');

  const activeMapData =
    form.campus_id && mapData?.campus.id === form.campus_id
      ? mapData
      : null;

  useEffect(() => {
    if (selectedCampusId) {
      setForm((current) => ({
        ...current,
        campus_id: current.campus_id || selectedCampusId,
      }));
    }
  }, [selectedCampusId]);

  const loadSubmissions = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');

    try {
      const response = await fetch(`${API_URL}/survey/submissions`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`,
          Accept: 'application/json',
        },
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Could not load your survey submissions.'),
        );
      }

      if (!data || !Array.isArray(data.items)) {
        throw new Error(
          'The server returned an unexpected submissions response.',
        );
      }

      setSubmissions(data.items as SurveySubmission[]);
    } catch (error) {
      const message =
        error instanceof TypeError
          ? 'Unable to reach the survey API. Check that the backend is running.'
          : error instanceof Error
            ? error.message
            : 'Could not load your submissions.';

      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  const updateField = <K extends keyof SurveyForm,>(
    field: K,
    value: SurveyForm[K],
  ) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const clearGeometry = () => {
    setGeometryPoints([]);
    setManualLatitude('');
    setManualLongitude('');
  };

  const handleAddManualCoordinate = () => {
    const latitudeText = manualLatitude.trim();
    const longitudeText = manualLongitude.trim();

    if (!latitudeText || !longitudeText) {
      onShowToast('Please enter both latitude and longitude.');
      return;
    }

    const latitude = Number(latitudeText);
    const longitude = Number(longitudeText);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      onShowToast('Please enter valid latitude and longitude values.');
      return;
    }

    setGeometryPoints((current) => [
      ...current,
      { lat: latitude, lng: longitude },
    ]);

    setManualLatitude('');
    setManualLongitude('');

    onShowToast('Coordinate added to building outline.');
  };

  const handleSetManualPointCoordinate = () => {
    const latitudeText = manualLatitude.trim();
    const longitudeText = manualLongitude.trim();

    if (!latitudeText || !longitudeText) {
      onShowToast('Please enter both latitude and longitude.');
      return;
    }

    const latitude = Number(latitudeText);
    const longitude = Number(longitudeText);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      onShowToast('Please enter valid latitude and longitude values.');
      return;
    }

    setGeometryPoints([{ lat: latitude, lng: longitude }]);
    onShowToast('Location marker updated on the map.');
  };

  const campusBuildings = activeMapData?.buildings ?? [];

  const campusFloors = (activeMapData?.floors ?? []).filter(
    (floor) => floor.building_id === form.target_building_id,
  );

  const navigationNodes = (activeMapData?.route_nodes ?? []).filter(
    (node) => isCoordinate(node.latitude, node.longitude),
  );

  const nodeLabel = useCallback(
    (node: CampusRouteNodeRecord) => {
      const building = campusBuildings.find(
        (item) => item.id === node.building_id,
      );

      const place = activeMapData?.places.find(
        (item) => item.id === node.place_id,
      );

      return [
        node.node_type,
        place?.name,
        building?.name,
        node.id.slice(0, 8),
      ]
        .filter(Boolean)
        .join(' · ');
    },
    [activeMapData, campusBuildings],
  );

  const pathwayStart = navigationNodes.find(
    (node) => node.id === form.pathway_start_node_id,
  );

  const pathwayEnd = navigationNodes.find(
    (node) => node.id === form.pathway_end_node_id,
  );

  const mapPath = useMemo<Coordinate[]>(() => {
    if (form.feature_type === 'pathway') {
      return [
        ...(pathwayStart
          ? [{
              lat: pathwayStart.latitude as number,
              lng: pathwayStart.longitude as number,
            }]
          : []),
        ...geometryPoints,
        ...(pathwayEnd
          ? [{
              lat: pathwayEnd.latitude as number,
              lng: pathwayEnd.longitude as number,
            }]
          : []),
      ];
    }

    return geometryPoints;
  }, [form.feature_type, geometryPoints, pathwayEnd, pathwayStart]);

  const mapCenter = useMemo<Coordinate | null>(() => {
    const campus = activeMapData?.campus;

    if (isCoordinate(campus?.latitude, campus?.longitude)) {
      return {
        lat: campus.latitude,
        lng: campus.longitude as number,
      };
    }

    const locatedRecord = [
      ...(activeMapData?.buildings ?? []),
      ...(activeMapData?.places ?? []),
      ...(activeMapData?.route_nodes ?? []),
    ].find((record) =>
      isCoordinate(record.latitude, record.longitude),
    );

    return locatedRecord
      ? {
          lat: locatedRecord.latitude as number,
          lng: locatedRecord.longitude as number,
        }
      : null;
  }, [activeMapData]);

  const correctionTargets = useMemo(() => {
    if (!activeMapData) return [];

    if (form.feature_type === 'building') {
      return activeMapData.buildings.map((building) => ({
        id: building.id,
        label: building.name,
      }));
    }

    if (form.feature_type === 'navigation_node') {
      return activeMapData.route_nodes.map((node) => ({
        id: node.id,
        label: nodeLabel(node),
      }));
    }

    if (form.feature_type === 'pathway') {
      return activeMapData.pathways.map((pathway) => ({
        id: pathway.id,
        label: `${pathway.from_node_id.slice(0, 8)} → ${pathway.to_node_id.slice(0, 8)}`,
      }));
    }

    return activeMapData.places.map((place) => ({
      id: place.id,
      label: place.name,
    }));
  }, [activeMapData, form.feature_type, nodeLabel]);

  const handleCampusChange = (campusId: string) => {
    setForm((current) => ({
      ...current,
      campus_id: campusId,
    }));

    clearGeometry();
    onSelectCampus(campusId);
  };

  const handleFeatureTypeChange = (featureType: SurveyFeatureType) => {
    setForm((current) => ({
      ...current,
      feature_type: featureType,
      target_feature_id: '',
      node_type: '',
      pathway_start_node_id: '',
      pathway_end_node_id: '',
    }));

    clearGeometry();
  };

  const handleCorrectionTargetChange = (targetId: string) => {
    if (!activeMapData || !targetId) {
      updateField('target_feature_id', targetId);
      clearGeometry();
      return;
    }

    if (form.feature_type === 'building') {
      const building = activeMapData.buildings.find(
        (item) => item.id === targetId,
      );

      if (!building) return;

      setForm((current) => ({
        ...current,
        target_feature_id: targetId,
        name: building.name,
        description: building.description ?? '',
        building_name: building.name,
        category: 'building' as SurveyCategory,
      }));

      setGeometryPoints(readGeometryCoordinates(building.footprint));
      return;
    }

    if (form.feature_type === 'navigation_node') {
      const node = activeMapData.route_nodes.find(
        (item) => item.id === targetId,
      );

      if (!node) return;

      setForm((current) => ({
        ...current,
        target_feature_id: targetId,
        node_type: node.node_type as NavigationNodeType,
        name: nodeLabel(node),
      }));

      const savedPoint = readGeometryCoordinates(node.geometry);

      setGeometryPoints(
        savedPoint.length > 0
          ? [savedPoint[0]]
          : isCoordinate(node.latitude, node.longitude)
            ? [{ lat: node.latitude, lng: node.longitude as number }]
            : [],
      );
      return;
    }

    if (form.feature_type === 'pathway') {
      const pathway = activeMapData.pathways.find(
        (item) => item.id === targetId,
      );

      if (!pathway) return;

      setForm((current) => ({
        ...current,
        target_feature_id: targetId,
        pathway_start_node_id: pathway.from_node_id,
        pathway_end_node_id: pathway.to_node_id,
        pathway_traversal_type:
          pathway.traversal_type as PathwayTraversalType,
        pathway_accessible: pathway.accessible,
        pathway_covered: pathway.covered,
        pathway_indoor: pathway.indoor,
        pathway_stair_free: pathway.stair_free,
      }));

      const savedPath = readGeometryCoordinates(pathway.geometry);
      const first = savedPath[0];
      const last = savedPath[savedPath.length - 1];

      const startNode = activeMapData.route_nodes.find(
        (node) => node.id === pathway.from_node_id,
      );
      const endNode = activeMapData.route_nodes.find(
        (node) => node.id === pathway.to_node_id,
      );

      const hasMatchingEndpoints =
        savedPath.length >= 2 &&
        isCoordinate(startNode?.latitude, startNode?.longitude) &&
        isCoordinate(endNode?.latitude, endNode?.longitude) &&
        first.lat === startNode.latitude &&
        first.lng === startNode.longitude &&
        last.lat === endNode.latitude &&
        last.lng === endNode.longitude;

      setGeometryPoints(
        hasMatchingEndpoints ? savedPath.slice(1, -1) : savedPath,
      );
      return;
    }

    const place = activeMapData.places.find(
      (item) => item.id === targetId,
    );

    if (!place) return;

    setForm((current) => ({
      ...current,
      target_feature_id: targetId,
      name: place.name,
      description: place.description ?? '',
      category: place.category as SurveyCategory,
      target_building_id: place.building_id ?? '',
      target_floor_id: place.floor_id ?? '',
    }));

    setGeometryPoints(
      isCoordinate(place.latitude, place.longitude)
        ? [{ lat: place.latitude, lng: place.longitude as number }]
        : [],
    );
  };

  const handleMapClick = useCallback(
    (point: Coordinate) => {
      if (form.feature_type === 'pathway') {
        if (pathwayStart && pathwayEnd) {
          setGeometryPoints((current) => [...current, point]);
        }
        return;
      }

      if (form.feature_type === 'building') {
        setGeometryPoints((current) => [...current, point]);
        return;
      }

      setGeometryPoints([point]);
    },
    [form.feature_type, pathwayStart, pathwayEnd],
  );

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!form.category) {
      onShowToast('Please select a campus location category.');
      return;
    }

    if (form.name.trim().length < 2) {
      onShowToast('Please enter a location name with at least 2 characters.');
      return;
    }

    let payload: Record<string, unknown>;

    if (form.workflow === 'legacy') {
      const latitude = Number(form.latitude);
      const longitude = Number(form.longitude);

      if (
        form.latitude.trim() === '' ||
        form.longitude.trim() === '' ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        onShowToast('Please enter valid latitude and longitude coordinates.');
        return;
      }

      payload = {
        submission_type: form.submission_type,
        category: form.category,
        name: form.name.trim(),
        description: form.description.trim() || null,
        building_name: form.building_name.trim() || null,
        floor_label: form.floor_label.trim() || null,
        room_number: form.room_number.trim() || null,
        latitude,
        longitude,
      };
    } else {
      if (!form.campus_id || !activeMapData) {
        onShowToast('Select an active campus and wait for its map data to load.');
        return;
      }

      if (
        form.submission_type === 'correction' &&
        !correctionTargets.some(
          (target) => target.id === form.target_feature_id,
        )
      ) {
        onShowToast('Select an active campus record to correct.');
        return;
      }

      if (
        form.feature_type === 'navigation_node' &&
        !form.node_type
      ) {
        onShowToast('Select a navigation node type.');
        return;
      }

      if (
        form.feature_type === 'room' &&
        !form.target_building_id
      ) {
        onShowToast('Select the building that contains this room.');
        return;
      }

      let geometry: Record<string, unknown>;

      if (form.feature_type === 'pathway') {
        if (
          !pathwayStart ||
          !pathwayEnd ||
          pathwayStart.id === pathwayEnd.id
        ) {
          onShowToast('Select two different active navigation nodes for the pathway.');
          return;
        }

        if (
          !form.pathway_traversal_type ||
          form.pathway_accessible === '' ||
          form.pathway_covered === '' ||
          form.pathway_indoor === '' ||
          form.pathway_stair_free === ''
        ) {
          onShowToast('Complete the pathway type and all four pathway properties.');
          return;
        }

        geometry = {
          type: 'LineString',
          coordinates: mapPath.map(({ lat, lng }) => [lng, lat]),
        };
      } else if (form.feature_type === 'building') {
        if (geometryPoints.length < 3) {
          onShowToast('Add at least three building boundary points using the map or manual coordinates.');
          return;
        }

        const ring = [...geometryPoints, geometryPoints[0]].map(
          ({ lat, lng }) => [lng, lat],
        );

        geometry = {
          type: 'Polygon',
          coordinates: [ring],
        };
      } else {
        const point = geometryPoints[0];

        if (!point) {
          onShowToast('Select the feature location on the map.');
          return;
        }

        geometry = {
          type: 'Point',
          coordinates: [point.lng, point.lat],
        };
      }

      payload = {
        submission_type: form.submission_type,
        category: form.category,
        name: form.name.trim(),
        description: form.description.trim() || null,
        campus_id: form.campus_id,
        feature_type: form.feature_type,
        geometry,
        target_building_id: form.target_building_id || null,
        target_floor_id: form.target_floor_id || null,
        target_feature_type:
          form.submission_type === 'correction'
            ? form.feature_type
            : null,
        target_feature_id:
          form.submission_type === 'correction'
            ? form.target_feature_id
            : null,
        node_type: form.node_type || null,
        pathway_start_node_id: form.pathway_start_node_id || null,
        pathway_end_node_id: form.pathway_end_node_id || null,
        pathway_traversal_type: form.pathway_traversal_type || null,
        pathway_accessible:
          form.pathway_accessible === ''
            ? null
            : form.pathway_accessible,
        pathway_covered:
          form.pathway_covered === ''
            ? null
            : form.pathway_covered,
        pathway_indoor:
          form.pathway_indoor === ''
            ? null
            : form.pathway_indoor,
        pathway_stair_free:
          form.pathway_stair_free === ''
            ? null
            : form.pathway_stair_free,
      };
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/survey/submissions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Could not submit this campus location.'),
        );
      }

      setForm({
        ...INITIAL_FORM,
        workflow: form.workflow,
        campus_id: form.campus_id,
      });

      clearGeometry();

      onShowToast('Your campus survey has been submitted for review.');

      await loadSubmissions();
    } catch (error) {
      onShowToast(
        error instanceof TypeError
          ? 'Unable to reach the survey API. Please try again.'
          : error instanceof Error
            ? error.message
            : 'Could not submit your survey.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const pendingCount = submissions.filter(
    (item) => item.status === 'pending',
  ).length;

  const approvedCount = submissions.filter(
    (item) => item.status === 'approved',
  ).length;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-blue-950 via-blue-900 to-blue-700 p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-100">
              <span className="material-symbols-outlined text-sm">
                travel_explore
              </span>
              Campus contribution workspace
            </div>

            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Survey Studio
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
              Help improve SR University Campus Companion by reporting
              buildings, facilities, rooms and location corrections.
            </p>
          </div>

          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
            <span className="material-symbols-outlined text-4xl">
              location_on
            </span>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Total submissions
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {submissions.length}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            Awaiting review
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-800">
            {pendingCount}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Approved
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-800">
            {approvedCount}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              New contribution
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Submit campus information
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Provide accurate details. Every submission is checked by an
              administrator before it can be published.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Submission workflow
              </span>
              <select
                value={form.workflow}
                onChange={(event) => {
                  updateField('workflow', event.target.value as SurveyWorkflow);
                  clearGeometry();
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="map">Map feature survey</option>
                <option value="legacy">Legacy coordinate survey</option>
              </select>
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Submission type
                </span>
                <select
                  value={form.submission_type}
                  onChange={(event) =>
                    updateField(
                      'submission_type',
                      event.target.value as SubmissionType,
                    )
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="new">New campus location</option>
                  <option value="correction">
                    Correction to existing information
                  </option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Category *
                </span>
                <select
                  required
                  value={form.category}
                  onChange={(event) =>
                    updateField(
                      'category',
                      event.target.value as SurveyCategory | '',
                    )
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Select category</option>
                  {CATEGORIES.map((category) => (
                    <option key={category.value} value={category.value}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {form.workflow === 'map' && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Map feature *
                    </span>
                    <select
                      required
                      value={form.feature_type}
                      onChange={(event) =>
                        handleFeatureTypeChange(
                          event.target.value as SurveyFeatureType,
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      {FEATURE_TYPES.map((feature) => (
                        <option key={feature.value} value={feature.value}>
                          {feature.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Campus *
                    </span>
                    <select
                      required
                      value={form.campus_id}
                      onChange={(event) =>
                        handleCampusChange(event.target.value)
                      }
                      disabled={isLoadingCampuses || campuses.length === 0}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                    >
                      <option value="">
                        {isLoadingCampuses
                          ? 'Loading campuses...'
                          : 'Select an active campus'}
                      </option>
                      {campuses.map((campus) => (
                        <option key={campus.id} value={campus.id}>
                          {campus.name}
                        </option>
                      ))}
                    </select>
                    {campusError && (
                      <span className="mt-1 block text-xs text-red-600">
                        {campusError}
                      </span>
                    )}
                  </label>
                </div>

                {form.submission_type === 'correction' && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Existing campus record to correct *
                    </span>
                    <select
                      required
                      value={form.target_feature_id}
                      onChange={(event) =>
                        handleCorrectionTargetChange(event.target.value)
                      }
                      disabled={!activeMapData || correctionTargets.length === 0}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                    >
                      <option value="">
                        {correctionTargets.length
                          ? 'Select the existing record'
                          : 'No matching active records are available'}
                      </option>
                      {correctionTargets.map((target) => (
                        <option key={target.id} value={target.id}>
                          {target.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Location name *
              </span>
              <input
                required
                minLength={2}
                maxLength={200}
                value={form.name}
                onChange={(event) => updateField('name', event.target.value)}
                placeholder="e.g. Computer Science Laboratory"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Description
              </span>
              <textarea
                rows={3}
                maxLength={3000}
                value={form.description}
                onChange={(event) =>
                  updateField('description', event.target.value)
                }
                placeholder="Describe the location, facilities or correction..."
                className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <span className="mt-1 block text-right text-[11px] text-slate-400">
                {form.description.length}/3000
              </span>
            </label>

            {form.workflow === 'legacy' ? (
              <>
                <div className="border-t border-slate-100 pt-5">
                  <h3 className="mb-3 text-sm font-bold text-slate-800">
                    Building and room details
                  </h3>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Building
                      </span>
                      <input
                        maxLength={200}
                        value={form.building_name}
                        onChange={(event) =>
                          updateField('building_name', event.target.value)
                        }
                        placeholder="Building name"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Floor
                      </span>
                      <input
                        maxLength={100}
                        value={form.floor_label}
                        onChange={(event) =>
                          updateField('floor_label', event.target.value)
                        }
                        placeholder="e.g. Level 2"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Room number
                      </span>
                      <input
                        maxLength={50}
                        value={form.room_number}
                        onChange={(event) =>
                          updateField('room_number', event.target.value)
                        }
                        placeholder="e.g. 204"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5">
                  <div className="mb-3">
                    <h3 className="text-sm font-bold text-slate-800">
                      Geographic coordinates
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Coordinates are required. You can obtain them from a map
                      location's details.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Latitude *
                      </span>
                      <input
                        required
                        type="number"
                        step="any"
                        min="-90"
                        max="90"
                        value={form.latitude}
                        onChange={(event) =>
                          updateField('latitude', event.target.value)
                        }
                        placeholder="e.g. 17.5449"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Longitude *
                      </span>
                      <input
                        required
                        type="number"
                        step="any"
                        min="-180"
                        max="180"
                        value={form.longitude}
                        onChange={(event) =>
                          updateField('longitude', event.target.value)
                        }
                        placeholder="e.g. 79.5941"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>
                  </div>
                </div>
              </>
            ) : (
              <>
                {(form.feature_type === 'room' ||
                  form.feature_type === 'facility' ||
                  form.feature_type === 'place' ||
                  form.feature_type === 'entrance' ||
                  form.feature_type === 'navigation_node') && (
                  <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Associated building
                        {form.feature_type === 'room' ? ' *' : ''}
                      </span>
                      <select
                        required={form.feature_type === 'room'}
                        value={form.target_building_id}
                        onChange={(event) => {
                          updateField('target_building_id', event.target.value);
                          updateField('target_floor_id', '');
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      >
                        <option value="">No building association</option>
                        {campusBuildings.map((building) => (
                          <option key={building.id} value={building.id}>
                            {building.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Associated floor
                      </span>
                      <select
                        value={form.target_floor_id}
                        onChange={(event) =>
                          updateField('target_floor_id', event.target.value)
                        }
                        disabled={!form.target_building_id}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                      >
                        <option value="">No floor association</option>
                        {campusFloors.map((floor) => (
                          <option key={floor.id} value={floor.id}>
                            {floor.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {form.feature_type === 'navigation_node' && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Navigation node type *
                    </span>
                    <select
                      required
                      value={form.node_type}
                      onChange={(event) =>
                        updateField(
                          'node_type',
                          event.target.value as NavigationNodeType | '',
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      <option value="">Select node type</option>
                      {NODE_TYPES.map((nodeType) => (
                        <option key={nodeType.value} value={nodeType.value}>
                          {nodeType.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {form.feature_type === 'pathway' && (
                  <div className="space-y-4 rounded-xl border border-slate-200 p-4">
                    <p className="text-xs leading-5 text-slate-600">
                      Path direction follows the selected order: start node → end node.
                      The saved LineString is anchored to those nodes.
                    </p>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {([
                        ['pathway_start_node_id', 'Starting navigation node'],
                        ['pathway_end_node_id', 'Ending navigation node'],
                      ] as const).map(([field, label]) => (
                        <label key={field} className="block">
                          <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                            {label} *
                          </span>
                          <select
                            required
                            value={form[field]}
                            onChange={(event) => {
                              updateField(field, event.target.value);
                              setGeometryPoints([]);
                            }}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                          >
                            <option value="">Select an approved node</option>
                            {navigationNodes.map((node) => (
                              <option key={node.id} value={node.id}>
                                {nodeLabel(node)}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>

                    {navigationNodes.length === 0 && (
                      <p className="text-xs text-amber-700">
                        No approved, located navigation nodes are available for this campus.
                        A pathway requires two existing nodes.
                      </p>
                    )}

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Traversal type *
                      </span>
                      <select
                        required
                        value={form.pathway_traversal_type}
                        onChange={(event) =>
                          updateField(
                            'pathway_traversal_type',
                            event.target.value as PathwayTraversalType | '',
                          )
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      >
                        <option value="">Select traversal type</option>
                        {TRAVERSAL_TYPES.map((type) => (
                          <option key={type.value} value={type.value}>
                            {type.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {([
                        ['pathway_accessible', 'Accessible'],
                        ['pathway_covered', 'Covered'],
                        ['pathway_indoor', 'Indoor'],
                        ['pathway_stair_free', 'Stair-free'],
                      ] as const).map(([field, label]) => (
                        <label key={field} className="block">
                          <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                            {label} *
                          </span>
                          <select
                            required
                            value={
                              form[field] === ''
                                ? ''
                                : String(form[field])
                            }
                            onChange={(event) =>
                              updateField(
                                field,
                                event.target.value === ''
                                  ? ''
                                  : event.target.value === 'true',
                              )
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                          >
                            <option value="">Select</option>
                            <option value="true">Yes</option>
                            <option value="false">No</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-5">
                  <div className="mb-3">
                    <h3 className="text-sm font-bold text-slate-800">
                      Map geometry *
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {form.feature_type === 'pathway'
                        ? 'Click the map to add intermediate points between the selected start and end nodes.'
                        : form.feature_type === 'building'
                          ? 'Click at least three points around the building footprint, or enter coordinates manually below.'
                          : 'Click the map to place the feature or navigation node.'}
                    </p>
                  </div>

                  {!form.campus_id ? (
                    <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                      Select a campus to load its map.
                    </p>
                  ) : !activeMapData ? (
                    <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                      {campusError || 'Loading the selected campus map...'}
                    </p>
                  ) : !mapCenter ? (
                    <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                      This campus has no approved geographic coordinates to center the map.
                      Map capture is unavailable until real campus map coordinates are added.
                    </p>
                  ) : (
                    <>
                      <div className="isolate h-72 overflow-hidden rounded-xl border border-slate-200">
                        <MapContainer
                          key={form.campus_id}
                          center={[mapCenter.lat, mapCenter.lng]}
                          zoom={18}
                          scrollWheelZoom
                          className="h-full w-full"
                        >
                          <TileLayer
                            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                          />

                          <SurveyMapClickHandler
                            onMapClick={handleMapClick}
                          />

                          {navigationNodes.map((node) => (
                            <CircleMarker
                              key={node.id}
                              center={[
                                node.latitude as number,
                                node.longitude as number,
                              ]}
                              radius={6}
                              pathOptions={{
                                color: '#ffffff',
                                weight: 2,
                                fillColor: '#475569',
                                fillOpacity: 1,
                              }}
                            >
                              <Popup>{nodeLabel(node)}</Popup>
                            </CircleMarker>
                          ))}

                          {geometryPoints.map((point, index) => (
                            <CircleMarker
                              key={`${point.lat}-${point.lng}-${index}`}
                              center={[point.lat, point.lng]}
                              radius={7}
                              pathOptions={{
                                color: '#ffffff',
                                weight: 2,
                                fillColor: '#2563eb',
                                fillOpacity: 1,
                              }}
                            >
                              <Popup>
                                Selected geometry point {index + 1}
                              </Popup>
                            </CircleMarker>
                          ))}

                          {pathwayStart && (
                            <CircleMarker
                              center={[
                                pathwayStart.latitude as number,
                                pathwayStart.longitude as number,
                              ]}
                              radius={9}
                              pathOptions={{
                                color: '#ffffff',
                                weight: 2,
                                fillColor: '#16a34a',
                                fillOpacity: 1,
                              }}
                            >
                              <Popup>
                                Start: {nodeLabel(pathwayStart)}
                              </Popup>
                            </CircleMarker>
                          )}

                          {pathwayEnd && (
                            <CircleMarker
                              center={[
                                pathwayEnd.latitude as number,
                                pathwayEnd.longitude as number,
                              ]}
                              radius={9}
                              pathOptions={{
                                color: '#ffffff',
                                weight: 2,
                                fillColor: '#dc2626',
                                fillOpacity: 1,
                              }}
                            >
                              <Popup>
                                End: {nodeLabel(pathwayEnd)}
                              </Popup>
                            </CircleMarker>
                          )}

                          {form.feature_type === 'building' &&
                            mapPath.length >= 3 && (
                              <Polygon
                                positions={mapPath.map(
                                  (point): [number, number] => [
                                    point.lat,
                                    point.lng,
                                  ],
                                )}
                                pathOptions={{
                                  color: '#1d4ed8',
                                  weight: 3,
                                  fillColor: '#3b82f6',
                                  fillOpacity: 0.2,
                                }}
                              />
                            )}

                          {form.feature_type === 'pathway' &&
                            mapPath.length >= 2 && (
                              <Polyline
                                positions={mapPath.map(
                                  (point): [number, number] => [
                                    point.lat,
                                    point.lng,
                                  ],
                                )}
                                pathOptions={{
                                  color: '#1d4ed8',
                                  weight: 4,
                                  opacity: 0.9,
                                }}
                              />
                            )}
                        </MapContainer>
                      </div>

                      <div className="mt-3 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                            <span className="material-symbols-outlined">
                              {form.feature_type === 'pathway'
                                ? 'route'
                                : form.feature_type === 'building'
                                  ? 'domain'
                                  : 'location_on'}
                            </span>
                          </div>

                          <div>
                            <p className="text-sm font-bold text-slate-800">
                              {form.feature_type === 'pathway'
                                ? 'Pathway drawing'
                                : form.feature_type === 'building'
                                  ? 'Building outline'
                                  : 'Location marker'}
                            </p>

                            <p className="text-xs text-slate-500">
                              {form.feature_type === 'pathway'
                                ? `${geometryPoints.length} intermediate point(s) selected`
                                : form.feature_type === 'building'
                                  ? `${geometryPoints.length} boundary point(s) selected`
                                  : geometryPoints.length > 0
                                    ? 'Location selected successfully'
                                    : 'Click the map to select a location'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-lg px-3 py-2 text-xs font-bold ${
                              geometryPoints.length > 0
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {geometryPoints.length > 0
                              ? 'Selection started'
                              : 'Not selected'}
                          </span>

                          <button
                            type="button"
                            onClick={clearGeometry}
                            disabled={
                              geometryPoints.length === 0 &&
                              manualLatitude === '' &&
                              manualLongitude === ''
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <span className="material-symbols-outlined text-base">
                              delete_sweep
                            </span>
                            Clear points
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {form.feature_type === 'building' && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
                    <div className="mb-4">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-xl text-blue-700">
                          edit_location_alt
                        </span>
                        <h3 className="text-sm font-bold text-slate-800">
                          Enter building coordinates manually
                        </h3>
                      </div>

                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        Enter the latitude and longitude of each building
                        corner. You can combine manually entered coordinates
                        with points selected directly on the map.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Latitude
                        </span>
                        <input
                          type="number"
                          step="any"
                          min="-90"
                          max="90"
                          value={manualLatitude}
                          onChange={(event) =>
                            setManualLatitude(event.target.value)
                          }
                          placeholder="e.g. 18.0884"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Longitude
                        </span>
                        <input
                          type="number"
                          step="any"
                          min="-180"
                          max="180"
                          value={manualLongitude}
                          onChange={(event) =>
                            setManualLongitude(event.target.value)
                          }
                          placeholder="e.g. 79.4685"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddManualCoordinate}
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800"
                    >
                      <span className="material-symbols-outlined text-lg">
                        add_location_alt
                      </span>
                      Add coordinate to building outline
                    </button>

                    <div className="mt-5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-700">
                          Building boundary points
                        </p>
                        <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-800">
                          {geometryPoints.length} points
                        </span>
                      </div>

                      {geometryPoints.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-xs text-slate-500">
                          No coordinates added yet. Click the map or enter
                          coordinates above.
                        </p>
                      ) : (
                        <div className="max-h-56 space-y-2 overflow-y-auto">
                          {geometryPoints.map((point, index) => (
                            <div
                              key={index}
                              className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[1fr_1fr_auto]"
                            >
                              <label className="block">
                                <span className="mb-1 block text-xs font-bold text-slate-700">
                                  Point {index + 1} · Latitude
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  min="-90"
                                  max="90"
                                  value={point.lat}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    if (value.trim() === '') return;

                                    const latitude = Number(value);
                                    if (
                                      !Number.isFinite(latitude) ||
                                      latitude < -90 ||
                                      latitude > 90
                                    ) return;

                                    setGeometryPoints((current) =>
                                      current.map((item, pointIndex) =>
                                        pointIndex === index
                                          ? { ...item, lat: latitude }
                                          : item,
                                      ),
                                    );
                                  }}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                />
                              </label>

                              <label className="block">
                                <span className="mb-1 block text-xs font-bold text-slate-700">
                                  Point {index + 1} · Longitude
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  min="-180"
                                  max="180"
                                  value={point.lng}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    if (value.trim() === '') return;

                                    const longitude = Number(value);
                                    if (
                                      !Number.isFinite(longitude) ||
                                      longitude < -180 ||
                                      longitude > 180
                                    ) return;

                                    setGeometryPoints((current) =>
                                      current.map((item, pointIndex) =>
                                        pointIndex === index
                                          ? { ...item, lng: longitude }
                                          : item,
                                      ),
                                    );
                                  }}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                />
                              </label>

                              <div className="flex items-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setGeometryPoints((current) =>
                                      current.filter(
                                        (_, pointIndex) =>
                                          pointIndex !== index,
                                      ),
                                    )
                                  }
                                  aria-label={`Remove point ${index + 1}`}
                                  title={`Remove point ${index + 1}`}
                                  className="rounded-lg p-2 text-red-600 transition hover:bg-red-50"
                                >
                                  <span className="material-symbols-outlined text-lg">
                                    delete
                                  </span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <p className="mt-3 text-xs leading-5 text-slate-500">
                        At least three boundary points are required. The final
                        point automatically connects to the first to close the
                        building footprint.
                      </p>
                    </div>
                  </div>
                )}

                {form.feature_type !== 'building' &&
                  form.feature_type !== 'pathway' && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
                      <div className="mb-4">
                        <h3 className="text-sm font-bold text-slate-800">
                          Set location coordinates manually
                        </h3>
                        <p className="mt-1 text-xs leading-5 text-slate-600">
                          Enter the latitude and longitude to place or update
                          this location marker. You can also click directly on
                          the map.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Latitude
                          </span>
                          <input
                            type="number"
                            step="any"
                            min="-90"
                            max="90"
                            value={manualLatitude}
                            onChange={(event) =>
                              setManualLatitude(event.target.value)
                            }
                            placeholder="e.g. 18.0884"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                          />
                        </label>

                        <label className="block">
                          <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Longitude
                          </span>
                          <input
                            type="number"
                            step="any"
                            min="-180"
                            max="180"
                            value={manualLongitude}
                            onChange={(event) =>
                              setManualLongitude(event.target.value)
                            }
                            placeholder="e.g. 79.4685"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                          />
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={handleSetManualPointCoordinate}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800"
                      >
                        <span className="material-symbols-outlined text-lg">
                          add_location_alt
                        </span>
                        Place marker on map
                      </button>

                      {geometryPoints.length > 0 && (
                        <p className="mt-3 rounded-lg border border-blue-100 bg-white p-3 text-xs text-slate-600">
                          Current marker: {geometryPoints[0].lat.toFixed(7)},
                          {' '}{geometryPoints[0].lng.toFixed(7)}
                        </p>
                      )}
                    </div>
                  )}
              </>
            )}

            <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined mt-0.5 text-lg text-blue-700">
                  info
                </span>
                <p className="text-xs leading-5 text-blue-800">
                  Your submission remains pending until an administrator reviews it.
                  Approved map submissions are published to the campus records.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-800 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-lg">
                {isSubmitting ? 'hourglass_top' : 'send'}
              </span>
              {isSubmitting
                ? 'Submitting contribution...'
                : 'Submit for review'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Your activity
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                Submission history
              </h2>
            </div>

            <button
              type="button"
              onClick={() => void loadSubmissions()}
              disabled={isLoading}
              aria-label="Refresh submissions"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-lg">
                refresh
              </span>
            </button>
          </div>

          {isLoading ? (
            <div className="flex min-h-48 flex-col items-center justify-center text-center">
              <span className="material-symbols-outlined animate-spin text-3xl text-blue-700">
                progress_activity
              </span>
              <p className="mt-3 text-sm text-slate-500">
                Loading your submissions...
              </p>
            </div>
          ) : loadError ? (
            <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4">
              <p className="text-sm font-semibold text-red-700">
                Could not load submissions
              </p>
              <p className="mt-1 text-xs leading-5 text-red-600">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => void loadSubmissions()}
                className="mt-3 text-xs font-bold text-red-700 underline"
              >
                Try again
              </button>
            </div>
          ) : submissions.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                <span className="material-symbols-outlined text-3xl">
                  location_searching
                </span>
              </div>
              <h3 className="mt-4 text-sm font-bold text-slate-800">
                No submissions yet
              </h3>
              <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
                Your campus contributions will appear here after you submit
                your first location.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {submissions.map((submission) => (
                <article
                  key={submission.id}
                  className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-200"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-bold text-slate-900">
                        {submission.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {submission.feature_type
                          ? formatFeatureType(submission.feature_type)
                          : formatCategory(submission.category)}
                        {' · '}
                        {submission.submission_type === 'new'
                          ? 'New location'
                          : 'Correction'}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-bold ring-1 ${
                        STATUS_STYLES[submission.status] ??
                        STATUS_STYLES.pending
                      }`}
                    >
                      {STATUS_LABELS[submission.status] ??
                        'Unknown status'}
                    </span>
                  </div>

                  {(submission.building_name ||
                    submission.room_number) && (
                    <p className="mt-3 text-xs text-slate-600">
                      <span className="material-symbols-outlined mr-1 inline align-middle text-sm text-slate-400">
                        location_on
                      </span>
                      {[submission.building_name, submission.room_number]
                        .filter(Boolean)
                        .join(' · ')}
                      {submission.floor_label
                        ? ` · ${submission.floor_label}`
                        : ''}
                    </p>
                  )}

                  <p className="mt-3 text-[11px] text-slate-400">
                    Submitted {formatDate(submission.created_at)}
                  </p>

                  {submission.review_notes && (
                    <div className="mt-3 rounded-lg bg-slate-50 p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Administrator feedback
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-700">
                        {submission.review_notes}
                      </p>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
