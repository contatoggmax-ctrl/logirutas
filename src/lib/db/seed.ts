import crypto from 'node:crypto';
import { Client } from '@libsql/client';
import { hashPassword } from '@/lib/auth';
import { buildStatusTemplateEs } from '@/lib/constants/statuses';
import { calculateEstimatedDelivery } from '@/lib/utils/dates';
import { CountryCode, ShipmentStatus } from '@/lib/types';

export async function seedDatabaseIfNeeded(client: Client): Promise<void> {
  const existingSettings = await client.execute('SELECT id FROM portal_settings WHERE id = 1');
  if (existingSettings.rows.length > 0) {
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();

  // 1. Seed Default Admin
  const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@loja.com').trim().toLowerCase();
  const adminPass = process.env.INITIAL_ADMIN_PASSWORD || 'admin123';
  await client.execute({
    sql: `INSERT OR IGNORE INTO admins (id, name, email, password_hash, created_at)
          VALUES (?, ?, ?, ?, ?)`,
    args: [crypto.randomUUID(), 'Administrador LATAM', adminEmail, hashPassword(adminPass), nowIso]
  });

  // 2. Seed Portal White-Label Settings
  const defaultTemplateEs =
    'Hola {nombre}, le informamos que su envío ({producto}) ha sido registrado en {marca}.\n\nN.º de guía: {codigo}\nServicio: {plazo}\nSeguimiento en línea: {link}';

  await client.execute({
    sql: `INSERT OR IGNORE INTO portal_settings (
      id, brand_name, brand_subtitle_es, public_base_url, primary_color, logo_url,
      support_whatsapp, support_email, message_template_es, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      'LogiRutas',
      'Operador logístico y distribución de última milla en Latinoamérica',
      process.env.NEXT_PUBLIC_APP_URL || 'https://logirutas.com',
      '#0f172a',
      '/logo-logirutas.png',
      '+56900000000',
      'atencion@logirutas.com',
      defaultTemplateEs,
      nowIso
    ]
  });

  // 3. Seed Shipping Models (SLAs + Hybrid Auto-Progression Rules)
  const shippingModels = [
    {
      id: 'sla-express-24-48',
      namePt: 'Express 24 a 48 horas',
      nameEs: 'Express 24–48 h',
      badgeEs: 'Express 24–48 h',
      unit: 'hours',
      minValue: 24,
      maxValue: 48,
      isExpress: 1,
      autoRules: [
        { offsetHours: 2, statusCode: 'DISPATCHED' },
        { offsetHours: 6, statusCode: 'IN_TRANSIT' },
        { offsetHours: 14, statusCode: 'AT_DESTINATION_HUB' }
      ],
      sortOrder: 1
    },
    {
      id: 'sla-priority-3-5',
      namePt: 'Prioritário (3 a 5 dias úteis)',
      nameEs: 'Envío Prioritario (3 a 5 días hábiles)',
      badgeEs: 'Prioritario 3-5 días',
      unit: 'business_days',
      minValue: 3,
      maxValue: 5,
      isExpress: 0,
      autoRules: [
        { offsetHours: 8, statusCode: 'DISPATCHED' },
        { offsetHours: 28, statusCode: 'IN_TRANSIT' },
        { offsetHours: 54, statusCode: 'AT_DESTINATION_HUB' }
      ],
      sortOrder: 2
    },
    {
      id: 'sla-standard-6',
      namePt: 'Standard (6 dias úteis)',
      nameEs: 'Envío Estándar (6 días hábiles)',
      badgeEs: 'Estándar 6 días',
      unit: 'business_days',
      minValue: 5,
      maxValue: 6,
      isExpress: 0,
      autoRules: [
        { offsetHours: 18, statusCode: 'DISPATCHED' },
        { offsetHours: 48, statusCode: 'IN_TRANSIT' },
        { offsetHours: 96, statusCode: 'AT_DESTINATION_HUB' }
      ],
      sortOrder: 3
    },
    {
      id: 'sla-extended-15',
      namePt: 'Internacional / Estendido (15 dias úteis)',
      nameEs: 'Envío Internacional (12 a 15 días hábiles)',
      badgeEs: 'Internacional 15 días',
      unit: 'business_days',
      minValue: 12,
      maxValue: 15,
      isExpress: 0,
      autoRules: [
        { offsetHours: 48, statusCode: 'DISPATCHED' },
        { offsetHours: 144, statusCode: 'IN_TRANSIT' },
        { offsetHours: 264, statusCode: 'AT_DESTINATION_HUB' }
      ],
      sortOrder: 4
    }
  ];

  for (const sm of shippingModels) {
    await client.execute({
      sql: `INSERT OR IGNORE INTO shipping_models (
        id, name_pt, name_es, badge_es, unit, min_value, max_value,
        is_express, auto_rules_json, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      args: [
        sm.id,
        sm.namePt,
        sm.nameEs,
        sm.badgeEs,
        sm.unit,
        sm.minValue,
        sm.maxValue,
        sm.isExpress,
        JSON.stringify(sm.autoRules),
        sm.sortOrder
      ]
    });
  }

  // 4. Seed Demo Shopify Store Configs (example stores so multi-store UI shines immediately)
  const demoStoreMxId = 'store-demo-mx';
  const demoStoreClId = 'store-demo-cl';
  await client.execute({
    sql: `INSERT OR IGNORE INTO shopify_stores (
      id, store_label, shop_domain, default_country, access_token, webhook_secret,
      api_version, default_shipping_model_id, rate_mappings_json, is_active, last_sync_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, '2025-01', ?, ?, 1, ?, ?)`,
    args: [
      demoStoreMxId,
      'Loja México Oficial (Demo)',
      'mi-tienda-mx-demo.myshopify.com',
      'MX',
      'shpat_demo_configure_seu_token_aqui',
      'whsec_demo_mx_2026',
      'sla-express-24-48',
      JSON.stringify([
        { keyword: 'express', shippingModelId: 'sla-express-24-48' },
        { keyword: '24', shippingModelId: 'sla-express-24-48' },
        { keyword: 'gratis', shippingModelId: 'sla-standard-6' }
      ]),
      nowIso,
      nowIso
    ]
  });

  await client.execute({
    sql: `INSERT OR IGNORE INTO shopify_stores (
      id, store_label, shop_domain, default_country, access_token, webhook_secret,
      api_version, default_shipping_model_id, rate_mappings_json, is_active, last_sync_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, '2025-01', ?, ?, 1, ?, ?)`,
    args: [
      demoStoreClId,
      'Loja Chile Oficial (Demo)',
      'mi-tienda-cl-demo.myshopify.com',
      'CL',
      'shpat_demo_configure_seu_token_aqui',
      'whsec_demo_cl_2026',
      'sla-express-24-48',
      JSON.stringify([
        { keyword: '24', shippingModelId: 'sla-express-24-48' },
        { keyword: 'express', shippingModelId: 'sla-express-24-48' },
        { keyword: 'estandar', shippingModelId: 'sla-standard-6' }
      ]),
      nowIso,
      nowIso
    ]
  });

  // 5. Seed Catalog Products (Realistic Shopify E-commerce Products)
  const demoProducts = [
    {
      id: 'prod-zapatillas-orto',
      nameEs: 'Zapatillas Ortopédicas UltraComfort Pro™',
      internalNamePt: 'Tênis Ortopédico UltraComfort',
      sku: 'SHOE-ORTO-01',
      imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=80',
      variants: ['Negro - Talla 39', 'Negro - Talla 41', 'Gris - Talla 40', 'Azul - Talla 42']
    },
    {
      id: 'prod-smartwatch-vital',
      nameEs: 'Smartwatch VitalPro Serie 9 Resistente al Agua',
      internalNamePt: 'Smartwatch VitalPro Série 9',
      sku: 'WATCH-VP9',
      imageUrl: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80',
      variants: ['Negro Titanio', 'Plata Estelar', 'Pack 2 Unidades (Oferta)']
    },
    {
      id: 'prod-masajeador-cervical',
      nameEs: 'Masajeador Cervical Térmico Shiatsu 3D',
      internalNamePt: 'Massageador Cervical Térmico 3D',
      sku: 'MASS-3D-PRO',
      imageUrl: 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80',
      variants: ['Edición Bilingüe + Adaptador Auto', 'Estándar']
    },
    {
      id: 'prod-corrector-postura',
      nameEs: 'Corrector de Postura Magnético Invisible',
      internalNamePt: 'Corretor Postural Magnético',
      sku: 'POST-MAG-02',
      imageUrl: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=600&q=80',
      variants: ['Talla S/M', 'Talla L/XL', 'Kit Familiar 2x']
    }
  ];

  for (const p of demoProducts) {
    await client.execute({
      sql: `INSERT OR IGNORE INTO products (
        id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
        variants_json, is_active, created_at, updated_at
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, 1, ?, ?)`,
      args: [p.id, p.nameEs, p.internalNamePt, p.sku, p.imageUrl, JSON.stringify(p.variants), nowIso, nowIso]
    });
  }

  // 6. Seed 4 Realistic Demo Shipments (1 MX, 1 AR, 1 CL, 1 CO)
  interface DemoSeedShipment {
    id: string;
    trackingCode: string;
    countryCode: CountryCode;
    shopifyStoreId: string | null;
    shopifyOrderId: string | null;
    shopifyOrderNumber: string | null;
    shopifySyncStatus: 'MANUAL' | 'PENDING_APPROVAL' | 'SYNCED';
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    addressLine1: string;
    addressLine2: string | null;
    neighborhood: string;
    city: string;
    state: string;
    postalCode: string;
    shippingModelId: string;
    unit: 'hours' | 'business_days';
    minVal: number;
    maxVal: number;
    currentStatus: ShipmentStatus;
    hoursAgoCreated: number;
    productId: string;
    productName: string;
    productImg: string;
    variant: string;
    qty: number;
    notes: string;
    historySteps: { status: ShipmentStatus; hoursAgo: number }[];
  }

  const demoShipments: DemoSeedShipment[] = [
    {
      id: 'ship-demo-mx',
      trackingCode: 'MX81823477HA',
      countryCode: 'MX',
      shopifyStoreId: demoStoreMxId,
      shopifyOrderId: '5891023941',
      shopifyOrderNumber: '#1084',
      shopifySyncStatus: 'SYNCED',
      customerName: 'Carlos Eduardo Mendoza',
      customerEmail: 'carlos.mendoza88@gmail.com',
      customerPhone: '+525541239876',
      addressLine1: 'Av. Insurgentes Sur 1425',
      addressLine2: 'Depto 402',
      neighborhood: 'Colonia Del Valle',
      city: 'Ciudad de México',
      state: 'CDMX',
      postalCode: '03100',
      shippingModelId: 'sla-express-24-48',
      unit: 'hours',
      minVal: 24,
      maxVal: 48,
      currentStatus: 'OUT_FOR_DELIVERY',
      hoursAgoCreated: 20,
      productId: 'prod-zapatillas-orto',
      productName: 'Zapatillas Ortopédicas UltraComfort Pro™',
      productImg: demoProducts[0].imageUrl,
      variant: 'Negro - Talla 41',
      qty: 1,
      notes: 'Entregador local Juan (CDMX Sul) já pegou o pacote às 09h.',
      historySteps: [
        { status: 'PREPARING', hoursAgo: 20 },
        { status: 'DISPATCHED', hoursAgo: 17 },
        { status: 'IN_TRANSIT', hoursAgo: 11 },
        { status: 'AT_DESTINATION_HUB', hoursAgo: 5 },
        { status: 'OUT_FOR_DELIVERY', hoursAgo: 1 }
      ]
    },
    {
      id: 'ship-demo-ar',
      trackingCode: 'ARDJJD3132',
      countryCode: 'AR',
      shopifyStoreId: null,
      shopifyOrderId: null,
      shopifyOrderNumber: null,
      shopifySyncStatus: 'MANUAL',
      customerName: 'Lucía Valentina Fernández',
      customerEmail: 'lucia.fernandez.ba@hotmail.com',
      customerPhone: '+5491158234910',
      addressLine1: 'Av. Santa Fe 3250',
      addressLine2: 'Piso 7 B',
      neighborhood: 'Palermo',
      city: 'Buenos Aires',
      state: 'CABA',
      postalCode: 'C1425',
      shippingModelId: 'sla-express-24-48',
      unit: 'hours',
      minVal: 24,
      maxVal: 48,
      currentStatus: 'AT_DESTINATION_HUB',
      hoursAgoCreated: 16,
      productId: 'prod-smartwatch-vital',
      productName: 'Smartwatch VitalPro Serie 9 Resistente al Agua',
      productImg: demoProducts[1].imageUrl,
      variant: 'Negro Titanio',
      qty: 1,
      notes: 'Motoboy CABA vai sair às 14h para Palermo.',
      historySteps: [
        { status: 'PREPARING', hoursAgo: 16 },
        { status: 'DISPATCHED', hoursAgo: 13 },
        { status: 'AT_DESTINATION_HUB', hoursAgo: 3 }
      ]
    },
    {
      id: 'ship-demo-cl',
      trackingCode: 'CL94827104ST',
      countryCode: 'CL',
      shopifyStoreId: demoStoreClId,
      shopifyOrderId: '5891099120',
      shopifyOrderNumber: '#2041',
      shopifySyncStatus: 'PENDING_APPROVAL',
      customerName: 'Matías Ignacio Rojas',
      customerEmail: 'matias.rojas.cl@gmail.com',
      customerPhone: '+56987123456',
      addressLine1: 'Av. Providencia 2140',
      addressLine2: 'Oficina 32',
      neighborhood: 'Providencia',
      city: 'Santiago',
      state: 'Región Metropolitana',
      postalCode: '7500000',
      shippingModelId: 'sla-express-24-48',
      unit: 'hours',
      minVal: 24,
      maxVal: 48,
      currentStatus: 'PREPARING',
      hoursAgoCreated: 1,
      productId: 'prod-masajeador-cervical',
      productName: 'Masajeador Cervical Térmico Shiatsu 3D',
      productImg: demoProducts[2].imageUrl,
      variant: 'Edición Bilingüe + Adaptador Auto',
      qty: 1,
      notes: 'Importado via Webhook Shopify Chile — aguardando clique em Aprovar & Enviar.',
      historySteps: [{ status: 'PREPARING', hoursAgo: 1 }]
    },
    {
      id: 'ship-demo-co',
      trackingCode: 'CO73619284BG',
      countryCode: 'CO',
      shopifyStoreId: null,
      shopifyOrderId: null,
      shopifyOrderNumber: null,
      shopifySyncStatus: 'MANUAL',
      customerName: 'Camila Andrea Gómez',
      customerEmail: 'camila.gomez.med@gmail.com',
      customerPhone: '+573004518920',
      addressLine1: 'Carrera 43A # 14-52',
      addressLine2: 'Apto 803',
      neighborhood: 'El Poblado',
      city: 'Medellín',
      state: 'Antioquia',
      postalCode: '050021',
      shippingModelId: 'sla-standard-6',
      unit: 'business_days',
      minVal: 5,
      maxVal: 6,
      currentStatus: 'DELIVERED',
      hoursAgoCreated: 96,
      productId: 'prod-corrector-postura',
      productName: 'Corrector de Postura Magnético Invisible',
      productImg: demoProducts[3].imageUrl,
      variant: 'Kit Familiar 2x',
      qty: 2,
      notes: 'Pago na entrega confirmado pelo parceiro de Medellín.',
      historySteps: [
        { status: 'PREPARING', hoursAgo: 96 },
        { status: 'DISPATCHED', hoursAgo: 78 },
        { status: 'IN_TRANSIT', hoursAgo: 50 },
        { status: 'AT_DESTINATION_HUB', hoursAgo: 26 },
        { status: 'OUT_FOR_DELIVERY', hoursAgo: 8 },
        { status: 'DELIVERED', hoursAgo: 4 }
      ]
    }
  ];

  for (const s of demoShipments) {
    const createdDate = new Date(now.getTime() - s.hoursAgoCreated * 3600_000);
    const createdIso = createdDate.toISOString();
    const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(createdIso, {
      unit: s.unit,
      minValue: s.minVal,
      maxValue: s.maxVal
    });
    const deliveredAt =
      s.currentStatus === 'DELIVERED'
        ? new Date(now.getTime() - 4 * 3600_000).toISOString()
        : null;

    const shipInsert = await client.execute({
      sql: `INSERT OR IGNORE INTO shipments (
        id, tracking_code, country_code, shopify_store_id, shopify_order_id, shopify_order_number,
        shopify_sync_status, shopify_sync_error, shopify_fulfillment_id, customer_name, customer_email,
        customer_phone, address_line1, address_line2, neighborhood, city, state, postal_code,
        shipping_model_id, current_status, auto_progression, estimated_min, estimated_max,
        internal_notes, created_at, updated_at, delivered_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
      args: [
        s.id,
        s.trackingCode,
        s.countryCode,
        s.shopifyStoreId,
        s.shopifyOrderId,
        s.shopifyOrderNumber,
        s.shopifySyncStatus,
        s.customerName,
        s.customerEmail,
        s.customerPhone,
        s.addressLine1,
        s.addressLine2,
        s.neighborhood,
        s.city,
        s.state,
        s.postalCode,
        s.shippingModelId,
        s.currentStatus,
        estimatedMin,
        estimatedMax,
        s.notes,
        createdIso,
        nowIso,
        deliveredAt
      ]
    });

    if (shipInsert.rowsAffected === 0) {
      continue;
    }

    await client.execute({
      sql: `INSERT INTO shipment_items (
        id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        s.id,
        s.productId,
        s.productName,
        s.productImg,
        s.variant,
        s.qty
      ]
    });

    for (const ev of s.historySteps) {
      const evDate = new Date(now.getTime() - ev.hoursAgo * 3600_000 - Math.floor(Math.random() * 19) * 60_000);
      const tpl = buildStatusTemplateEs(ev.status, {
        countryCode: s.countryCode,
        city: s.city,
        state: s.state,
        neighborhood: s.neighborhood
      });
      await client.execute({
        sql: `INSERT INTO tracking_events (
          id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'SYSTEM', ?, ?)`,
        args: [
          crypto.randomUUID(),
          s.id,
          ev.status,
          tpl.titleEs,
          tpl.descriptionEs,
          tpl.locationLabel,
          evDate.toISOString(),
          evDate.toISOString()
        ]
      });
    }
  }
}
