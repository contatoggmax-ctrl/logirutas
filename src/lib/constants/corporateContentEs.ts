import { CountryCode } from '@/lib/types';

export type CorporateSectionId =
  | 'quienes-somos'
  | 'cobertura-paises'
  | 'protocolo-entregas'
  | 'glosario-faq'
  | 'terminos-condiciones'
  | 'politica-privacidad'
  | 'politica-reembolsos'
  | 'normativa-seguridad';

export interface CountryOperationInfoEs {
  code: CountryCode;
  nameEs: string;
  flag: string;
  officialUnitNameEs: string;
  timezoneLabelEs: string;
  guideFormatExample: string;
  guidePatternEs: string;
  nationalHubEs: string;
  regionalNodesEs: string[];
  coverageSummaryEs: string;
  territorialScopeEs: string;
  slaUrbanEs: string;
  slaRegionalEs: string;
  slaExtendedEs: string;
  privacyLawEs: string;
  customsAndPostalNoteEs: string;
}

export const PUBLIC_COUNTRY_ORDER: CountryCode[] = ['AR', 'CL', 'CO', 'MX'];

export const COUNTRY_OPERATIONS_ES: Record<CountryCode, CountryOperationInfoEs> = {
  AR: {
    code: 'AR',
    nameEs: 'Argentina',
    flag: '🇦🇷',
    officialUnitNameEs: 'División Operativa Cono Sur — República Argentina',
    timezoneLabelEs: 'Hora Oficial Argentina (ART · UTC-3)',
    guideFormatExample: 'ARDJJD3132',
    guidePatternEs: 'Prefijo AR + 4 caracteres alfabéticos + 4 dígitos verificadores',
    nationalHubEs: 'Planta Central de Clasificación Automatizada — Buenos Aires (AMBA)',
    regionalNodesEs: [
      'Centro Troncal Córdoba Capital (Región Centro)',
      'Nodo Logístico Rosario / Santa Fe (Litoral)',
      'Terminal de Distribución Mendoza (Región Cuyo)',
      'Planta Regional San Miguel de Tucumán & Salta (NOA)',
      'Centro Operativo Neuquén & Alto Valle (Patagonia Norte)'
    ],
    coverageSummaryEs: 'CABA, Gran Buenos Aires (AMBA) y las 23 provincias del territorio nacional',
    territorialScopeEs: '24 jurisdicciones nacionales · +1.850 localidades conectadas',
    slaUrbanEs: '24 a 48 horas hábiles (CABA y cordones AMBA)',
    slaRegionalEs: '3 a 6 días hábiles (Capitales provinciales y corredores troncales)',
    slaExtendedEs: '6 a 12 días hábiles (Localidades del interior y conexión interprovincial)',
    privacyLawEs:
      'Ley N.º 25.326 de Protección de los Datos Personales (Dirección Nacional de Protección de Datos Personales)',
    customsAndPostalNoteEs:
      'Operación sujeta a estándares nacionales de trazabilidad postal, control no intrusivo de paquetería comercial y distribución homologada de última milla.'
  },
  CL: {
    code: 'CL',
    nameEs: 'Chile',
    flag: '🇨🇱',
    officialUnitNameEs: 'División Operativa Andina — República de Chile',
    timezoneLabelEs: 'Hora Oficial de Chile Continental (CLT · UTC-4 / UTC-3)',
    guideFormatExample: 'CL94827104ST',
    guidePatternEs: 'Prefijo CL + 8 dígitos operativos + sufijo regional ST',
    nationalHubEs: 'Centro Logístico Metropolitano — Santiago de Chile (RM)',
    regionalNodesEs: [
      'Hub Portuario y Regional Valparaíso / Viña del Mar',
      'Terminal Troncal Concepción / Biobío (Zona Sur)',
      'Nodo Operativo Antofagasta (Macrozona Norte)',
      'Planta de Distribución La Serena / Coquimbo',
      'Centro Regional Temuco & Puerto Montt (Zona Austral)'
    ],
    coverageSummaryEs: 'Región Metropolitana y cobertura integral en las 16 regiones del país',
    territorialScopeEs: '16 regiones · +340 comunas habilitadas para reparto',
    slaUrbanEs: '24 a 48 horas hábiles (Gran Santiago y comunas urbanas RM)',
    slaRegionalEs: '2 a 5 días hábiles (Zona Central, Norte Chico y Biobío)',
    slaExtendedEs: '5 a 10 días hábiles (Extremo Norte, Araucanía, Los Lagos y zonas australes)',
    privacyLawEs:
      'Ley N.º 19.628 sobre Protección de la Vida Privada y normativa actualizada de tratamiento de datos personales',
    customsAndPostalNoteEs:
      'Clasificación automatizada por comuna de destino con integración a operadores regionales certificados para zonas extremas.'
  },
  CO: {
    code: 'CO',
    nameEs: 'Colombia',
    flag: '🇨🇴',
    officialUnitNameEs: 'División Operativa Región Andina & Caribe — República de Colombia',
    timezoneLabelEs: 'Hora Oficial de Colombia (COT · UTC-5)',
    guideFormatExample: 'CO73619284BG',
    guidePatternEs: 'Prefijo CO + 8 dígitos de despacho + sufijo troncal BG',
    nationalHubEs: 'Terminal Principal de Clasificación Logística — Bogotá D.C.',
    regionalNodesEs: [
      'Centro Regional Medellín & Valle de Aburrá (Antioquia)',
      'Planta de Distribución Cali & Suroccidente (Valle del Cauca)',
      'Nodo Troncal Caribe — Barranquilla & Cartagena',
      'Terminal Bucaramanga & Oriente Colombiano (Santander)',
      'Eje Cafetero — Pereira, Manizales & Armenia'
    ],
    coverageSummaryEs: 'Bogotá D.C. y red de distribución en los 32 departamentos nacionales',
    territorialScopeEs: '32 departamentos + Distrito Capital · +1.050 municipios',
    slaUrbanEs: '24 a 48 horas hábiles (Bogotá D.C., Medellín, Cali y áreas metropolitanas)',
    slaRegionalEs: '3 a 6 días hábiles (Ciudades principales e intermedias)',
    slaExtendedEs: '6 a 12 días hábiles (Municipios especiales y enlaces interdepartamentales)',
    privacyLawEs:
      'Ley Estatutaria 1581 de 2012 y Decreto 1377 de 2013 (Régimen General de Habeas Data y Protección de Datos)',
    customsAndPostalNoteEs:
      'Trazabilidad certificada desde recepción en plataforma troncal hasta entrega certificada en portería o domicilio.'
  },
  MX: {
    code: 'MX',
    nameEs: 'México',
    flag: '🇲🇽',
    officialUnitNameEs: 'División Operativa Norteamérica — Estados Unidos Mexicanos',
    timezoneLabelEs: 'Hora del Centro de México (CST · UTC-6)',
    guideFormatExample: 'MX81823477HA',
    guidePatternEs: 'Prefijo MX + 8 dígitos de control + identificador HA',
    nationalHubEs: 'Macrocentro de Clasificación Nacional — Ciudad de México y Valle de México',
    regionalNodesEs: [
      'Hub Industrial Noreste — Monterrey, Nuevo León',
      'Centro Regional Occidente — Guadalajara, Jalisco',
      'Plataforma Logística Bajío — Querétaro & León',
      'Terminal Centro-Sur — Puebla & Veracruz',
      'Nodo Sureste — Mérida, Yucatán'
    ],
    coverageSummaryEs: 'CDMX, Zona Metropolitana y las 32 entidades federativas de la República',
    territorialScopeEs: '32 estados · Cobertura por Código Postal (C.P.) urbano e interurbano',
    slaUrbanEs: '24 a 48 horas hábiles (CDMX, Área Metropolitana, Monterrey y Guadalajara)',
    slaRegionalEs: '3 a 5 días hábiles (Corredor Bajío, Centro y capitales estatales)',
    slaExtendedEs: '5 a 11 días hábiles (Zonas extendidas y enlaces regionales homologados)',
    privacyLawEs:
      'Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP)',
    customsAndPostalNoteEs:
      'Control óptico de códigos postales (SEPOMEX) con ruteo dinámico y confirmación digital en punto de entrega.'
  }
};

