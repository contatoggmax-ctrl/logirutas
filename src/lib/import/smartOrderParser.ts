import { normalizeCountryCode } from '@/lib/constants/countries';
import { CountryCode } from '@/lib/types';

export interface ParsedBulkOrder {
  tempId: string;
  orderNumber: string;
  gatewayOrderId: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  customerDocument: string | null;
  addressLine1: string;
  addressLine2: string | null;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string | null;
  countryCode: CountryCode;
  orderDateText: string | null;
  amountText: string | null;
  rawSnippet: string;
}

const NOISE_EXACT_LINES = new Set([
  'menu',
  'appmax',
  'max',
  'página inicial',
  'pagina inicial',
  'pedidos',
  'link',
  'link de pagamentos',
  'saque',
  'currency_exchange',
  'recuperar vendas',
  'redeem',
  'cashback max',
  'integrações',
  'integracoes',
  'aplicativos',
  'code',
  'api',
  'loyalty',
  'assinaturas',
  'relatórios',
  'relatorios',
  'tickets',
  'configurações',
  'configuracoes',
  'ajuda',
  'calendar_today',
  'insert_link',
  'question_mark',
  'attach_money',
  'edit',
  'visibility',
  'ler mais',
  'ver taxas',
  'ver pedidos do cliente',
  'adicionar identificador de tráfego',
  'adicionar identificador de trafego',
  'pagamento aprovado',
  'aprovado',
  'cartão de crédito',
  'cartao de credito'
]);

function stripWhatsAppPrefix(line: string): string {
  // Matches "[24/12/2026, 16:13:22] Dudu Igaming: ..." or "24/12/2026 16:13 - Nome: ..."
  return line
    .replace(/^\[?\d{1,2}\/\d{1,2}\/\d{2,4}[,\s]+\d{1,2}:\d{2}(?::\d{2})?\]?\s*(?:-\s*)?[^:\n]{1,60}:\s*/i, '')
    .trim();
}

function isNoiseLine(line: string): boolean {
  const clean = line.trim().toLowerCase();
  if (!clean) return true;
  if (NOISE_EXACT_LINES.has(clean)) return true;
  if (/^ip do cadastro:/i.test(clean)) return true;
  if (/^bin:\s*\d+/i.test(clean)) return true;
  if (/^cart[aã]o de cr[eé]dito/i.test(clean)) return true;
  if (/^pix$/i.test(clean)) return true;
  if (/^boleto$/i.test(clean)) return true;
  if (/^[•\-*]\s*(?:us\$|r\$|\$)/i.test(clean)) return true;
  return false;
}

function inferCountryFromText(text: string, fallback: CountryCode): CountryCode {
  const lower = text.toLowerCase();
  if (/\bargentina\b|buenos aires|c[oó]rdoba|mendoza|tucum[aá]n|corrientes|salta|neuqu[eé]n|santa fe|santa cruz|quilmes|\+54\b/.test(lower)) {
    return 'AR';
  }
  if (/\bm[eé]xico\b|cdmx|ciudad de m[eé]xico|guadalajara|monterrey|jalisco|nuevo le[oó]n|\+52\b/.test(lower)) {
    return 'MX';
  }
  if (/\bchile\b|santiago|valpara[ií]so|concepci[oó]n|regi[oó]n metropolitana|\+56\b/.test(lower)) {
    return 'CL';
  }
  if (/\bcol[oô]mbia\b|bogot[aá]|medell[ií]n|cali|barranquilla|antioquia|\+57\b/.test(lower)) {
    return 'CO';
  }
  return fallback;
}

