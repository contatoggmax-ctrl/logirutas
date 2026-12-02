import { CountryCode, ShipmentStatus } from '@/lib/types';
import { COUNTRIES } from './countries';

export type StatusColorVariant = 'blue' | 'indigo' | 'amber' | 'orange' | 'emerald' | 'rose';

export interface StatusMetadata {
  code: ShipmentStatus;
  labelPt: string;
  shortPt: string;
  labelEs: string;
  badgeEs: string;
  color: StatusColorVariant;
  stepperIndex: 1 | 2 | 3 | 4 | 5;
  isException: boolean;
  isTerminal: boolean;
  nextLogicalStatus: ShipmentStatus | null;
  orderRank: number;
}

export const STATUS_METADATA: Record<ShipmentStatus, StatusMetadata> = {
  PREPARING: {
    code: 'PREPARING',
    labelPt: 'Objeto em preparação',
    shortPt: 'Em preparação',
    labelEs: 'Orden registrada',
    badgeEs: 'En preparación',
    color: 'blue',
    stepperIndex: 1,
    isException: false,
    isTerminal: false,
    nextLogicalStatus: 'DISPATCHED',
    orderRank: 10
  },
  DISPATCHED: {
    code: 'DISPATCHED',
    labelPt: 'Objeto despachado',
    shortPt: 'Despachado',
    labelEs: 'Despachado',
    badgeEs: 'Despachado',
    color: 'indigo',
    stepperIndex: 2,
    isException: false,
    isTerminal: false,
    nextLogicalStatus: 'IN_TRANSIT',
    orderRank: 20
  },
  IN_TRANSIT: {
    code: 'IN_TRANSIT',
    labelPt: 'Em trânsito regional',
    shortPt: 'Em trânsito',
    labelEs: 'En tránsito',
    badgeEs: 'En tránsito',
    color: 'blue',
    stepperIndex: 3,
    isException: false,
    isTerminal: false,
    nextLogicalStatus: 'AT_DESTINATION_HUB',
    orderRank: 30
  },
  PARTNER_CARRIER_TRANSFER: {
    code: 'PARTNER_CARRIER_TRANSFER',
    labelPt: 'Transferido p/ transportadora parceira (+24h)',
    shortPt: 'Transp. parceira',
    labelEs: 'Operador asociado',
    badgeEs: 'En operador regional',
    color: 'indigo',
    stepperIndex: 3,
    isException: false,
    isTerminal: false,
    nextLogicalStatus: 'AT_DESTINATION_HUB',
    orderRank: 34
  },
  AT_DESTINATION_HUB: {
    code: 'AT_DESTINATION_HUB',
    labelPt: 'Na agência local de destino',
    shortPt: 'Agência local',
    labelEs: 'En agencia destino',
    badgeEs: 'En agencia local',
    color: 'indigo',
    stepperIndex: 3,
    isException: false,
    isTerminal: false,
    nextLogicalStatus: 'OUT_FOR_DELIVERY',
    orderRank: 40
  },
  OUT_FOR_DELIVERY: {
    code: 'OUT_FOR_DELIVERY',
    labelPt: 'Saiu para entrega ao destinatário',
    shortPt: 'Em rota',
    labelEs: 'En reparto',
    badgeEs: 'En reparto',
    color: 'orange',
    stepperIndex: 4,
    isException: false,
    isTerminal: false,
    nextLogicalStatus: 'DELIVERED',
    orderRank: 50
  },
  DELIVERED: {
    code: 'DELIVERED',
    labelPt: 'Objeto entregue',
    shortPt: 'Entregue',
    labelEs: 'Entregado',
    badgeEs: 'Entregado',
    color: 'emerald',
    stepperIndex: 5,
    isException: false,
    isTerminal: true,
    nextLogicalStatus: null,
    orderRank: 60
  },
  DELIVERY_ATTEMPT_FAILED: {
    code: 'DELIVERY_ATTEMPT_FAILED',
    labelPt: 'Ausente — Retornou à agência local (Nova tentativa)',
    shortPt: 'Ausente / Agência',
    labelEs: 'Sin recepción — En agencia',
    badgeEs: 'Reintento programado',
    color: 'amber',
    stepperIndex: 4,
    isException: true,
    isTerminal: false,
    nextLogicalStatus: 'OUT_FOR_DELIVERY',
    orderRank: 52
  },
  ADDRESS_ISSUE: {
    code: 'ADDRESS_ISSUE',
    labelPt: 'Revisão de endereço',
    shortPt: 'End. pendente',
    labelEs: 'Revisión de domicilio',
    badgeEs: 'Dirección pendiente',
    color: 'rose',
    stepperIndex: 4,
    isException: true,
    isTerminal: false,
    nextLogicalStatus: 'OUT_FOR_DELIVERY',
    orderRank: 52
  },
  DELAYED: {
    code: 'DELAYED',
    labelPt: 'Reprogramado em rota',
    shortPt: 'Reprogramado',
    labelEs: 'Demora en ruta',
    badgeEs: 'Reprogramado',
    color: 'amber',
    stepperIndex: 3,
    isException: true,
    isTerminal: false,
    nextLogicalStatus: 'OUT_FOR_DELIVERY',
    orderRank: 36
  }
};

