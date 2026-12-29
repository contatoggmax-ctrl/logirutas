export type CountryCode = 'AR' | 'CL' | 'CO' | 'MX';

export type ShipmentStatus =
  | 'PREPARING'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'PARTNER_CARRIER_TRANSFER'
  | 'AT_DESTINATION_HUB'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'DELIVERY_ATTEMPT_FAILED'
  | 'ADDRESS_ISSUE'
  | 'DELAYED';

export type ShopifySyncStatus =
  | 'MANUAL'
  | 'PENDING_APPROVAL'
  | 'SYNCED'
  | 'SYNC_ERROR';

export type ShippingUnit = 'hours' | 'business_days' | 'calendar_days';

export type RefundStatus =
  | 'PENDING_REVIEW'
  | 'SECURITY_FORM_REQUIRED'
  | 'PENDING_SECURITY_REVIEW'
  | 'APPROVED';

export interface RefundRequestData {
  protocolCode: string;
  status: RefundStatus;
  requestedAt: string;
  updatedAt: string;
  countryCode: CountryCode;
  primaryForm: Record<string, string>;
  securityForm?: Record<string, string> | null;
  adminNoteEs?: string | null;
  approvedNoteEs?: string | null;
}

export interface AutoStepRule {
  offsetHours: number;
  statusCode: ShipmentStatus;
}

export interface EmailWorkspaceConfig {
  enabled: boolean;
  smtpHost: string;
  smtpPort: number;
  workspaceEmail: string;
  appPassword: string;
  senderName: string;
  bccEmail: string;
  triggers: {
    onShipmentCreated: boolean;
    onTransitAndPartner: boolean;
    onOutForDelivery: boolean;
    onAbsentRetry: boolean;
    onDelivered: boolean;
    onRefundUpdate: boolean;
  };
}

export interface PortalSettings {
  id: number;
  brandName: string;
  brandSubtitleEs: string;
  publicBaseUrl: string;
  primaryColor: string;
  logoUrl: string | null;
  supportWhatsapp: string | null;
  supportEmail: string | null;
  messageTemplateEs: string;
  emailConfig: EmailWorkspaceConfig;
  updatedAt: string;
}

export interface RateMappingRule {
  keyword: string;
  shippingModelId: string;
}

export interface ShopifyStore {
  id: string;
  storeLabel: string;
  shopDomain: string;
  defaultCountry: CountryCode;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  clientId: string | null;
  clientSecret: string | null;
  webhookSecret: string;
  webhooksRegistered: boolean;
  apiVersion: string;
  defaultShippingModelId: string | null;
  defaultProductId: string | null;
  defaultVariantLabel: string | null;
  defaultPartnerHandoff: boolean;
  defaultAbsentRetry: boolean;
  rateMappings: RateMappingRule[];
  isActive: boolean;
  lastSyncAt: string | null;
  createdAt: string;
}

export type AppmaxSyncStatus = 'PENDING' | 'SYNCED' | 'ERROR';

export interface AppmaxAccount {
  id: string;
  accountLabel: string;
  merchantId?: string | null;
  merchantName?: string | null;
  clientId: string;
  clientSecret: string;
  externalId: string | null;
  webhookSecret: string;
  environment: 'production' | 'sandbox';
  accessToken: string | null;
  tokenExpiresAt: string | null;
  defaultCountry: CountryCode;
  defaultShippingModelId: string | null;
  defaultProductId: string | null;
  defaultVariantLabel: string | null;
  defaultPartnerHandoff: boolean;
  defaultAbsentRetry: boolean;
  autoSendEmail: boolean;
  autoPushTracking: boolean;
  isActive: boolean;
  lastSyncAt: string | null;
  createdAt: string;
}

