export const SPECIES_IDS = [
  'dolphin',
  'jellyfish',
  'squid',
  'turtle',
  'crab',
  'clownfish',
  'whale',
  'shark',
  'octopus',
  'seahorse',
  'manta',
  'pufferfish',
  'angelfish',
  'mermaid',
  'narwhal',
  'seadragon',
] as const;

export type SpeciesId = (typeof SPECIES_IDS)[number];

export type FacingDirection = 'left' | 'right' | 'front';
export type HabitatZone = 'upper-mid' | 'all-water' | 'mid-water' | 'seabed';

export interface SpeciesSpec {
  readonly id: SpeciesId;
  readonly name: string;
  readonly outlineUrl: string;
  readonly defaultFacing: FacingDirection;
  readonly habitat: HabitatZone;
  /** 7-bit Hamming [7,4] linear code (min Hamming distance 3 across all 16 species) */
  readonly barcodeBits: readonly [number, number, number, number, number, number, number];
  /** Default base width in logical Aquarium pixels */
  readonly baseDisplayWidth: number;
}

export const SPECIES_CATALOG: Record<SpeciesId, SpeciesSpec> = {
  dolphin: {
    id: 'dolphin',
    name: '海豚',
    outlineUrl: './templates/dolphin-outline.png',
    defaultFacing: 'left',
    habitat: 'upper-mid',
    barcodeBits: [0, 0, 0, 0, 0, 0, 0],
    baseDisplayWidth: 168,
  },
  jellyfish: {
    id: 'jellyfish',
    name: '水母',
    outlineUrl: './templates/jellyfish-outline.png',
    defaultFacing: 'front',
    habitat: 'all-water',
    barcodeBits: [0, 0, 0, 1, 1, 1, 1],
    baseDisplayWidth: 112,
  },
  squid: {
    id: 'squid',
    name: '烏賊',
    outlineUrl: './templates/squid-outline.png',
    defaultFacing: 'front',
    habitat: 'all-water',
    barcodeBits: [0, 0, 1, 0, 0, 1, 1],
    baseDisplayWidth: 118,
  },
  turtle: {
    id: 'turtle',
    name: '海龜',
    outlineUrl: './templates/turtle-outline.png',
    defaultFacing: 'right',
    habitat: 'mid-water',
    barcodeBits: [0, 0, 1, 1, 1, 0, 0],
    baseDisplayWidth: 150,
  },
  crab: {
    id: 'crab',
    name: '螃蟹',
    outlineUrl: './templates/crab-outline.png',
    defaultFacing: 'front',
    habitat: 'seabed',
    barcodeBits: [0, 1, 0, 0, 1, 0, 1],
    baseDisplayWidth: 126,
  },
  clownfish: {
    id: 'clownfish',
    name: '小丑魚',
    outlineUrl: './templates/clownfish-outline.png',
    defaultFacing: 'left',
    habitat: 'mid-water',
    barcodeBits: [0, 1, 0, 1, 0, 1, 0],
    baseDisplayWidth: 132,
  },
  whale: {
    id: 'whale',
    name: '藍鯨',
    outlineUrl: './templates/whale-outline.png',
    defaultFacing: 'left',
    habitat: 'upper-mid',
    barcodeBits: [0, 1, 1, 0, 1, 1, 0],
    baseDisplayWidth: 196,
  },
  shark: {
    id: 'shark',
    name: '小鯊魚',
    outlineUrl: './templates/shark-outline.png',
    defaultFacing: 'left',
    habitat: 'upper-mid',
    barcodeBits: [0, 1, 1, 1, 0, 0, 1],
    baseDisplayWidth: 168,
  },
  octopus: {
    id: 'octopus',
    name: '章魚',
    outlineUrl: './templates/octopus-outline.png',
    defaultFacing: 'front',
    habitat: 'all-water',
    barcodeBits: [1, 0, 0, 0, 1, 1, 0],
    baseDisplayWidth: 130,
  },
  seahorse: {
    id: 'seahorse',
    name: '海馬',
    outlineUrl: './templates/seahorse-outline.png',
    defaultFacing: 'right',
    habitat: 'mid-water',
    barcodeBits: [1, 0, 0, 1, 0, 0, 1],
    baseDisplayWidth: 102,
  },
  manta: {
    id: 'manta',
    name: '鬼蝠魟',
    outlineUrl: './templates/manta-outline.png',
    defaultFacing: 'left',
    habitat: 'upper-mid',
    barcodeBits: [1, 0, 1, 0, 1, 0, 1],
    baseDisplayWidth: 176,
  },
  pufferfish: {
    id: 'pufferfish',
    name: '河豚',
    outlineUrl: './templates/pufferfish-outline.png',
    defaultFacing: 'left',
    habitat: 'mid-water',
    barcodeBits: [1, 0, 1, 1, 0, 1, 0],
    baseDisplayWidth: 124,
  },
  angelfish: {
    id: 'angelfish',
    name: '神仙魚',
    outlineUrl: './templates/angelfish-outline.png',
    defaultFacing: 'left',
    habitat: 'mid-water',
    barcodeBits: [1, 1, 0, 0, 0, 1, 1],
    baseDisplayWidth: 136,
  },
  mermaid: {
    id: 'mermaid',
    name: '美人魚',
    outlineUrl: './templates/mermaid-outline.png',
    defaultFacing: 'left',
    habitat: 'upper-mid',
    barcodeBits: [1, 1, 0, 1, 1, 0, 0],
    baseDisplayWidth: 164,
  },
  narwhal: {
    id: 'narwhal',
    name: '獨角鯨',
    outlineUrl: './templates/narwhal-outline.png',
    defaultFacing: 'left',
    habitat: 'upper-mid',
    barcodeBits: [1, 1, 1, 0, 0, 0, 0],
    baseDisplayWidth: 184,
  },
  seadragon: {
    id: 'seadragon',
    name: '海龍',
    outlineUrl: './templates/seadragon-outline.png',
    defaultFacing: 'left',
    habitat: 'all-water',
    barcodeBits: [1, 1, 1, 1, 1, 1, 1],
    baseDisplayWidth: 162,
  },
};

export const SPECIES_LIST: readonly SpeciesSpec[] = SPECIES_IDS.map((id) => SPECIES_CATALOG[id]);

export function getSpeciesSpec(id: SpeciesId): SpeciesSpec {
  return SPECIES_CATALOG[id];
}