function splitIntoOrderBlocks(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n');

  // Remove WhatsApp timestamp prefixes per line first so "Pedido #123" always sits cleanly at line start
  const cleanLines = normalized.split('\n').map(stripWhatsAppPrefix);
  const cleaned = cleanLines.join('\n');

  // Strategy 1: Split whenever a "Pedido #..." or "Order #..." header appears
  const pedidoMatches = [...cleaned.matchAll(/(?:^|\n)((?:Pedido|Order)\s*(?:#|Nº|No\.?|N°)?\s*[0-9A-Za-z-]{4,})/gi)];
  if (pedidoMatches.length > 0) {
    const blocks: string[] = [];
    for (let i = 0; i < pedidoMatches.length; i++) {
      const start = pedidoMatches[i].index! + (pedidoMatches[i][0].startsWith('\n') ? 1 : 0);
      const end = i + 1 < pedidoMatches.length ? pedidoMatches[i + 1].index! : cleaned.length;
      const slice = cleaned.slice(start, end).trim();
      if (slice) blocks.push(slice);
    }
    return blocks;
  }

  // Strategy 2: Explicit dividers (---, ===) or double-blank separated blocks containing emails/addresses
  const dividerSplit = cleaned
    .split(/\n\s*(?:-{3,}|={3,}|\n)\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b.length > 10);

  if (dividerSplit.length > 1) {
    return dividerSplit;
  }

  return cleaned.trim() ? [cleaned.trim()] : [];
}

function parseSingleBlock(
  blockText: string,
  index: number,
  defaultCountry: CountryCode
): ParsedBulkOrder | null {
  const rawLines = blockText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract Order / Appmax ID
  const orderMatch = blockText.match(/(?:Pedido|Order)\s*(?:#|Nº|No\.?|N°)?\s*([0-9A-Za-z-]{4,})/i);
  const rawOrderId = orderMatch?.[1]?.replace(/^#/, '').trim() || '';
  const isNumericAppmax = /^[0-9]{6,14}$/.test(rawOrderId);
  const gatewayOrderId = isNumericAppmax ? rawOrderId : rawOrderId || null;
  const orderNumber = rawOrderId ? `#${rawOrderId}` : `#IMP-${index + 1}`;

  // Extract Email anywhere in block
  const emailMatch = blockText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const customerEmail = emailMatch ? emailMatch[0].trim().toLowerCase() : '';

  // Extract Document (Documento / CPF / DNI / RUT / CURP)
  const docMatch = blockText.match(
    /(?:Documento|CPF|DNI|RUT|CURP|C[eé]dula|Doc)\s*[:#]?\s*([0-9.\-]{5,18})/i
  );
  const customerDocument = docMatch ? docMatch[1].replace(/\D/g, '') || docMatch[1].trim() : null;

  // Extract Phone (prefer lines starting with + or Telefone/Tel/WhatsApp/Cel)
  let customerPhone: string | null = null;
  for (const line of rawLines) {
    const labeledPhone = line.match(
      /^(?:Telefone|Tel[eé]fono|Tel|WhatsApp|Celular|Phone)\s*[:#]?\s*(.+)$/i
    );
    if (labeledPhone?.[1]) {
      customerPhone = labeledPhone[1].trim();
      break;
    }
    if (/^\+\d[\d\s().-]{7,}$/.test(line)) {
      customerPhone = line;
      break;
    }
  }
  if (!customerPhone) {
    const fallbackPhone = blockText.match(/\+\d{1,3}[\s.-]?\d[\d\s.-]{6,14}/);
    if (fallbackPhone) customerPhone = fallbackPhone[0].trim();
  }

  // Extract Date & Amount for preview convenience
  const dateMatch = blockText.match(/\d{2}\/\d{2}\/\d{4}(?:,?\s*(?:às|as)?\s*\d{2}:\d{2})?/i);
  const orderDateText = dateMatch ? dateMatch[0].trim() : null;
  const amountMatch = blockText.match(/(?:US\$|R\$|\$|ARS|MXN|CLP|COP)\s*[\d.,]+/i);
  const amountText = amountMatch ? amountMatch[0].trim() : null;

  // Extract Section: Cliente
  let customerName = '';
  const clienteIdx = rawLines.findIndex((l) => /^Cliente$/i.test(l));
  if (clienteIdx >= 0) {
    for (let i = clienteIdx + 1; i < rawLines.length; i++) {
      const cand = rawLines[i];
      if (/^Entrega$/i.test(cand) || /^Pagamento$/i.test(cand)) break;
      if (isNoiseLine(cand)) continue;
      if (cand.includes('@')) continue;
      if (/^\+?\d[\d\s().-]{6,}$/.test(cand)) continue;
      if (/^(?:Documento|CPF|DNI|Nome|Cliente)\s*:/i.test(cand)) {
        const afterColon = cand.split(':').slice(1).join(':').trim();
        if (afterColon) {
          customerName = afterColon;
          break;
        }
        continue;
      }
      customerName = cand;
      break;
    }
  }

  // Fallback for labeled/random formats: "Nome: ...", "Cliente: ...", or line just before email
  if (!customerName) {
    for (const line of rawLines) {
      const m = line.match(/^(?:Nome|Nombre|Cliente)\s*:\s*(.+)$/i);
      if (m?.[1] && !m[1].includes('@')) {
        customerName = m[1].trim();
        break;
      }
    }
  }
  if (!customerName && customerEmail) {
    const emailLineIdx = rawLines.findIndex((l) => l.toLowerCase().includes(customerEmail));
    for (let i = emailLineIdx - 1; i >= 0; i--) {
      const cand = rawLines[i];
      if (isNoiseLine(cand) || /^Cliente$/i.test(cand) || /^Pedido/i.test(cand) || /^Loja:/i.test(cand)) {
        continue;
      }
      customerName = cand;
      break;
    }
  }

  // Extract Section: Entrega
  let addressLine1 = '';
  let addressLine2: string | null = null;
  let city = '';
  let state = '';
  let postalCode: string | null = null;
  let detectedCountryRaw = '';

  const entregaIdx = rawLines.findIndex((l) => /^(?:Entrega|Endere[cç]o|Direcci[oó]n)$/i.test(l));
  const entregaLines: string[] = [];
  if (entregaIdx >= 0) {
    for (let i = entregaIdx + 1; i < rawLines.length; i++) {
      const cand = rawLines[i];
      if (/^(?:Pagamento|Payment|Ler mais|Pedido|cart[aã]o|bin:)/i.test(cand)) break;
      if (isNoiseLine(cand)) continue;
      entregaLines.push(cand);
    }
  }

  // Process Entrega lines
  for (const line of entregaLines) {
    const cpMatch = line.match(/^(?:CP|CEP|C\.P\.?|C[oó]digo Postal)\s*[:#]?\s*([0-9A-Za-z-\s]+)$/i);
    if (cpMatch?.[1]) {
      postalCode = cpMatch[1].trim();
      continue;
    }

    if (/^(?:Argentina|M[eé]xico|Mexico|Chile|Col[oô]mbia|Colombia)$/i.test(line)) {
      detectedCountryRaw = line;
      continue;
    }

    // Check City/State slash format e.g. "Ezpeleta/Buenos Aires (provincia)"
    if (line.includes('/') && !/\d{2}\/\d{2}\/\d{4}/.test(line)) {
      const slashIdx = line.indexOf('/');
      const left = line.slice(0, slashIdx).trim();
      const right = line
        .slice(slashIdx + 1)
        .replace(/\s*\(provincia\)\s*/gi, '')
        .trim();
      if (left && right && !city) {
        city = left;
        state = right;
        continue;
      }
    }

    if (!addressLine1) {
      addressLine1 = line;
    } else if (!addressLine2) {
      addressLine2 = line;
    }
  }

  // Fallback labeled fields if not inside Appmax "Entrega" block
  if (!addressLine1) {
    const addrMatch = blockText.match(/(?:Endere[cç]o|Direcci[oó]n|Rua)\s*:\s*([^\n]+)/i);
    if (addrMatch?.[1]) addressLine1 = addrMatch[1].trim();
  }
  if (!postalCode) {
    const cpAny = blockText.match(/(?:CP|CEP|C\.P\.?)\s*:\s*([0-9A-Za-z-]{4,12})/i);
    if (cpAny?.[1]) postalCode = cpAny[1].trim();
  }
  if (!city) {
    const cityMatch = blockText.match(/(?:Cidade|Ciudad)\s*:\s*([^\n]+)/i);
    if (cityMatch?.[1]) city = cityMatch[1].trim();
  }
  if (!state) {
    const stateMatch = blockText.match(/(?:Estado|Provincia|Regi[oó]n)\s*:\s*([^\n]+)/i);
    if (stateMatch?.[1]) state = stateMatch[1].trim();
  }

  // Must have at least an email or a name + address/orderId to consider valid
  if (!customerEmail && !customerName) {
    return null;
  }

  const countryCode = detectedCountryRaw
    ? normalizeCountryCode(detectedCountryRaw, defaultCountry)
    : inferCountryFromText(blockText, defaultCountry);

  const safeCity = city || state || 'Capital';
  const safeState = state || city || countryCode;
  const safeAddress1 = addressLine1 || 'Dirección confirmada en pedido';
  const neighborhood = addressLine2 || safeCity;

  return {
    tempId: `${index}-${rawOrderId || customerEmail || 'order'}`,
    orderNumber,
    gatewayOrderId,
    customerName: customerName || 'Cliente',
    customerEmail: customerEmail || 'cliente@comprador.com',
    customerPhone,
    customerDocument,
    addressLine1: safeAddress1,
    addressLine2,
    neighborhood,
    city: safeCity,
    state: safeState,
    postalCode,
    countryCode,
    orderDateText,
    amountText,
    rawSnippet: rawLines.slice(0, 4).join(' • ')
  };
}

export function parseMessyOrdersText(
  rawText: string,
  defaultCountry: CountryCode = 'AR'
): ParsedBulkOrder[] {
  const blocks = splitIntoOrderBlocks(rawText);
  const parsed: ParsedBulkOrder[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < blocks.length; i++) {
    const order = parseSingleBlock(blocks[i], i, defaultCountry);
    if (!order) continue;

    // Deduplicate identical orders accidentally pasted twice
    const dedupKey = order.gatewayOrderId
      ? `gw:${order.gatewayOrderId}`
      : `em:${order.customerEmail}|${order.customerName.toLowerCase()}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    parsed.push(order);
  }

  return parsed;
}
