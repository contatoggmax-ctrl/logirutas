import { CountryCode } from '@/lib/types';

export interface RefundFormField {
  key: string;
  labelEs: string;
  labelPt: string;
  placeholderEs?: string;
  type: 'text' | 'email' | 'tel' | 'date' | 'select' | 'textarea';
  optionsEs?: string[];
  required: boolean;
  halfWidth?: boolean;
  mono?: boolean;
}

export interface RefundFormSection {
  titleEs: string;
  titlePt: string;
  fields: RefundFormField[];
}

export interface CountryRefundConfig {
  countryCode: CountryCode;
  currencyCode: string;
  documentSummaryPt: string;
  sections: RefundFormSection[];
  securityFields: RefundFormField[];
}

const COMMON_REASONS_ES = [
  'Demora superior al plazo estimado de entrega',
  'Desistimiento / Arrepentimiento de compra',
  'Producto recibido con daño o defecto',
  'Artículo diferente al solicitado en la orden',
  'Inconveniente con la dirección de entrega',
  'Otro motivo justificable'
];

const PAYMENT_METHODS_BY_COUNTRY: Record<CountryCode, string[]> = {
  MX: [
    'Tarjeta de Crédito',
    'Tarjeta de Débito',
    'Transferencia SPEI',
    'OXXO / Efectivo',
    'Mercado Pago México',
    'Pago contra entrega'
  ],
  CL: [
    'Tarjeta de Crédito (Webpay)',
    'Tarjeta de Débito / Redcompra',
    'Transferencia Bancaria / Khipu',
    'Mercado Pago Chile',
    'Pago contra entrega'
  ],
  CO: [
    'PSE / Débito Bancario',
    'Tarjeta de Crédito',
    'Nequi / Daviplata',
    'Efecty / Baloto',
    'Pago contra entrega'
  ],
  AR: [
    'Mercado Pago',
    'Tarjeta de Crédito',
    'Tarjeta de Débito',
    'Transferencia Bancaria / CBU',
    'Rapipago / Pago Fácil'
  ]
};