export const ALL_STATUSES: StatusMetadata[] = [
  STATUS_METADATA.PREPARING,
  STATUS_METADATA.DISPATCHED,
  STATUS_METADATA.IN_TRANSIT,
  STATUS_METADATA.PARTNER_CARRIER_TRANSFER,
  STATUS_METADATA.AT_DESTINATION_HUB,
  STATUS_METADATA.OUT_FOR_DELIVERY,
  STATUS_METADATA.DELIVERY_ATTEMPT_FAILED,
  STATUS_METADATA.DELIVERED,
  STATUS_METADATA.ADDRESS_ISSUE,
  STATUS_METADATA.DELAYED
];

export interface TemplateContext {
  countryCode: CountryCode;
  city: string;
  state: string;
  neighborhood: string;
  attemptNumber?: number;
  nextAttemptFormattedEs?: string;
}

export function buildStatusTemplateEs(
  status: ShipmentStatus,
  ctx: TemplateContext
): { titleEs: string; descriptionEs: string; locationLabel: string } {
  const country = COUNTRIES[ctx.countryCode] || COUNTRIES.MX;
  const cityClean = ctx.city.trim() || country.nameEs;
  const stateClean = ctx.state.trim();
  const neighborhoodClean = ctx.neighborhood.trim();
  const cityState = stateClean ? `${cityClean}, ${stateClean}` : cityClean;
  const zoneLabel = neighborhoodClean ? `${neighborhoodClean}, ${cityClean}` : cityClean;

  switch (status) {
    case 'PREPARING':
      return {
        titleEs: 'Ingreso y preparación en planta',
        descriptionEs: 'Orden recepcionada y clasificada para despacho.',
        locationLabel: country.originHubEs
      };
    case 'DISPATCHED':
      return {
        titleEs: 'Salida de centro de distribución origen',
        descriptionEs: `Despachado hacia unidad regional de ${cityState}.`,
        locationLabel: country.regionalDispatchHubEs
      };
    case 'IN_TRANSIT':
      return {
        titleEs: 'En tránsito hacia agencia de destino',
        descriptionEs: `Unidad en traslado troncal rumbo a ${cityState}.`,
        locationLabel: `Ruta troncal — ${cityState}`
      };
    case 'PARTNER_CARRIER_TRANSFER':
      return {
        titleEs: 'Transferido a transportadora asociada regional',
        descriptionEs: `Envío derivado a operador logístico aliado en ruta hacia la agencia local de ${cityClean}. Tiempo operativo adicional estimado: +24 horas.`,
        locationLabel: `Conexión interlogística — ${cityState}`
      };
    case 'AT_DESTINATION_HUB':
      return {
        titleEs: 'Arribo a agencia de correos local',
        descriptionEs: `Paquete recepcionado en unidad operativa local de ${cityClean} para programación de reparto.`,
        locationLabel: `Agencia Local — ${cityClean}`
      };
    case 'OUT_FOR_DELIVERY': {
      const att = ctx.attemptNumber && ctx.attemptNumber > 1 ? ` (${ctx.attemptNumber}.º intento de entrega)` : ctx.attemptNumber === 1 ? ' (1.º intento de entrega)' : '';
      return {
        titleEs: `En reparto a domicilio${att}`,
        descriptionEs: `Unidad en recorrido de entrega hacia el domicilio en ${zoneLabel}.`,
        locationLabel: `Reparto local — ${zoneLabel}`
      };
    }
    case 'DELIVERED':
      return {
        titleEs: 'Entregado en destino',
        descriptionEs: `Entrega finalizada satisfactoriamente en ${zoneLabel}.`,
        locationLabel: zoneLabel
      };
    case 'DELIVERY_ATTEMPT_FAILED': {
      const attLabel = ctx.attemptNumber ? `${ctx.attemptNumber}.º intento` : 'Intento';
      const nextHint = ctx.nextAttemptFormattedEs
        ? ` Próximo intento de entrega programado para el ${ctx.nextAttemptFormattedEs}.`
        : ' Se realizará un nuevo intento en el siguiente día hábil.';
      return {
        titleEs: `${attLabel} sin recepción en domicilio — Retorno a agencia local`,
        descriptionEs: `No se encontró receptor disponible en la dirección indicada. El envío regresó a custodia en la Agencia Local de ${cityClean}.${nextHint} (Plazo operativo extendido en +5 días hábiles para ciclo de entregas).`,
        locationLabel: `Agencia Local — ${cityClean}`
      };
    }
    case 'ADDRESS_ISSUE':
      return {
        titleEs: 'Retenido en agencia — Datos de domicilio incompletos',
        descriptionEs: 'Se requiere referencia adicional para concretar la entrega.',
        locationLabel: `Agencia Local — ${cityClean}`
      };
    case 'DELAYED':
      return {
        titleEs: 'Reprogramación operativa en tránsito',
        descriptionEs: `Ajuste de cronograma en corredor hacia ${cityState}.`,
        locationLabel: cityState
      };
  }
}

export const PUBLIC_STEPPER_STEPS = [
  { index: 1, labelEs: 'Ingreso' },
  { index: 2, labelEs: 'Despachado' },
  { index: 3, labelEs: 'En tránsito' },
  { index: 4, labelEs: 'En reparto' },
  { index: 5, labelEs: 'Entregado' }
] as const;
