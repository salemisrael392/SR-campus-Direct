export interface PrototypeCoordinate {
  latitude: number;
  longitude: number;
  accuracy: 'approximate prototype position';
}

export type PrototypeFloor = 'L1' | 'L2' | 'L3';

export interface PrototypeLocation {
  id: string;
  name: string;
  category: 'building' | 'facility' | 'room';
  markerLabel?: string;
  facilityKind?: 'entrance' | 'library' | 'student-life' | 'hostel' | 'dining' | 'workshop' | 'lab' | 'incubator' | 'sports' | 'support' | 'campus';
  description: string;
  aliases: string[];
  mapPosition?: PrototypeCoordinate;
  floor?: PrototypeFloor;
  building?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  informationStatus: 'official description' | 'prototype example';
}

export const CAMPUS_PROTOTYPE_CENTER = {
  latitude: 18.07862075,
  longitude: 79.45983005,
  accuracy: 'approximate prototype position',
  label: 'Approximate Ananthasagar address area, not a surveyed campus coordinate',
  sourceLabel: 'OpenStreetMap map at approximate Ananthasagar reference',
  sourceUrl: 'https://www.openstreetmap.org/#map=17/18.07862075/79.45983005',
} as const;

const approximatePosition = (
  latitudeOffset: number,
  longitudeOffset: number,
): PrototypeCoordinate => ({
  latitude: CAMPUS_PROTOTYPE_CENTER.latitude + latitudeOffset,
  longitude: CAMPUS_PROTOTYPE_CENTER.longitude + longitudeOffset,
  accuracy: 'approximate prototype position',
});

const officialSource = {
  campusLife: {
    label: 'SR University campus life',
    url: 'https://sru.edu.in/campus-life/',
  },
  makerspace: {
    label: 'SR University Makerspace',
    url: 'https://sru.edu.in/makerspace/',
  },
  visit: {
    label: 'SR University visitor information',
    url: 'https://sru.edu.in/visit-us/',
  },
  openStreetMap: {
    label: 'OpenStreetMap address-area reference',
    url: CAMPUS_PROTOTYPE_CENTER.sourceUrl,
  },
  googleMaps: {
    label: 'Google Maps address search',
    url: 'https://www.google.com/maps/search/?api=1&query=SR+University%2C+Ananthasagar%2C+Hasanparthy%2C+Warangal%2C+Telangana',
  },
};

const blockLocations: PrototypeLocation[] = [
  ['1', -0.00055, -0.00105],
  ['2', -0.00055, -0.00035],
  ['3', -0.00055, 0.00035],
  ['7', -0.00055, 0.00105],
  ['8', 0.00015, -0.00105],
  ['9', 0.00015, -0.00035],
  ['10', 0.00015, 0.00035],
  ['11', 0.00015, 0.00105],
].map(([number, latOffset, lngOffset]) => {
  const blockNumber = String(number);

  return {
    id: `prototype-block-${blockNumber}`,
    name: `Block ${blockNumber}`,
    category: 'building',
    markerLabel: `B${blockNumber}`,
    description:
      `Block ${blockNumber} is a prototype label. Its official name and precise position have not been verified; the marker is an approximate demonstration position around the Ananthasagar address area.`,
    aliases: [
      `block${blockNumber}`,
      `building ${blockNumber}`,
      `building${blockNumber}`,
      `block-${blockNumber}`,
    ],
    mapPosition: approximatePosition(Number(latOffset), Number(lngOffset)),
    informationStatus: 'prototype example',
  };
});