export interface Product {
  id: string;
  shopifyStoreId: string | null;
  shopifyStoreLabel?: string | null;
  shopifyProductId: string | null;
  nameEs: string;
  internalNamePt: string | null;
  sku: string | null;
  imageUrl: string | null;
  variants: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingModel {
  id: string;
  namePt: string;
  nameEs: string;
  badgeEs: string | null;
  unit: ShippingUnit;
  minValue: number;
  maxValue: number;
  isExpress: boolean;
  partnerHandoffDefault: boolean;
  absentRetryDefault: boolean;
  autoRules: AutoStepRule[];
  isActive: boolean;
  sortOrder: number;
}

export interface ShipmentItem {
  id: string;
  shipmentId: string;
  productId: string | null;
  productNameEsSnapshot: string;
  productImageSnapshot: string | null;
  variantLabel: string | null;
  quantity: number;
}

export interface TrackingEvent {
  id: string;
  shipmentId: string;
  statusCode: ShipmentStatus;
  titleEs: string;
  descriptionEs: string;
  locationLabel: string;
  source: 'AUTO' | 'MANUAL' | 'SYSTEM';
  occurredAt: string;
  createdAt: string;
}

export interface ScheduledEvent {
  id: string;
  shipmentId: string;
  statusCode: ShipmentStatus;
  titleEs: string;
  descriptionEs: string;
  locationLabel: string;
  scheduledFor: string;
  state: 'PENDING' | 'PUBLISHED' | 'CANCELLED';
}

export interface Shipment {
  id: string;
  trackingCode: string;
  countryCode: CountryCode;
  shopifyStoreId: string | null;
  shopifyStoreLabel?: string | null;
  shopifyOrderId: string | null;
  shopifyOrderNumber: string | null;
  shopifySyncStatus: ShopifySyncStatus;
  shopifySyncError: string | null;
  shopifyFulfillmentId: string | null;
  appmaxAccountId?: string | null;
  appmaxSyncStatus?: AppmaxSyncStatus | null;
  appmaxSyncError?: string | null;
  gatewayOrderId?: string | null;
  customerDocument?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  addressLine1: string;
  addressLine2: string | null;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string | null;
  shippingModelId: string;
  shippingModel?: ShippingModel;
  currentStatus: ShipmentStatus;
  autoProgression: boolean;
  partnerHandoffEnabled: boolean;
  absentRetryEnabled: boolean;
  nextAttemptAt: string | null;
  attemptCount: number;
  estimatedMin: string;
  estimatedMax: string;
  internalNotes: string | null;
  orderCreatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  refundData?: RefundRequestData | null;
  items?: ShipmentItem[];
  events?: TrackingEvent[];
  scheduledEvents?: ScheduledEvent[];
}

export interface PublicTrackingData {
  trackingCode: string;
  countryCode: CountryCode;
  currentStatus: ShipmentStatus;
  createdAt: string;
  deliveredAt: string | null;
  estimatedMin: string;
  estimatedMax: string;
  contingencies: {
    partnerHandoffActive: boolean;
    absentRetryActive: boolean;
    nextAttemptAt: string | null;
    attemptCount: number;
  };
  shippingModel: {
    nameEs: string;
    badgeEs: string | null;
    isExpress: boolean;
    unit: ShippingUnit;
    minValue: number;
    maxValue: number;
  };
  recipient: {
    maskedName: string;
    maskedEmail: string;
    maskedAddress: string;
    neighborhood: string;
    city: string;
    state: string;
    postalCode: string | null;
  };
  items: {
    id: string;
    nameEs: string;
    imageUrl: string | null;
    variantLabel: string | null;
    quantity: number;
  }[];
  events: {
    id: string;
    statusCode: ShipmentStatus;
    titleEs: string;
    descriptionEs: string;
    locationLabel: string;
    occurredAt: string;
  }[];
  portal: {
    brandName: string;
    brandSubtitleEs: string;
    primaryColor: string;
    logoUrl: string | null;
    supportWhatsapp: string | null;
    supportEmail: string | null;
  };
  refund?: {
    protocolCode: string;
    status: RefundStatus;
    requestedAt: string;
    updatedAt: string;
    adminNoteEs?: string | null;
    approvedNoteEs?: string | null;
  } | null;
}
