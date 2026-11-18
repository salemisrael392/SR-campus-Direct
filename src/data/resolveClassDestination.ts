import {
  CAMPUS_PROTOTYPE_LOCATIONS,
  type PrototypeLocation,
} from './campusPrototype';

export interface ClassDestinationMatch {
  destinationId: string;
  buildingName: string;
  roomName: string | null;
  originalBuilding: string;
  originalRoom: string;
  roomStatus: 'resolved' | 'unresolved' | 'not-provided';
}

export interface ClassDestinationHandoff extends ClassDestinationMatch {
  requestId: string;
  classTitle: string;
  originalFloor: string;
}

const normalize = (value: string) =>
  value.trim().toLocaleLowerCase().replace(/[^a-z0-9]/g, '');

const isMissingValue = (value: string, placeholder: string) =>
  !value.trim() || normalize(value) === normalize(placeholder);

function findBuilding(value: string): PrototypeLocation | undefined {
  const normalizedValue = normalize(value);
  const buildings = CAMPUS_PROTOTYPE_LOCATIONS.filter(
    (location) => location.category === 'building',
  );

  const exactMatch = buildings.find((building) =>
    [building.name, ...building.aliases].some(
      (alias) => normalize(alias) === normalizedValue,
    ),
  );

  if (exactMatch) return exactMatch;

  return buildings.find((building) => {
    const number = building.name.match(/\d+/)?.[0];
    if (!number) return false;

    return new RegExp(
      `\\b(?:block|building)\\s*[-#:]?\\s*${number}\\b|\\bb\\s*${number}\\b`,
      'i',
    ).test(value);
  });
}

function findRoom(roomText: string, combinedText: string) {
  const rooms = CAMPUS_PROTOTYPE_LOCATIONS.filter(
    (location) => location.category === 'room',
  );
  const normalizedRoom = normalize(roomText);
  const exactMatch = rooms.find((room) =>
    [room.name, ...room.aliases].some(
      (alias) => normalize(alias) === normalizedRoom,
    ),
  );

  if (exactMatch) return exactMatch;

  const matchedRooms = rooms.filter((room) => {
    const number = room.name.match(/\d+/)?.[0];
    if (!number) return false;

    const explicitRoom = new RegExp(
      `\\b(?:room|rm|r)\\s*[-#:]?\\s*${number}\\b`,
      'i',
    ).test(combinedText);
    const bareRoom = new RegExp(`^${number}[a-z]?$`, 'i').test(roomText.trim());
    return explicitRoom || bareRoom;
  });

  return matchedRooms.length === 1 ? matchedRooms[0] : undefined;
}

function findFacility(value: string) {
  const normalizedValue = normalize(value);
  return CAMPUS_PROTOTYPE_LOCATIONS.find(
    (location) =>
      location.category === 'facility' &&
      [location.name, ...location.aliases].some(
        (alias) => normalize(alias) === normalizedValue,
      ),
  );
}

export function resolveClassDestination(
  buildingValue: string,
  roomValue: string,
): ClassDestinationMatch | null {
  const originalBuilding = buildingValue.trim();
  const originalRoom = roomValue.trim();
  const buildingInput = isMissingValue(originalBuilding, 'Building not specified')
    ? ''
    : originalBuilding;
  const roomInput = isMissingValue(originalRoom, 'Room not specified')
    ? ''
    : originalRoom;
  const combinedText = `${buildingInput} ${roomInput}`;

  let building = findBuilding(buildingInput) ?? findBuilding(roomInput);
  const room = findRoom(roomInput, combinedText);

  if (!building && room?.building) {
    building = findBuilding(room.building);
  }

  if (building && room?.building) {
    const roomBuilding = findBuilding(room.building);
    if (roomBuilding?.id === building.id) {
      return {
        destinationId: room.id,
        buildingName: building.name,
        roomName: room.name,
        originalBuilding,
        originalRoom,
        roomStatus: 'resolved',
      };
    }
  }

  if (building) {
    const roomWasProvided = Boolean(roomInput) ||
      /\b(?:room|rm|r)\s*[-#:]?\s*\d+/i.test(combinedText);

    return {
      destinationId: building.id,
      buildingName: building.name,
      roomName: null,
      originalBuilding,
      originalRoom,
      roomStatus: roomWasProvided ? 'unresolved' : 'not-provided',
    };
  }

  const facility = findFacility(buildingInput) ?? findFacility(roomInput);
  if (!facility) return null;

  return {
    destinationId: facility.id,
    buildingName: facility.name,
    roomName: null,
    originalBuilding,
    originalRoom,
    roomStatus: roomInput ? 'unresolved' : 'not-provided',
  };
}
