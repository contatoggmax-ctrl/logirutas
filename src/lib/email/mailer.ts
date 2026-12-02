import nodemailer from 'nodemailer';
import { getPortalSettings, getShipmentById } from '@/lib/db/queries';
import { COUNTRIES } from '@/lib/constants/countries';
import { STATUS_METADATA } from '@/lib/constants/statuses';
import { formatFullDayEs, formatShortDateEs } from '@/lib/utils/dates';
import { EmailWorkspaceConfig, Shipment, ShipmentStatus } from '@/lib/types';

function createWorkspaceTransporter(cfg: EmailWorkspaceConfig) {
  const port = Number(cfg.smtpPort) || 465;
  const cleanPass = cfg.appPassword.replace(/\s+/g, '');
  return nodemailer.createTransport({
    host: cfg.smtpHost || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: {
      user: cfg.workspaceEmail.trim(),
      pass: cleanPass
    }
  });
}

function resolvePublicTrackUrl(baseUrl: string, trackingCode: string, fallbackOrigin?: string): string {
  const base =
    baseUrl?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    fallbackOrigin ||
    'http://localhost:3000';
  return `${base.replace(/\/$/, '')}/track/${encodeURIComponent(trackingCode)}`;
}

function shouldSendForStatus(cfg: EmailWorkspaceConfig, status: ShipmentStatus, isInitialCreate = false): boolean {
  if (!cfg.enabled || !cfg.workspaceEmail.trim() || !cfg.appPassword.trim()) {
    return false;
  }
  if (isInitialCreate) return cfg.triggers.onShipmentCreated;
  switch (status) {
    case 'PREPARING':
      return cfg.triggers.onShipmentCreated;
    case 'DISPATCHED':
    case 'IN_TRANSIT':
    case 'PARTNER_CARRIER_TRANSFER':
    case 'AT_DESTINATION_HUB':
    case 'DELAYED':
      return cfg.triggers.onTransitAndPartner;
    case 'OUT_FOR_DELIVERY':
      return cfg.triggers.onOutForDelivery;
    case 'DELIVERY_ATTEMPT_FAILED':
    case 'ADDRESS_ISSUE':
      return cfg.triggers.onAbsentRetry;
    case 'DELIVERED':
      return cfg.triggers.onDelivered;
    default:
      return true;
  }
}

