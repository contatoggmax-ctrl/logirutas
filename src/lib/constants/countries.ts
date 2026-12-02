import { CountryCode } from '@/lib/types';

export interface CountryConfig {
  code: CountryCode;
  namePt: string;
  nameEs: string;
  flag: string;
  timezone: string;
  tzShortLabelEs: string;
  exampleCode: string;
  patternDescriptionPt: string;
  originHubEs: string;
  regionalDispatchHubEs: string;
  labelsEs: {
    neighborhood: string;
    city: string;
    state: string;
    postalCode: string;
  };
  labelsPt: {
    neighborhood: string;
    city: string;
    state: string;
    postalCode: string;
  };
  generateCode: () => string;
}

function randomLetters(len: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function randomDigits(len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    const min = i === 0 ? 1 : 0;
    out += String(Math.floor(Math.random() * (10 - min)) + min);
  }
  return out;
}

export const COUNTRIES: Record<CountryCode, CountryConfig> = {
  AR: {
    code: 'AR',
    namePt: 'Argentina',
    nameEs: 'Argentina',
    flag: '🇦🇷',
    timezone: 'America/Argentina/Buenos_Aires',
    tzShortLabelEs: 'Hora de Argentina (ART)',
    exampleCode: 'ARDJJD3132',
    patternDescriptionPt: 'AR + 4 Letras + 4 Números (ex: ARDJJD3132)',
    originHubEs: 'Centro Logístico Nacional — Buenos Aires',
    regionalDispatchHubEs: 'Planta de Distribución — AMBA / Buenos Aires',
    labelsEs: {
      neighborhood: 'Barrio / Localidad',
      city: 'Ciudad',
      state: 'Provincia',
      postalCode: 'Código Postal (CPA)'
    },
    labelsPt: {
      neighborhood: 'Bairro / Localidad',
      city: 'Cidade',
      state: 'Província',
      postalCode: 'Código Postal (CPA)'
    },
    generateCode: () => `AR${randomLetters(4)}${randomDigits(4)}`
  },
  MX: {
    code: 'MX',
    namePt: 'México',
    nameEs: 'México',
    flag: '🇲🇽',
    timezone: 'America/Mexico_City',
    tzShortLabelEs: 'Hora del Centro de México',
    exampleCode: 'MX81823477HA',
    patternDescriptionPt: 'MX + 8 Números + HA (ex: MX81823477HA)',
    originHubEs: 'Centro de Distribución Nacional — CDMX',
    regionalDispatchHubEs: 'Hub de Clasificación — Valle de México',
    labelsEs: {
      neighborhood: 'Colonia',
      city: 'Ciudad / Municipio',
      state: 'Estado',
      postalCode: 'Código Postal (C.P.)'
    },
    labelsPt: {
      neighborhood: 'Colonia (Bairro)',
      city: 'Cidade / Município',
      state: 'Estado',
      postalCode: 'Código Postal (C.P.)'
    },
    generateCode: () => `MX${randomDigits(8)}HA`
  },
  CL: {
    code: 'CL',
    namePt: 'Chile',
    nameEs: 'Chile',
    flag: '🇨🇱',
    timezone: 'America/Santiago',
    tzShortLabelEs: 'Hora de Chile (CLT)',
    exampleCode: 'CL94827104ST',
    patternDescriptionPt: 'CL + 8 Números + ST (ex: CL94827104ST)',
    originHubEs: 'Centro Logístico Central — Región Metropolitana',
    regionalDispatchHubEs: 'Hub de Distribución — Santiago de Chile',
    labelsEs: {
      neighborhood: 'Comuna',
      city: 'Ciudad',
      state: 'Región',
      postalCode: 'Código Postal'
    },
    labelsPt: {
      neighborhood: 'Comuna (Bairro)',
      city: 'Cidade',
      state: 'Região',
      postalCode: 'Código Postal'
    },
    generateCode: () => `CL${randomDigits(8)}ST`
  },
  CO: {
    code: 'CO',
    namePt: 'Colômbia',
    nameEs: 'Colombia',
    flag: '🇨🇴',
    timezone: 'America/Bogota',
    tzShortLabelEs: 'Hora de Colombia (COT)',
    exampleCode: 'CO73619284BG',
    patternDescriptionPt: 'CO + 8 Números + BG (ex: CO73619284BG)',
    originHubEs: 'Centro Logístico Principal — Bogotá D.C.',
    regionalDispatchHubEs: 'Terminal de Despacho — Bogotá D.C.',
    labelsEs: {
      neighborhood: 'Barrio',
      city: 'Ciudad / Municipio',
      state: 'Departamento',
      postalCode: 'Código Postal'
    },
    labelsPt: {
      neighborhood: 'Bairro',
      city: 'Cidade / Município',
      state: 'Departamento',
      postalCode: 'Código Postal'
    },
    generateCode: () => `CO${randomDigits(8)}BG`
  }
};

export const COUNTRY_LIST: CountryConfig[] = [
  COUNTRIES.MX,
  COUNTRIES.CL,
  COUNTRIES.CO,
  COUNTRIES.AR
];

export function normalizeCountryCode(raw?: string | null, fallback: CountryCode = 'MX'): CountryCode {
  if (!raw) return fallback;
  const upper = raw.trim().toUpperCase();
  if (upper === 'AR' || upper === 'ARG' || upper.includes('ARGENTINA')) return 'AR';
  if (upper === 'MX' || upper === 'MEX' || upper.includes('MEXICO') || upper.includes('MÉXICO')) return 'MX';
  if (upper === 'CL' || upper === 'CHL' || upper.includes('CHILE')) return 'CL';
  if (upper === 'CO' || upper === 'COL' || upper.includes('COLOMBIA') || upper.includes('COLÔMBIA')) return 'CO';
  return fallback;
}