const officialFacilities: PrototypeLocation[] = [
  {
    id: 'prototype-main-entrance',
    name: 'Main Campus Entrance',
    category: 'facility',
    facilityKind: 'entrance',
    markerLabel: 'ENT',
    description:
      'Prototype starting point at the approximate Ananthasagar address area. The actual campus entrance and its coordinates have not been surveyed.',
    aliases: ['entrance', 'main entrance', 'campus entrance', 'gate', 'main campus gate'],
    mapPosition: approximatePosition(-0.00125, -0.00105),
    sourceLabel: officialSource.visit.label,
    sourceUrl: officialSource.visit.url,
    informationStatus: 'prototype example',
  },
  {
    id: 'prototype-campus',
    name: 'SR University main campus',
    category: 'facility',
    facilityKind: 'campus',
    markerLabel: 'SRU',
    description:
      'The university visitor page lists its Ananthasagar, Hasanparthy, Warangal address. The map reference is approximate and is not an official campus coordinate.',
    aliases: ['campus', 'main campus', 'sru', 'sr university', 'university'],
    mapPosition: approximatePosition(-0.00125, -0.00035),
    sourceLabel: officialSource.visit.label,
    sourceUrl: officialSource.visit.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-library',
    name: 'Library',
    category: 'facility',
    facilityKind: 'library',
    markerLabel: 'LIB',
    description:
      'Searchable prototype entry requested for the demonstration. No official campus library record or building position has been confirmed in the available sources; no map marker or route is provided.',
    aliases: ['learning resource centre', 'reading room', 'books'],
    informationStatus: 'prototype example',
  },
  {
    id: 'prototype-student-union',
    name: 'Student Union facilities',
    category: 'facility',
    facilityKind: 'student-life',
    markerLabel: 'STU',
    description:
      'Searchable student-life prototype entry. The university campus-life page describes student clubs and activities, but a dedicated Student Union building or position has not been verified.',
    aliases: ['student union', 'student clubs', 'clubs', 'student activities', 'student life'],
    sourceLabel: officialSource.campusLife.label,
    sourceUrl: officialSource.campusLife.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-makerspace',
    name: 'SRU Makerspace',
    category: 'facility',
    facilityKind: 'workshop',
    markerLabel: 'WSH',
    description:
      'The university describes its Makerspace as an open space for creativity and prototyping, with 3D printers, laser cutters, CNC machines, and electronics lab resources. Its map position is only an approximate demonstration marker.',
    aliases: ['maker space', 'makerspace', 'workshop', 'workshops', '3d printer', 'laser cutter', 'cnc', 'electronics lab', 'laboratory', 'lab'],
    mapPosition: approximatePosition(0.00085, -0.00105),
    sourceLabel: officialSource.makerspace.label,
    sourceUrl: officialSource.makerspace.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-hostels',
    name: 'Hostels and residential housing',
    category: 'facility',
    facilityKind: 'hostel',
    markerLabel: 'HST',
    description:
      'Residential housing is described on the university campus-life page. The marker is an approximate prototype position, not a verified hostel location.',
    aliases: ['hostel', 'hostels', 'housing', 'residential', 'residence'],
    mapPosition: approximatePosition(-0.00125, 0.00035),
    sourceLabel: officialSource.campusLife.label,
    sourceUrl: officialSource.campusLife.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-dining',
    name: 'Campus dining',
    category: 'facility',
    facilityKind: 'dining',
    markerLabel: 'DIN',
    description:
      'Dining is described on the university campus-life page. This is an approximate prototype marker; cafeteria names and exact positions are not verified.',
    aliases: ['cafeteria', 'cafeterias', 'canteen', 'food', 'dining', 'food court'],
    mapPosition: approximatePosition(-0.00125, 0.00105),
    sourceLabel: officialSource.campusLife.label,
    sourceUrl: officialSource.campusLife.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-labs',
    name: 'Makerspace labs and equipment',
    category: 'facility',
    facilityKind: 'lab',
    markerLabel: 'LAB',
    description:
      'The university Makerspace page describes electronics lab resources and prototyping equipment. This marker is an approximate demonstration position, not a verified lab building.',
    aliases: ['lab', 'labs', 'laboratory', 'laboratories', 'electronics lab', '3d printing', 'cnc'],
    mapPosition: approximatePosition(0.00085, -0.00035),
    sourceLabel: officialSource.makerspace.label,
    sourceUrl: officialSource.makerspace.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-srix',
    name: 'SRiX',
    category: 'facility',
    facilityKind: 'incubator',
    markerLabel: 'SRX',
    description:
      'SRiX is referenced on the university campus-life page. Its precise campus location and building details are not verified in this prototype.',
    aliases: ['srix', 'incubator', 'startup', 'innovation exchange'],
    mapPosition: approximatePosition(0.00085, 0.00035),
    sourceLabel: officialSource.campusLife.label,
    sourceUrl: officialSource.campusLife.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-sports',
    name: 'Sports and recreation',
    category: 'facility',
    facilityKind: 'sports',
    markerLabel: 'SPT',
    description:
      'Sports and recreation facilities are described on the university campus-life page. No facility-specific map position is verified here.',
    aliases: ['sports', 'recreation', 'fitness', 'games'],
    mapPosition: approximatePosition(0.00085, 0.00105),
    sourceLabel: officialSource.campusLife.label,
    sourceUrl: officialSource.campusLife.url,
    informationStatus: 'official description',
  },
  {
    id: 'prototype-student-support',
    name: 'Student support services',
    category: 'facility',
    facilityKind: 'support',
    markerLabel: 'SUP',
    description:
      'Student support and medical support are described on the university campus-life page. These are service listings, not verified map points.',
    aliases: ['student support', 'medical', 'health', 'counselling', 'counseling', 'emergency'],
    mapPosition: approximatePosition(0.00155, 0),
    sourceLabel: officialSource.campusLife.label,
    sourceUrl: officialSource.campusLife.url,
    informationStatus: 'official description',
  },
];

