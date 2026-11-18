export interface ParsedSruxRoomLabel {
  building: string;
  room: string;
  floor: string;
}

export function parseSruxRoomLabel(
  roomLabel: string,
): ParsedSruxRoomLabel | null {
  const match = roomLabel.trim().match(/^(\d+)-BL(\d+)-(GF|FF|SF)$/i);
  if (!match) return null;

  const [, roomNumber, blockNumber, floorCode] = match;
  const floor = floorCode.toUpperCase() === 'GF'
    ? 'Ground floor'
    : floorCode.toUpperCase() === 'FF'
      ? 'First floor'
      : 'Second floor';

  return {
    building: `Block ${blockNumber}`,
    room: `Room ${roomNumber}`,
    floor,
  };
}