export const COUNTRY_REFUND_CONFIGS: Record<CountryCode, CountryRefundConfig> = {
  MX: {
    countryCode: 'MX',
    currencyCode: 'MXN',
    documentSummaryPt: 'CURP + Clave INE + CLABE Interbancaria (18 dígitos)',
    sections: [
      {
        titleEs: '1. Identificación Oficial del Titular (México)',
        titlePt: '1. Documentação Oficial (México)',
        fields: [
          {
            key: 'fullName',
            labelEs: 'Nombre completo (exacto según INE)',
            labelPt: 'Nome completo (INE)',
            placeholderEs: 'Ej. Carlos Eduardo Mendoza Ruiz',
            type: 'text',
            required: true
          },
          {
            key: 'curp',
            labelEs: 'CURP (18 caracteres)',
            labelPt: 'CURP (México)',
            placeholderEs: 'ABCD880101HDFRRL09',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'ineCode',
            labelEs: 'Clave de Elector / N.º INE',
            labelPt: 'Clave de Elector / INE',
            placeholderEs: 'MNDZCR88010109H100',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'rfc',
            labelEs: 'RFC con Homoclave (para registro contable)',
            labelPt: 'RFC Fiscal',
            placeholderEs: 'MERC880101XXX',
            type: 'text',
            required: false,
            halfWidth: true,
            mono: true
          },
          {
            key: 'birthDate',
            labelEs: 'Fecha de nacimiento',
            labelPt: 'Data de nascimento',
            type: 'date',
            required: true,
            halfWidth: true
          }
        ]
      },
      {
        titleEs: '2. Datos de Contacto y Domicilio Registrado',
        titlePt: '2. Contato e Endereço',
        fields: [
          {
            key: 'email',
            labelEs: 'Correo electrónico de la compra',
            labelPt: 'E-mail da compra',
            placeholderEs: 'cliente@correo.com',
            type: 'email',
            required: true,
            halfWidth: true
          },
          {
            key: 'phone',
            labelEs: 'Teléfono celular / WhatsApp (+52)',
            labelPt: 'Telefone / WhatsApp',
            placeholderEs: '+52 55 1234 5678',
            type: 'tel',
            required: true,
            halfWidth: true
          },
          {
            key: 'fullAddress',
            labelEs: 'Calle, número exterior e interior',
            labelPt: 'Endereço completo',
            placeholderEs: 'Av. Insurgentes Sur 1425, Int 402',
            type: 'text',
            required: true
          },
          {
            key: 'districtCity',
            labelEs: 'Colonia, Alcaldía/Municipio y Estado',
            labelPt: 'Colonia / Cidade / Estado',
            placeholderEs: 'Col. Del Valle, Benito Juárez, CDMX',
            type: 'text',
            required: true,
            halfWidth: true
          },
          {
            key: 'postalCode',
            labelEs: 'Código Postal (C.P.)',
            labelPt: 'Código Postal (C.P.)',
            placeholderEs: '03100',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          }
        ]
      },
      {
        titleEs: '3. Cuenta Bancaria para Devolución SPEI (México)',
        titlePt: '3. Dados Bancários SPEI (México)',
        fields: [
          {
            key: 'bankName',
            labelEs: 'Institución Bancaria',
            labelPt: 'Banco (México)',
            type: 'select',
            optionsEs: [
              'BBVA México',
              'Santander México',
              'Banorte',
              'Citibanamex',
              'HSBC México',
              'Scotiabank México',
              'Banco Azteca',
              'BanCoppel',
              'Nu México',
              'Mercado Pago'
            ],
            required: true,
            halfWidth: true
          },
          {
            key: 'clabe',
            labelEs: 'CLABE Interbancaria (18 dígitos)',
            labelPt: 'CLABE Interbancária (18 dígitos)',
            placeholderEs: '012180001234567890',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'accountHolder',
            labelEs: 'Nombre del titular de la cuenta bancaria',
            labelPt: 'Titular da conta',
            placeholderEs: 'Debe coincidir con el solicitante',
            type: 'text',
            required: true
          }
        ]
      },
      {
        titleEs: '4. Detalle de Compra y Motivo del Reembolso',
        titlePt: '4. Dados da Compra e Motivo',
        fields: [
          {
            key: 'paymentMethod',
            labelEs: 'Método de pago utilizado',
            labelPt: 'Método de pagamento',
            type: 'select',
            optionsEs: PAYMENT_METHODS_BY_COUNTRY.MX,
            required: true,
            halfWidth: true
          },
          {
            key: 'amountPaid',
            labelEs: 'Monto total pagado (MXN)',
            labelPt: 'Valor pago (MXN)',
            placeholderEs: 'Ej. $899.00 MXN',
            type: 'text',
            required: true,
            halfWidth: true
          },
          {
            key: 'reasonCategory',
            labelEs: 'Motivo principal de la solicitud',
            labelPt: 'Categoria do motivo',
            type: 'select',
            optionsEs: COMMON_REASONS_ES,
            required: true
          },
          {
            key: 'reasonDetails',
            labelEs: 'Descripción detallada del caso',
            labelPt: 'Descrição detalhada',
            placeholderEs: 'Explique detalladamente el motivo de su solicitud de reembolso...',
            type: 'textarea',
            required: true
          }
        ]
      }
    ],
    securityFields: [
      {
        key: 'confirmDocId',
        labelEs: 'Reconfirmación de CURP (18 caracteres)',
        labelPt: 'Reconfirmação de CURP',
        placeholderEs: 'ABCD880101HDFRRL09',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'paymentReference',
        labelEs: 'Folio / N.º de autorización o referencia del pago',
        labelPt: 'Referência / Comprovante do pagamento',
        placeholderEs: 'Ej. Folio SPEI o últimos 4 dígitos',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'confirmBankKey',
        labelEs: 'Reconfirmación exacta de CLABE Interbancaria (18 dígitos)',
        labelPt: 'Reconfirmação da CLABE (18 dígitos)',
        placeholderEs: 'Verifique los 18 dígitos sin espacios',
        type: 'text',
        required: true,
        mono: true
      },
      {
        key: 'secondaryPhone',
        labelEs: 'Teléfono alternativo y horario para validación de seguridad',
        labelPt: 'Telefone secundário e horário',
        placeholderEs: 'Ej. +52 55... (09:00 a 18:00 hs)',
        type: 'text',
        required: true
      },
      {
        key: 'securityClarification',
        labelEs: 'Aclaración complementaria de titularidad',
        labelPt: 'Esclarecimento complementar de segurança',
        placeholderEs: 'Confirme los datos solicitados por el departamento de auditoría...',
        type: 'textarea',
        required: true
      }
    ]
  },

  CL: {
    countryCode: 'CL',
    currencyCode: 'CLP',
    documentSummaryPt: 'RUT Chileno + N.º Série Cédula + CuentaRUT / Conta Bancária',
    sections: [
      {
        titleEs: '1. Identificación del Titular (Chile)',
        titlePt: '1. Documentação Oficial (Chile)',
        fields: [
          {
            key: 'fullName',
            labelEs: 'Nombre completo (según Cédula de Identidad)',
            labelPt: 'Nome completo',
            placeholderEs: 'Ej. Matías Ignacio Rojas Silva',
            type: 'text',
            required: true
          },
          {
            key: 'rut',
            labelEs: 'RUT del Titular (con guion y dígito verificador)',
            labelPt: 'RUT (Chile)',
            placeholderEs: '18.456.789-K',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'cedulaSerie',
            labelEs: 'N.º de Documento / Serie Cédula',
            labelPt: 'N.º de Série da Cédula',
            placeholderEs: 'Ej. 112.345.678',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'birthDate',
            labelEs: 'Fecha de nacimiento',
            labelPt: 'Data de nascimento',
            type: 'date',
            required: true,
            halfWidth: true
          },
          {
            key: 'phone',
            labelEs: 'Teléfono móvil (+56 9)',
            labelPt: 'Telefone (+56 9)',
            placeholderEs: '+56 9 8765 4321',
            type: 'tel',
            required: true,
            halfWidth: true
          }
        ]
      },
      {
        titleEs: '2. Correo y Dirección de Despacho en Chile',
        titlePt: '2. Contato e Endereço (Chile)',
        fields: [
          {
            key: 'email',
            labelEs: 'Correo electrónico de compra',
            labelPt: 'E-mail da compra',
            placeholderEs: 'cliente@correo.cl',
            type: 'email',
            required: true
          },
          {
            key: 'fullAddress',
            labelEs: 'Calle, numeración y Depto/Casa',
            labelPt: 'Rua, número e Depto',
            placeholderEs: 'Av. Providencia 2140, Depto 32',
            type: 'text',
            required: true
          },
          {
            key: 'comunaRegion',
            labelEs: 'Comuna y Región',
            labelPt: 'Comuna e Região',
            placeholderEs: 'Providencia, Región Metropolitana',
            type: 'text',
            required: true
          }
        ]
      },
      {
        titleEs: '3. Datos Bancarios para Transferencia (Chile)',
        titlePt: '3. Dados Bancários (Chile)',
        fields: [
          {
            key: 'bankName',
            labelEs: 'Banco receptor en Chile',
            labelPt: 'Banco no Chile',
            type: 'select',
            optionsEs: [
              'BancoEstado (CuentaRUT / Vista)',
              'Banco de Chile / Edwards',
              'Banco Santander Chile',
              'Banco BCI / MACH',
              'Scotiabank Chile',
              'Banco Itaú Chile',
              'Banco Falabella',
              'Mercado Pago / Tenpo'
            ],
            required: true,
            halfWidth: true
          },
          {
            key: 'accountType',
            labelEs: 'Tipo de cuenta',
            labelPt: 'Tipo de conta',
            type: 'select',
            optionsEs: ['Cuenta Vista / CuentaRUT', 'Cuenta Corriente', 'Cuenta de Ahorro'],
            required: true,
            halfWidth: true
          },
          {
            key: 'accountNumber',
            labelEs: 'Número de cuenta bancaria',
            labelPt: 'Número da conta',
            placeholderEs: 'Ej. 18456789 (sin dígito verificador si es CuentaRUT)',
            type: 'text',
            required: true,
            mono: true
          }
        ]
      },
      {
        titleEs: '4. Información del Pedido y Motivo',
        titlePt: '4. Dados do Pedido e Motivo',
        fields: [
          {
            key: 'paymentMethod',
            labelEs: 'Medio de pago utilizado',
            labelPt: 'Meio de pagamento',
            type: 'select',
            optionsEs: PAYMENT_METHODS_BY_COUNTRY.CL,
            required: true,
            halfWidth: true
          },
          {
            key: 'amountPaid',
            labelEs: 'Monto pagado (CLP)',
            labelPt: 'Valor pago (CLP)',
            placeholderEs: 'Ej. $29.990 CLP',
            type: 'text',
            required: true,
            halfWidth: true
          },
          {
            key: 'reasonCategory',
            labelEs: 'Causal de solicitud de reembolso',
            labelPt: 'Motivo principal',
            type: 'select',
            optionsEs: COMMON_REASONS_ES,
            required: true
          },
          {
            key: 'reasonDetails',
            labelEs: 'Detalle completo de la solicitud',
            labelPt: 'Descrição detalhada',
            placeholderEs: 'Indique los antecedentes completos de su solicitud...',
            type: 'textarea',
            required: true
          }
        ]
      }
    ],
    securityFields: [
      {
        key: 'confirmDocId',
        labelEs: 'Reconfirmación de RUT del Titular',
        labelPt: 'Reconfirmação do RUT',
        placeholderEs: '18.456.789-K',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'paymentReference',
        labelEs: 'Código de autorización Webpay / Comprobante de pago',
        labelPt: 'Comprovante / Código Webpay',
        placeholderEs: 'N.º de operación o últimos 4 dígitos',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'confirmBankKey',
        labelEs: 'Reconfirmación de Banco, Tipo y N.º de Cuenta',
        labelPt: 'Reconfirmação de Banco e Conta',
        placeholderEs: 'Ej. BancoEstado CuentaRUT N.º 18456789',
        type: 'text',
        required: true,
        mono: true
      },
      {
        key: 'secondaryPhone',
        labelEs: 'Teléfono secundario y horario hábil de contacto',
        labelPt: 'Telefone alternativo e horário',
        placeholderEs: '+56 9... (09:00 a 18:00 hs)',
        type: 'text',
        required: true
      },
      {
        key: 'securityClarification',
        labelEs: 'Declaración complementaria de verificación',
        labelPt: 'Declaração complementar',
        placeholderEs: 'Confirme la titularidad de la cuenta y los datos requeridos...',
        type: 'textarea',
        required: true
      }
    ]
  },

  CO: {
    countryCode: 'CO',
    currencyCode: 'COP',
    documentSummaryPt: 'Cédula de Ciudadanía (C.C.) + Banco / Nequi / Daviplata',
    sections: [
      {
        titleEs: '1. Identificación del Titular (Colombia)',
        titlePt: '1. Documentação Oficial (Colômbia)',
        fields: [
          {
            key: 'fullName',
            labelEs: 'Nombres y apellidos completos',
            labelPt: 'Nome completo',
            placeholderEs: 'Ej. Camila Andrea Gómez Restrepo',
            type: 'text',
            required: true
          },
          {
            key: 'docType',
            labelEs: 'Tipo de documento',
            labelPt: 'Tipo de documento',
            type: 'select',
            optionsEs: [
              'Cédula de Ciudadanía (C.C.)',
              'Cédula de Extranjería (C.E.)',
              'NIT Persona Natural',
              'PPT / Permiso por Protección Temporal'
            ],
            required: true,
            halfWidth: true
          },
          {
            key: 'cedulaNumber',
            labelEs: 'Número de documento (sin puntos)',
            labelPt: 'Número da Cédula',
            placeholderEs: '1020345678',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'docIssueDate',
            labelEs: 'Fecha de expedición del documento',
            labelPt: 'Data de expedição da Cédula',
            type: 'date',
            required: true,
            halfWidth: true
          },
          {
            key: 'phone',
            labelEs: 'Celular / WhatsApp (+57)',
            labelPt: 'Celular / WhatsApp (+57)',
            placeholderEs: '+57 300 456 7890',
            type: 'tel',
            required: true,
            halfWidth: true
          }
        ]
      },
      {
        titleEs: '2. Correo y Dirección de Entrega en Colombia',
        titlePt: '2. Contato e Endereço (Colômbia)',
        fields: [
          {
            key: 'email',
            labelEs: 'Correo electrónico registrado',
            labelPt: 'E-mail da compra',
            placeholderEs: 'cliente@correo.com',
            type: 'email',
            required: true
          },
          {
            key: 'fullAddress',
            labelEs: 'Dirección exacta (Calle / Carrera / N.º / Apto)',
            labelPt: 'Endereço completo',
            placeholderEs: 'Carrera 43A # 14-52, Apto 803',
            type: 'text',
            required: true
          },
          {
            key: 'barrioCityDept',
            labelEs: 'Barrio, Municipio/Ciudad y Departamento',
            labelPt: 'Bairro, Cidade e Departamento',
            placeholderEs: 'El Poblado, Medellín, Antioquia',
            type: 'text',
            required: true
          }
        ]
      },
      {
        titleEs: '3. Cuenta Bancaria o Billetera para Reembolso (Colombia)',
        titlePt: '3. Conta ou Carteira Digital (Colômbia)',
        fields: [
          {
            key: 'bankName',
            labelEs: 'Entidad financiera / Billetera',
            labelPt: 'Instituição / Carteira',
            type: 'select',
            optionsEs: [
              'Bancolombia',
              'Nequi',
              'Davivienda',
              'Daviplata',
              'Banco de Bogotá',
              'BBVA Colombia',
              'Scotiabank Colpatria',
              'Nu Colombia',
              'Lulo Bank'
            ],
            required: true,
            halfWidth: true
          },
          {
            key: 'accountType',
            labelEs: 'Tipo de producto',
            labelPt: 'Tipo de conta',
            type: 'select',
            optionsEs: [
              'Cuenta de Ahorros',
              'Cuenta Corriente',
              'Depósito de Bajo Monto (Nequi / Daviplata)'
            ],
            required: true,
            halfWidth: true
          },
          {
            key: 'accountNumber',
            labelEs: 'Número de cuenta o número celular Nequi/Daviplata',
            labelPt: 'Número da conta ou celular Nequi',
            placeholderEs: 'Ej. 3004567890 o N.º de cuenta ahorros',
            type: 'text',
            required: true,
            mono: true
          }
        ]
      },
      {
        titleEs: '4. Detalle del Pedido y Motivo del Reembolso',
        titlePt: '4. Dados do Pedido e Motivo',
        fields: [
          {
            key: 'paymentMethod',
            labelEs: 'Medio de pago de la compra',
            labelPt: 'Meio de pagamento',
            type: 'select',
            optionsEs: PAYMENT_METHODS_BY_COUNTRY.CO,
            required: true,
            halfWidth: true
          },
          {
            key: 'amountPaid',
            labelEs: 'Valor total pagado (COP)',
            labelPt: 'Valor pago (COP)',
            placeholderEs: 'Ej. $129.900 COP',
            type: 'text',
            required: true,
            halfWidth: true
          },
          {
            key: 'reasonCategory',
            labelEs: 'Motivo de la solicitud',
            labelPt: 'Motivo principal',
            type: 'select',
            optionsEs: COMMON_REASONS_ES,
            required: true
          },
          {
            key: 'reasonDetails',
            labelEs: 'Explicación detallada',
            labelPt: 'Descrição detalhada',
            placeholderEs: 'Describa el motivo completo para validación del área encargada...',
            type: 'textarea',
            required: true
          }
        ]
      }
    ],
    securityFields: [
      {
        key: 'confirmDocId',
        labelEs: 'Reconfirmación de N.º de Cédula del Titular',
        labelPt: 'Reconfirmação da Cédula',
        placeholderEs: '1020345678',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'paymentReference',
        labelEs: 'CUS PSE / Referencia de pago o comprobante',
        labelPt: 'Referência PSE / Comprovante',
        placeholderEs: 'Código de transacción o recaudo',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'confirmBankKey',
        labelEs: 'Reconfirmación de Entidad y N.º de Cuenta / Nequi',
        labelPt: 'Reconfirmação de Banco/Nequi e Conta',
        placeholderEs: 'Verifique que pertenezca al mismo titular de la Cédula',
        type: 'text',
        required: true,
        mono: true
      },
      {
        key: 'secondaryPhone',
        labelEs: 'Línea telefónica adicional y franja horaria',
        labelPt: 'Telefone secundário e horário',
        placeholderEs: '+57 3... (08:00 a 17:00 hs)',
        type: 'text',
        required: true
      },
      {
        key: 'securityClarification',
        labelEs: 'Observaciones adicionales de verificación',
        labelPt: 'Esclarecimentos adicionais',
        placeholderEs: 'Confirme la información requerida por auditoría...',
        type: 'textarea',
        required: true
      }
    ]
  },

  AR: {
    countryCode: 'AR',
    currencyCode: 'ARS',
    documentSummaryPt: 'DNI + CUIL/CUIT + CBU/CVU (22 dígitos) e Alias',
    sections: [
      {
        titleEs: '1. Identificación Fiscal y Personal (Argentina)',
        titlePt: '1. Documentação Oficial (Argentina)',
        fields: [
          {
            key: 'fullName',
            labelEs: 'Nombre y Apellido completo (según DNI)',
            labelPt: 'Nome e Sobrenome (DNI)',
            placeholderEs: 'Ej. Lucía Valentina Fernández',
            type: 'text',
            required: true
          },
          {
            key: 'dni',
            labelEs: 'N.º de DNI (sin puntos)',
            labelPt: 'DNI (Argentina)',
            placeholderEs: '38456789',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'cuil',
            labelEs: 'CUIL / CUIT (11 dígitos)',
            labelPt: 'CUIL / CUIT',
            placeholderEs: '27-38456789-4',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'birthDate',
            labelEs: 'Fecha de nacimiento',
            labelPt: 'Data de nascimento',
            type: 'date',
            required: true,
            halfWidth: true
          },
          {
            key: 'phone',
            labelEs: 'Teléfono celular / WhatsApp (+54 9)',
            labelPt: 'Telefone / WhatsApp (+54 9)',
            placeholderEs: '+54 9 11 5823 4910',
            type: 'tel',
            required: true,
            halfWidth: true
          }
        ]
      },
      {
        titleEs: '2. Contacto y Domicilio en Argentina',
        titlePt: '2. Contato e Domicílio (Argentina)',
        fields: [
          {
            key: 'email',
            labelEs: 'Correo electrónico de compra',
            labelPt: 'E-mail da compra',
            placeholderEs: 'cliente@correo.com.ar',
            type: 'email',
            required: true
          },
          {
            key: 'fullAddress',
            labelEs: 'Calle, altura, piso y departamento',
            labelPt: 'Rua, número, andar e depto',
            placeholderEs: 'Av. Santa Fe 3250, Piso 7 B',
            type: 'text',
            required: true
          },
          {
            key: 'localityProvince',
            labelEs: 'Barrio / Localidad, Provincia y CPA',
            labelPt: 'Bairro / Localidade, Província e CPA',
            placeholderEs: 'Palermo, CABA (C1425)',
            type: 'text',
            required: true
          }
        ]
      },
      {
        titleEs: '3. Datos Bancarios CBU / CVU para Reintegro (Argentina)',
        titlePt: '3. Dados CBU / CVU (Argentina)',
        fields: [
          {
            key: 'bankName',
            labelEs: 'Banco o Billetera Virtual',
            labelPt: 'Banco ou Carteira Virtual',
            type: 'select',
            optionsEs: [
              'Mercado Pago (CVU)',
              'Banco Nación',
              'Banco Galicia',
              'Santander Argentina',
              'BBVA Argentina',
              'Banco Macro',
              'Banco Provincia',
              'Brubank',
              'Ualá'
            ],
            required: true,
            halfWidth: true
          },
          {
            key: 'aliasCbu',
            labelEs: 'Alias Bancario / Virtual',
            labelPt: 'Alias Bancário',
            placeholderEs: 'ej. lucia.fernandez.mp',
            type: 'text',
            required: true,
            halfWidth: true,
            mono: true
          },
          {
            key: 'cbuCvu',
            labelEs: 'CBU o CVU (22 dígitos exactos)',
            labelPt: 'CBU ou CVU (22 dígitos)',
            placeholderEs: '0000003100012345678901',
            type: 'text',
            required: true,
            mono: true
          }
        ]
      },
      {
        titleEs: '4. Información del Pedido y Motivo del Reintegro',
        titlePt: '4. Dados do Pedido e Motivo',
        fields: [
          {
            key: 'paymentMethod',
            labelEs: 'Medio de pago utilizado',
            labelPt: 'Meio de pagamento',
            type: 'select',
            optionsEs: PAYMENT_METHODS_BY_COUNTRY.AR,
            required: true,
            halfWidth: true
          },
          {
            key: 'amountPaid',
            labelEs: 'Importe abonado (ARS)',
            labelPt: 'Valor pago (ARS)',
            placeholderEs: 'Ej. $45.900 ARS',
            type: 'text',
            required: true,
            halfWidth: true
          },
          {
            key: 'reasonCategory',
            labelEs: 'Motivo de solicitud de reintegro',
            labelPt: 'Motivo principal',
            type: 'select',
            optionsEs: COMMON_REASONS_ES,
            required: true
          },
          {
            key: 'reasonDetails',
            labelEs: 'Descripción detallada del reclamo',
            labelPt: 'Descrição detalhada',
            placeholderEs: 'Detalle el motivo completo de su solicitud...',
            type: 'textarea',
            required: true
          }
        ]
      }
    ],
    securityFields: [
      {
        key: 'confirmDocId',
        labelEs: 'Reconfirmación de DNI y CUIL/CUIT',
        labelPt: 'Reconfirmação de DNI e CUIL',
        placeholderEs: 'DNI / 20-XXXXXXXX-X',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'paymentReference',
        labelEs: 'N.º de operación Mercado Pago / Cupón de pago',
        labelPt: 'N.º da operação / Comprovante',
        placeholderEs: 'Ej. Operación #781239102',
        type: 'text',
        required: true,
        halfWidth: true,
        mono: true
      },
      {
        key: 'confirmBankKey',
        labelEs: 'Reconfirmación exacta de CBU / CVU (22 dígitos)',
        labelPt: 'Reconfirmação do CBU / CVU (22 dígitos)',
        placeholderEs: '22 dígitos correspondientes al titular del DNI',
        type: 'text',
        required: true,
        mono: true
      },
      {
        key: 'secondaryPhone',
        labelEs: 'Teléfono alternativo y horario de contacto',
        labelPt: 'Telefone alternativo e horário',
        placeholderEs: '+54 9 11... (09:00 a 18:00 hs)',
        type: 'text',
        required: true
      },
      {
        key: 'securityClarification',
        labelEs: 'Descargo / Aclaración de verificación de seguridad',
        labelPt: 'Esclarecimento de segurança',
        placeholderEs: 'Complete la información solicitada para validar la transferencia...',
        type: 'textarea',
        required: true
      }
    ]
  }
};

export function getFieldLabelPt(countryCode: CountryCode, key: string): string {
  const cfg = COUNTRY_REFUND_CONFIGS[countryCode] || COUNTRY_REFUND_CONFIGS.MX;
  for (const sec of cfg.sections) {
    const f = sec.fields.find((item) => item.key === key);
    if (f) return f.labelPt;
  }
  const sf = cfg.securityFields.find((item) => item.key === key);
  if (sf) return sf.labelPt;
  return key;
}