export interface CorporateArticleBlockEs {
  headingEs: string;
  paragraphsEs: string[];
  bulletsEs?: string[];
}

export interface CorporateSectionEs {
  id: CorporateSectionId;
  category: 'EMPRESA' | 'OPERACION' | 'LEGAL';
  shortTitleEs: string;
  fullTitleEs: string;
  subtitleEs: string;
  badgeEs: string;
  lastUpdatedEs: string;
  blocksEs: CorporateArticleBlockEs[];
}

export const CORPORATE_SECTIONS_ES: CorporateSectionEs[] = [
  {
    id: 'quienes-somos',
    category: 'EMPRESA',
    shortTitleEs: 'Quiénes Somos',
    fullTitleEs: 'Quiénes Somos — Infraestructura y Operación Logística Regional',
    subtitleEs:
      'Operador especializado en gestión de trazabilidad, clasificación automatizada y distribución de última milla para comercio electrónico en América Latina.',
    badgeEs: 'Perfil Institucional',
    lastUpdatedEs: 'Revisión institucional vigente · Ejercicio 2026',
    blocksEs: [
      {
        headingEs: '1. Misión e Infraestructura Operativa',
        paragraphsEs: [
          'Somos una organización logística dedicada a la coordinación integral de transporte de paquetería comercial, clasificación en centros de distribución regionales y entrega domiciliaria de última milla en los principales corredores económicos de América Latina.',
          'Nuestra plataforma tecnológica integra lectura óptica de códigos de barras en cada punto de transferencia, auditoría digital de rutas troncales y sincronización continua con comercios electrónicos y operadores regionales homologados, brindando visibilidad transparente desde la generación de la guía hasta la recepción efectiva en destino.'
        ]
      },
      {
        headingEs: '2. Capacidad Técnica y Estándares de Servicio',
        paragraphsEs: [
          'Operamos bajo arquitectura de red multicapa que combina plantas centrales de consolidación con agencias locales de distribución urbana, optimizando los tiempos de tránsito y reduciendo incidencias en zonas de alta densidad y localidades del interior.'
        ],
        bulletsEs: [
          'Trazabilidad punto a punto mediante eventos verificados en cada centro de clasificación y despacho.',
          'Cobertura activa y estandarizada en Argentina, Chile, Colombia y México con husos horarios locales.',
          'Protocolos estrictos de custodia física, integridad de embalaje y confidencialidad de datos del destinatario.',
          'Integración operativa con redes asociadas de transporte regional para garantizar alcance en el 100% de las jurisdicciones habilitadas.'
        ]
      },
      {
        headingEs: '3. Compromiso con la Confianza del Destinatario',
        paragraphsEs: [
          'Cada número de guía emitido en nuestro sistema constituye un registro único auditado que permite al comprador verificar en tiempo real la ubicación operativa de su envío, la ventana estimada de entrega y las medidas de contingencia aplicables sin intermediarios.'
        ]
      }
    ]
  },
  {
    id: 'cobertura-paises',
    category: 'OPERACION',
    shortTitleEs: 'Cobertura y Países',
    fullTitleEs: 'Red Logística Regional y Centros de Distribución por País',
    subtitleEs:
      'Seleccione una unidad nacional para consultar su planta central, nodos regionales, plazos de distribución y marco regulatorio local.',
    badgeEs: 'Red LATAM · AR · CL · CO · MX',
    lastUpdatedEs: 'Red troncal y última milla actualizada · 2026',
    blocksEs: [
      {
        headingEs: 'Arquitectura de Red Interconectada',
        paragraphsEs: [
          'Nuestra red logística opera con centros neurálgicos ubicados en las capitales y polos industriales de Argentina, Chile, Colombia y México. Cuando un pedido ingresa al sistema, se asigna automáticamente a la ruta óptima según el código postal, comuna, municipio o localidad del destinatario.',
          'En rutas interurbanas o zonas alejadas de las áreas metropolitanas principales, nuestro sistema ejecuta enlaces programados con transportadoras regionales homologadas bajo supervisión centralizada, manteniendo siempre el mismo número de guía para comodidad del destinatario.'
        ]
      }
    ]
  },
  {
    id: 'protocolo-entregas',
    category: 'OPERACION',
    shortTitleEs: 'Protocolo de Entregas',
    fullTitleEs: 'Protocolo Oficial de Distribución, Intentos de Entrega y Custodia',
    subtitleEs:
      'Normas operativas aplicables al reparto domiciliario, ausencias en destino, enlaces con transportadoras asociadas y custodia en agencia.',
    badgeEs: 'Operación de Última Milla',
    lastUpdatedEs: 'Manual Operativo de Distribución · Versión Vigente',
    blocksEs: [
      {
        headingEs: '1. Horarios y Modalidad de Reparto en Domicilio',
        paragraphsEs: [
          'Las entregas domiciliarias se efectúan en días hábiles dentro de la franja operativa estándar de cada jurisdicción (habitualmente entre las 08:30 y las 19:30 horas, pudiendo extenderse hasta las 21:00 horas en temporadas de alta demanda comercial).',
          'El paquete puede ser recibido en la dirección declarada por el titular de la compra o por una persona mayor de edad que se encuentre en el domicilio, portería o recepción autorizada, dejando constancia en el registro operativo de reparto.'
        ]
      },
      {
        headingEs: '2. Protocolo de Hasta Tres (3) Intentos de Entrega',
        paragraphsEs: [
          'En caso de no encontrarse nadie en el domicilio durante la primera visita del móvil de reparto, el envío no se cancela ni se devuelve de inmediato:'
        ],
        bulletsEs: [
          'Primer intento fallido: El paquete regresa en custodia segura a la agencia local de distribución correspondiente a la ciudad del destinatario.',
          'Reprogramación automática: El sistema agenda un nuevo intento de entrega para los siguientes días hábiles, actualizando la ventana estimada (+5 días hábiles de margen operativo).',
          'Ciclo completo: Se contemplan hasta tres (3) visitas operativas antes de iniciar el protocolo de retorno a origen o gestión administrativa.'
        ]
      },
      {
        headingEs: '3. Transferencia a Transportadora Regional Asociada (+24 h)',
        paragraphsEs: [
          'Para garantizar cobertura total en provincias, regiones o municipios fuera de los anillos metropolitanos primarios, determinados envíos realizan una conexión física entre nuestra red troncal y una transportadora regional homologada.',
          'Cuando ocurre esta transferencia, el historial de la guía registra el evento correspondiente y suma automáticamente un margen técnico de 24 horas al cálculo estimado de entrega para reflejar con exactitud el trasbordo interplanta.'
        ]
      }
    ]
  },
  {
    id: 'glosario-faq',
    category: 'OPERACION',
    shortTitleEs: 'Estados y Preguntas Frecuentes',
    fullTitleEs: 'Glosario Oficial de Estados de Guía y Preguntas Frecuentes',
    subtitleEs:
      'Guía clara para interpretar cada movimiento registrado en el historial operativo de su envío.',
    badgeEs: 'Información al Destinatario',
    lastUpdatedEs: 'Guía de Consulta Pública · 2026',
    blocksEs: [
      {
        headingEs: 'Significado de los Estados Oficiales de Seguimiento',
        paragraphsEs: [
          'Todos los eventos publicados en este portal responden a etapas estandarizadas del ciclo logístico:'
        ],
        bulletsEs: [
          'En preparación / Guía emitida: La orden comercial fue registrada electrónicamente, embalada y etiquetada con código único de trazabilidad.',
          'Despachado de origen: El paquete fue recolectado e ingresó formalmente a la red física de transporte.',
          'En tránsito troncal: El envío viaja entre centros regionales de consolidación hacia la provincia, estado o departamento de destino.',
          'Transferencia a transportadora asociada: Conexión operativa con un operador local homologado para cubrir el tramo regional final.',
          'En centro de distribución local: El envío arribó a la planta o agencia de la ciudad del destinatario y aguarda asignación a hoja de ruta.',
          'En reparto a domicilio: La unidad móvil se encuentra en circulación realizando las entregas del día en la zona del destinatario.',
          'Entregado: Recepción confirmada satisfactoriamente en el domicilio o punto autorizado.'
        ]
      },
      {
        headingEs: 'Preguntas Frecuentes del Comprador',
        paragraphsEs: [
          '¿Por qué mi nombre y dirección aparecen parcialmente ocultos con asteriscos en la pantalla de rastreo? — Por estricta seguridad antifraude y cumplimiento de las leyes de protección de datos personales de Argentina, Chile, Colombia y México. Cualquier persona que conozca el código de guía puede ver el avance logístico, pero nunca sus datos privados completos.',
          '¿Por qué mi guía no registra movimientos durante un tramo largo de viaje? — En rutas terrestres troncales de larga distancia o procesos de desaduanaje e internación nacional, el envío permanece precintado dentro de la unidad de transporte hasta su escaneo óptico en la siguiente planta de destino.',
          '¿Qué debo hacer si necesito gestionar una garantía o reembolso sobre mi pedido? — Directamente desde la página de seguimiento de su guía encontrará la opción oficial del Asistente Automatizado de Reembolsos, donde podrá registrar su protocolo verificando su titularidad de forma segura.'
        ]
      }
    ]
  },
  {
    id: 'terminos-condiciones',
    category: 'LEGAL',
    shortTitleEs: 'Términos y Condiciones',
    fullTitleEs: 'Términos y Condiciones Generales de Transporte y Trazabilidad',
    subtitleEs:
      'Marco contractual y condiciones operativas que regulan el servicio de consulta de guías, transporte de encomiendas y entrega de última milla.',
    badgeEs: 'Documento Legal',
    lastUpdatedEs: 'Texto Normativo Consolidado · Vigente 2026',
    blocksEs: [
      {
        headingEs: 'Artículo 1. Objeto y Alcance del Portal de Trazabilidad',
        paragraphsEs: [
          'El presente portal tiene por finalidad exclusiva proporcionar información actualizada sobre el estado operativo de los envíos comerciales confiados a nuestra red de distribución y operadores logísticos asociados en Argentina, Chile, Colombia y México.',
          'El acceso a la consulta pública mediante número de guía implica la aceptación plena de estos Términos y Condiciones, prohibiéndose el uso automatizado masivo, la extracción ilícita de datos o cualquier intento de vulnerar la seguridad informática de la plataforma.'
        ]
      },
      {
        headingEs: 'Artículo 2. Naturaleza de los Plazos Estimados de Entrega',
        paragraphsEs: [
          'Las fechas mínimas y máximas de entrega exhibidas en cada guía se calculan dinámicamente en función de la modalidad logística contratada por el comercio remitente (Express, Prioritario, Estándar o Internacional) y se expresan en horas o días hábiles.',
          'Dichos plazos revisten carácter estimativo operacional y pueden experimentar ajustes técnicos derivados de controles aduaneros o fiscales, condiciones meteorológicas adversas, cortes viales, alta estacionalidad comercial, trasbordos a redes regionales asociadas o ausencias en el domicilio de destino.'
        ]
      },
      {
        headingEs: 'Artículo 3. Exactitud de los Datos de Destino y Recepción',
        paragraphsEs: [
          'La información del domicilio de entrega (calle, numeración, piso/departamento, barrio, comuna o código postal) es suministrada directamente por el comprador al comercio vendedor en el momento de la transacción.',
          'La entrega efectuada en la dirección declarada en la guía, incluyendo recepción en conserjería, vigilancia o portería de edificios y conjuntos residenciales cuando así opere el inmueble, se considerará cumplida de plena conformidad.'
        ]
      },
      {
        headingEs: 'Artículo 4. Responsabilidad Comercial del Comercio Remitente',
        paragraphsEs: [
          'La relación de compraventa del producto, sus características técnicas, facturación y garantías comerciales corresponden al comercio electrónico donde se realizó la adquisición, actuando nuestra red en calidad de operador de logística, custodia en tránsito y trazabilidad.'
        ]
      }
    ]
  },
  {
    id: 'politica-privacidad',
    category: 'LEGAL',
    shortTitleEs: 'Política de Privacidad',
    fullTitleEs: 'Política de Privacidad, Confidencialidad y Protección de Datos Personales',
    subtitleEs:
      'Directrices corporativas de resguardo de identidad, enmascaramiento público y cumplimiento normativo en América Latina.',
    badgeEs: 'Privacidad & Habeas Data',
    lastUpdatedEs: 'Política Corporativa de Seguridad de la Información · 2026',
    blocksEs: [
      {
        headingEs: '1. Principio de Minimización y Enmascaramiento en Consulta Pública',
        paragraphsEs: [
          'Para proteger la privacidad e integridad física de los destinatarios frente a terceros no autorizados, nuestro sistema aplica técnicas automáticas de anonimización parcial en todas las pantallas públicas de seguimiento.',
          'En consecuencia, el nombre completo, correo electrónico y numeración exacta del domicilio aparecen parcialmente ocultos mediante caracteres de seguridad, exhibiéndose únicamente la localidad, ciudad y provincia/estado necesarios para confirmar la ruta geográfica del paquete.'
        ]
      },
      {
        headingEs: '2. Finalidad Exclusiva del Tratamiento de Datos',
        paragraphsEs: [
          'Los datos personales transmitidos por los comercios adheridos se utilizan única y exclusivamente para ejecutar la clasificación, transporte, notificación transaccional de avances de envío, entrega en domicilio y verificación antifraude en protocolos formales de reembolso.',
          'Bajo ninguna circunstancia comercializamos, cedemos ni compartimos bases de datos de destinatarios con fines publicitarios o ajenos a la operación logística.'
        ]
      },
      {
        headingEs: '3. Cumplimiento Normativo Multijurisdiccional',
        paragraphsEs: [
          'Nuestras políticas de seguridad criptográfica (TLS/HTTPS), control de accesos y retención limitada se encuentran alineadas con los marcos legales vigentes en cada jurisdicción donde operamos:'
        ],
        bulletsEs: [
          'República Argentina: Ley N.º 25.326 de Protección de los Datos Personales.',
          'República de Chile: Ley N.º 19.628 sobre Protección de la Vida Privada.',
          'República de Colombia: Ley Estatutaria 1581 de 2012 (Régimen de Habeas Data).',
          'Estados Unidos Mexicanos: Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP).'
        ]
      }
    ]
  },
  {
    id: 'politica-reembolsos',
    category: 'LEGAL',
    shortTitleEs: 'Política de Reembolsos',
    fullTitleEs: 'Política de Garantías Operativas, Devoluciones y Protocolo de Reembolsos',
    subtitleEs:
      'Procedimiento estandarizado de solicitud digital, auditoría antifraude de titularidad y plazos bancarios de acreditación.',
    badgeEs: 'Garantías & Auditoría',
    lastUpdatedEs: 'Normativa Financiera y de Garantías · 2026',
    blocksEs: [
      {
        headingEs: '1. Canal Digital Oficial Vinculado a la Guía',
        paragraphsEs: [
          'Toda solicitud vinculada a garantías de entrega, extravío operativo comprobado o devolución autorizada se gestiona de manera trazable a través del Asistente Automatizado de Reembolsos disponible dentro de la página individual de seguimiento de cada guía.',
          'Al completar la solicitud se emite un Código Único de Protocolo que permite auditar el expediente sin necesidad de gestiones telefónicas ni intermediarios externos.'
        ]
      },
      {
        headingEs: '2. Validación de Identidad y Titularidad Bancaria',
        paragraphsEs: [
          'Por normativa de prevención de fraude financiero en América Latina, los reembolsos aprobados solo pueden liquidarse a cuentas bancarias o medios de pago cuyo titular coincida exactamente con el documento oficial de identidad (DNI/CUIL en Argentina, RUT en Chile, Cédula en Colombia o CURP/CLABE en México) del comprador registrado.',
          'En casos donde los datos presenten inconsistencias, el departamento de auditoría podrá habilitar en la misma página de la guía un segundo Formulario Complementario de Seguridad antes de liberar los fondos.'
        ]
      },
      {
        headingEs: '3. Plazos de Análisis y Acreditación',
        paragraphsEs: [
          'Una vez ingresado el protocolo, el plazo estándar de análisis documental es de 24 a 48 horas hábiles. Tras emitirse la aprobación definitiva, la orden de acreditación financiera demora entre 24 y 72 horas hábiles según la cámara compensadora bancaria de cada país.'
        ]
      }
    ]
  },
  {
    id: 'normativa-seguridad',
    category: 'LEGAL',
    shortTitleEs: 'Normativa Postal y Seguridad',
    fullTitleEs: 'Normativa de Seguridad de Carga, Embalaje y Mercancías Prohibidas',
    subtitleEs:
      'Reglas técnicas de admisión de paquetes, inspección de seguridad e integridad en el transporte nacional e internacional.',
    badgeEs: 'Cumplimiento Postal',
    lastUpdatedEs: 'Reglamento de Seguridad Operativa · 2026',
    blocksEs: [
      {
        headingEs: '1. Control de Seguridad e Inspección No Intrusiva',
        paragraphsEs: [
          'Todos los bultos admitidos en nuestras plantas de clasificación están sujetos a controles de peso, cubicaje volumétrico e inspección mediante escáneres no intrusivos en cumplimiento de las normas aeronáuticas, viales y aduaneras aplicables.'
        ]
      },
      {
        headingEs: '2. Mercancías Restringidas y Prohibidas',
        paragraphsEs: [
          'Queda estrictamente prohibida la circulación en nuestra red de sustancias inflamables, explosivas, corrosivas, estupefacientes, dinero en efectivo, valores al portador, armas, fauna/flora protegida o cualquier artículo cuya tenencia o comercialización esté restringida por la legislación nacional del país de destino.'
        ]
      },
      {
        headingEs: '3. Integridad del Embalaje y Precintos',
        paragraphsEs: [
          'Recomendamos al destinatario verificar al momento de la recepción que el embalaje exterior no presente signos de violación estructural. Nuestros centros aplican etiquetas térmicas de alta adherencia con código único para preservar la cadena de custodia en todo el trayecto.'
        ]
      }
    ]
  }
];

export const FOOTER_LEGAL_LINKS_ES: Array<{ id: CorporateSectionId; labelEs: string }> = [
  { id: 'quienes-somos', labelEs: 'Quiénes Somos' },
  { id: 'cobertura-paises', labelEs: 'Cobertura Regional' },
  { id: 'protocolo-entregas', labelEs: 'Protocolo de Entregas' },
  { id: 'glosario-faq', labelEs: 'Preguntas Frecuentes' },
  { id: 'terminos-condiciones', labelEs: 'Términos y Condiciones' },
  { id: 'politica-privacidad', labelEs: 'Política de Privacidad' },
  { id: 'politica-reembolsos', labelEs: 'Política de Reembolsos' },
  { id: 'normativa-seguridad', labelEs: 'Normativa Postal' }
];