const roomExamples: PrototypeLocation[] = [
  ['1001', 'L1', 'Ground floor'],
  ['1007', 'L1', 'Ground floor'],
  ['1014', 'L1', 'Ground floor'],
  ['1101', 'L2', 'First floor'],
  ['1107', 'L2', 'First floor'],
  ['1115', 'L2', 'First floor'],
  ['1201', 'L3', 'Second floor'],
  ['1207', 'L3', 'Second floor'],
  ['1215', 'L3', 'Second floor'],
].map(([roomNumber, floor]) => {
  const room = String(roomNumber);
  const floorLevel = floor as PrototypeFloor;
  const floorName =
    floorLevel === 'L1' ? 'Ground floor' : floorLevel === 'L2' ? 'First floor' : 'Second floor';

  return {
    id: `prototype-room-block-1-${room}`,
    name: `Room ${room}`,
    category: 'room',
    description: `${floorName} sample room for the illustrative Block 1 indoor demo. This is not a verified room record.`,
    aliases: [room, `room${room}`, `block 1 room ${room}`, `block 1 ${room}`],
    floor: floorLevel,
    building: 'Block 1',
    informationStatus: 'prototype example',
  };
});

export const CAMPUS_PROTOTYPE_LOCATIONS: PrototypeLocation[] = [
  ...officialFacilities,
  ...blockLocations,
  ...roomExamples,
];

export const CAMPUS_PROTOTYPE_ROOMS = roomExamples;

export const CAMPUS_PROTOTYPE_SOURCES = Object.values(officialSource);

export function searchPrototypeLocations(query: string): PrototypeLocation[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();

  if (!normalizedQuery) {
    return CAMPUS_PROTOTYPE_LOCATIONS;
  }

  return CAMPUS_PROTOTYPE_LOCATIONS.filter((location) =>
    [
      location.name,
      location.category,
      location.description,
      location.building ?? '',
      location.floor ?? '',
      ...location.aliases,
    ].some((value) => value.toLocaleLowerCase().includes(normalizedQuery)),
  );
}

export function findPrototypeLocation(query: string): PrototypeLocation | undefined {
  const normalizedQuery = query.trim().toLocaleLowerCase();

  if (!normalizedQuery) {
    return undefined;
  }

  return CAMPUS_PROTOTYPE_LOCATIONS.find((location) =>
    [location.name, ...location.aliases].some(
      (value) => value.trim().toLocaleLowerCase() === normalizedQuery,
    ),
  ) ?? searchPrototypeLocations(normalizedQuery)[0];
}
