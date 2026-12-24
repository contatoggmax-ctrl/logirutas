export interface ExportColumnDef {
  key: ExportColumnKey;
  label: string;
  header: string;
}

export type ExportColumnKey =
  | 'orderId'
  | 'gatewayOrderId'
  | 'shopifyOrderId'
  | 'trackingCode'
  | 'trackingLink'
  | 'customerName'
  | 'customerEmail'
  | 'customerPhone'
  | 'customerDocument'
  | 'products'
  | 'currentStatus'
  | 'country'
  | 'cityState'
  | 'address'
  | 'store'
  | 'createdAt';

export const EXPORT_COLUMNS: ExportColumnDef[] = [
  { key: 'orderId', label: 'ID / Nº do Pedido', header: 'ID_Pedido' },
  { key: 'gatewayOrderId', label: 'ID Appmax', header: 'ID_Appmax' },
  { key: 'shopifyOrderId', label: 'ID Interno Shopify', header: 'ID_Shopify' },
  { key: 'customerName', label: 'Nome do Cliente', header: 'Cliente' },
  { key: 'customerEmail', label: 'E-mail', header: 'Email' },
  { key: 'customerPhone', label: 'Telefone', header: 'Telefone' },
  { key: 'customerDocument', label: 'CPF / Documento', header: 'CPF_Documento' },
  { key: 'trackingCode', label: 'Código de Rastreio', header: 'Codigo_Rastreio' },
  { key: 'trackingLink', label: 'Link de Rastreio', header: 'Link_Rastreio' },
  { key: 'products', label: 'Produto(s)', header: 'Produtos' },
  { key: 'currentStatus', label: 'Status Atual', header: 'Status' },
  { key: 'country', label: 'País', header: 'Pais' },
  { key: 'cityState', label: 'Cidade / UF', header: 'Cidade_Estado' },
  { key: 'address', label: 'Endereço Completo', header: 'Endereco' },
  { key: 'store', label: 'Loja Shopify', header: 'Loja' },
  { key: 'createdAt', label: 'Data', header: 'Data' }
];

export const ALL_EXPORT_COLUMN_KEYS: ExportColumnKey[] = EXPORT_COLUMNS.map((c) => c.key);

export const DEFAULT_COMPLETE_COLUMNS: ExportColumnKey[] = [
  'orderId',
  'customerName',
  'customerEmail',
  'customerPhone',
  'customerDocument',
  'trackingCode',
  'trackingLink',
  'products',
  'currentStatus',
  'country',
  'cityState',
  'address',
  'store',
  'createdAt'
];