export async function sendTestWorkspaceEmail(
  cfg: EmailWorkspaceConfig,
  toEmail: string,
  brandName: string
): Promise<{ messageId: string }> {
  if (!cfg.workspaceEmail.trim() || !cfg.appPassword.trim()) {
    throw new Error('Preencha o E-mail Google Workspace e a Senha de App (16 caracteres).');
  }

  const transporter = createWorkspaceTransporter(cfg);
  const displaySender = (cfg.senderName || brandName || 'Notificaciones de Envío').replace(/"/g, '');

  const subject = `Prueba de conexión SMTP — ${displaySender}`;
  const text = [
    `Hola,`,
    ``,
    `Esta es una confirmación automática de que su cuenta oficial de Google Workspace (${cfg.workspaceEmail}) está conectada correctamente con el sistema de seguimiento ${brandName}.`,
    ``,
    `Todos los avisos de envío saldrán directamente por los servidores autenticados de Google hacia la bandeja principal de sus clientes.`,
    ``,
    `Atentamente,`,
    displaySender
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f6f7f9; padding: 28px 16px; color: #0f172a;">
      <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
        <div style="padding: 18px 24px; border-bottom: 1px solid #e2e8f0; font-weight: 600; font-size: 15px;">
          ${displaySender}
        </div>
        <div style="padding: 24px; font-size: 14px; line-height: 1.6; color: #334155;">
          <p style="margin: 0 0 12px 0; font-weight: 600; color: #0f172a;">Conexión Google Workspace verificada correctamente</p>
          <p style="margin: 0 0 12px 0;">Su remitente corporativo <strong>${cfg.workspaceEmail}</strong> está activo y listo para enviar actualizaciones automáticas de rastreo en español a sus compradores en América Latina.</p>
        </div>
      </div>
    </div>
  `;

  const info = await transporter.sendMail({
    from: `"${displaySender}" <${cfg.workspaceEmail.trim()}>`,
    to: toEmail.trim(),
    bcc: cfg.bccEmail?.trim() || undefined,
    subject,
    text,
    html
  });

  return { messageId: info.messageId };
}

export async function sendShipmentUpdateEmail(options: {
  shipmentId: string;
  statusCode: ShipmentStatus;
  eventTitleEs?: string;
  eventDescriptionEs?: string;
  eventLocation?: string;
  isInitialCreate?: boolean;
  forceSend?: boolean;
  fallbackOrigin?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  try {
    const [settings, shipment] = await Promise.all([
      getPortalSettings(),
      getShipmentById(options.shipmentId)
    ]);

    if (!shipment || !shipment.customerEmail) {
      return { sent: false, reason: 'Sin correo de destinatario' };
    }

    const cfg = settings.emailConfig;
    if (
      !options.forceSend &&
      !shouldSendForStatus(cfg, options.statusCode, options.isInitialCreate)
    ) {
      return { sent: false, reason: 'Desactivado en configuración' };
    }

    if (!cfg.workspaceEmail.trim() || !cfg.appPassword.trim()) {
      return { sent: false, reason: 'Credenciales Google Workspace pendientes' };
    }

    const country = COUNTRIES[shipment.countryCode] || COUNTRIES.MX;
    const statusMeta = STATUS_METADATA[options.statusCode] || STATUS_METADATA.IN_TRANSIT;
    const displaySender = (
      cfg.senderName ||
      shipment.shopifyStoreLabel?.replace(/\s*\(Demo\)/i, '') ||
      settings.brandName
    ).replace(/"/g, '');

    const trackUrl = resolvePublicTrackUrl(
      settings.publicBaseUrl,
      shipment.trackingCode,
      options.fallbackOrigin
    );

    const latestEv = shipment.events?.[0];
    const headlineEs = options.eventTitleEs || latestEv?.titleEs || statusMeta.badgeEs;
    const detailEs =
      options.eventDescriptionEs ||
      latestEv?.descriptionEs ||
      'Se registró una actualización operativa en su envío.';
    const locationEs =
      options.eventLocation || latestEv?.locationLabel || `${shipment.city}, ${country.nameEs}`;

    const firstName = shipment.customerName.trim().split(/\s+/)[0] || shipment.customerName;
    const itemsSummary =
      (shipment.items || [])
        .map((i) => `${i.quantity}x ${i.productNameEsSnapshot}`)
        .join(', ') || 'Pedido online';

    const etaWindow = `${formatShortDateEs(shipment.estimatedMin, shipment.countryCode)} – ${formatShortDateEs(
      shipment.estimatedMax,
      shipment.countryCode
    )}`;

    const nextAttemptNotice =
      options.statusCode === 'DELIVERY_ATTEMPT_FAILED' && shipment.nextAttemptAt
        ? `Próximo intento en domicilio programado para: ${formatFullDayEs(
            shipment.nextAttemptAt,
            shipment.countryCode
          )} (En custodia: Agencia Local ${shipment.city}).`
        : '';

    const subject = options.isInitialCreate
      ? `Confirmación de envío y guía ${shipment.trackingCode} — ${displaySender}`
      : `Actualización de envío ${shipment.trackingCode}: ${statusMeta.badgeEs}`;

    const text = [
      `Hola ${firstName},`,
      ``,
      `Le informamos una actualización sobre su envío gestionado por ${settings.brandName}:`,
      ``,
      `N.º de guía: ${shipment.trackingCode}`,
      `Estado actual: ${headlineEs}`,
      `Detalle: ${detailEs}`,
      `Ubicación: ${locationEs}`,
      nextAttemptNotice ? `${nextAttemptNotice}` : null,
      options.statusCode !== 'DELIVERED' ? `Entrega estimada: ${etaWindow}` : null,
      `Contenido: ${itemsSummary}`,
      ``,
      `Consulte el seguimiento completo en línea:`,
      trackUrl,
      ``,
      `Atentamente,`,
      displaySender
    ]
      .filter((line) => line !== null)
      .join('\n');

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f6f7f9; padding: 28px 14px; color: #0f172a;">
        <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <div style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
            <span style="font-weight: 600; font-size: 15px; color: #0f172a;">${displaySender}</span>
            <span style="font-family: monospace; font-size: 12px; color: #64748b;">GUÍA ${shipment.trackingCode}</span>
          </div>

          <div style="padding: 24px; font-size: 14px; line-height: 1.55; color: #334155;">
            <p style="margin: 0 0 14px 0;">Hola <strong>${firstName}</strong>,</p>
            <p style="margin: 0 0 16px 0;">Se ha registrado un nuevo movimiento en el seguimiento de su pedido:</p>

            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin-bottom: 18px;">
              <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; font-weight: 600; margin-bottom: 4px;">
                Estado actual · ${country.nameEs}
              </div>
              <div style="font-size: 15px; font-weight: 600; color: #0f172a; margin-bottom: 6px;">
                ${headlineEs}
              </div>
              <div style="font-size: 13px; color: #475569; margin-bottom: 8px;">
                ${detailEs}
              </div>
              <div style="font-size: 12px; color: #64748b;">
                Ubicación: <strong>${locationEs}</strong>
              </div>
              ${
                nextAttemptNotice
                  ? `<div style="margin-top: 10px; padding: 8px 10px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 4px; font-size: 12px; color: #92400e;"><strong>${nextAttemptNotice}</strong></div>`
                  : ''
              }
            </div>

            <table style="width: 100%; border-collapse: collapse; font-size: 12px; color: #475569; margin-bottom: 20px;">
              <tr>
                <td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9;">Contenido</td>
                <td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9; text-align: right; font-weight: 600; color: #0f172a;">${itemsSummary}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9;">Destino</td>
                <td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9; text-align: right; color: #0f172a;">${shipment.neighborhood}, ${shipment.city}</td>
              </tr>
              ${
                options.statusCode !== 'DELIVERED'
                  ? `<tr>
                      <td style="padding: 6px 0;">Entrega estimada</td>
                      <td style="padding: 6px 0; text-align: right; font-weight: 600; color: #0f172a;">${etaWindow}</td>
                    </tr>`
                  : ''
              }
            </table>

            <div style="text-align: center; margin: 22px 0 8px 0;">
              <a href="${trackUrl}" style="display: inline-block; background-color: ${
      settings.primaryColor || '#0f172a'
    }; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 13px; padding: 11px 22px; border-radius: 6px;">
                Consultar seguimiento en línea
              </a>
            </div>
          </div>

          <div style="padding: 12px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; text-align: center;">
            ${settings.brandName} · Servicio de Trazabilidad Logística
          </div>
        </div>
      </div>
    `;

    const transporter = createWorkspaceTransporter(cfg);
    await transporter.sendMail({
      from: `"${displaySender}" <${cfg.workspaceEmail.trim()}>`,
      to: shipment.customerEmail.trim(),
      bcc: cfg.bccEmail?.trim() || undefined,
      replyTo: settings.supportEmail?.trim() || cfg.workspaceEmail.trim(),
      subject,
      text,
      html
    });

    return { sent: true };
  } catch (err) {
    console.error('[WorkspaceMailer Error]:', err);
    return {
      sent: false,
      reason: err instanceof Error ? err.message : 'Error SMTP'
    };
  }
}

export async function sendRefundStatusEmail(
  shipment: Shipment,
  fallbackOrigin?: string
): Promise<void> {
  try {
    const settings = await getPortalSettings();
    const cfg = settings.emailConfig;
    if (
      !cfg.enabled ||
      !cfg.triggers.onRefundUpdate ||
      !cfg.workspaceEmail.trim() ||
      !cfg.appPassword.trim() ||
      !shipment.refundData
    ) {
      return;
    }

    const rf = shipment.refundData;
    const displaySender = (cfg.senderName || settings.brandName).replace(/"/g, '');
    const trackUrl = resolvePublicTrackUrl(
      settings.publicBaseUrl,
      shipment.trackingCode,
      fallbackOrigin
    );
    const firstName = shipment.customerName.trim().split(/\s+/)[0] || shipment.customerName;

    const isApproved = rf.status === 'APPROVED';
    const isSecurityReq = rf.status === 'SECURITY_FORM_REQUIRED';

    const statusTitle = isApproved
      ? `Reembolso aprobado (${rf.protocolCode})`
      : isSecurityReq
        ? `Verificación de seguridad requerida (${rf.protocolCode})`
        : `Solicitud de reembolso recibida (${rf.protocolCode})`;

    const bodyMessage = isApproved
      ? 'Su reembolso ha sido aprobado. Por favor aguarde entre 24 y 72 horas para que el monto se acredite en su cuenta bancaria.'
      : isSecurityReq
        ? rf.adminNoteEs ||
          'Se requiere completar el formulario complementario de seguridad en la página de seguimiento para liberar su reembolso.'
        : 'Su formulario fue recibido y se encuentra en análisis administrativo (plazo de 24 a 48 horas hábiles).';

    const transporter = createWorkspaceTransporter(cfg);
    await transporter.sendMail({
      from: `"${displaySender}" <${cfg.workspaceEmail.trim()}>`,
      to: shipment.customerEmail.trim(),
      bcc: cfg.bccEmail?.trim() || undefined,
      subject: `${statusTitle} — Guía ${shipment.trackingCode}`,
      text: `Hola ${firstName},\n\n${bodyMessage}\n\nProtocolo: ${rf.protocolCode}\nGuía: ${shipment.trackingCode}\nAcceso directo: ${trackUrl}\n\nAtentamente,\n${displaySender}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f6f7f9; padding: 28px 14px; color: #0f172a;">
          <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
            <div style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; font-weight: 600; font-size: 15px;">
              ${displaySender} · Protocolo ${rf.protocolCode}
            </div>
            <div style="padding: 24px; font-size: 14px; line-height: 1.6; color: #334155;">
              <p style="margin: 0 0 12px 0;">Hola <strong>${firstName}</strong>,</p>
              <p style="margin: 0 0 16px 0; font-weight: 600; color: #0f172a;">${statusTitle}</p>
              <p style="margin: 0 0 20px 0;">${bodyMessage}</p>
              <a href="${trackUrl}" style="display: inline-block; background-color: #0f172a; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 13px; padding: 10px 20px; border-radius: 6px;">
                Abrir página de seguimiento
              </a>
            </div>
          </div>
        </div>
      `
    });
  } catch (err) {
    console.error('[WorkspaceMailer Refund Error]:', err);
  }
}
