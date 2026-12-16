/* ==========================================================================
   DATOS SIMULADOS
   Proyectos (lo que devolvería GetBacklog), accesos (Base de Accesos),
   catálogos y unas 60 agendas de tres gestores (algunas con historial de
   cambios). La bandeja de hoy de Camila Rojas parte vacía: aún no ha agendado
   nada. Las fechas son relativas a hoy para que el prototipo siempre tenga
   agendas pasadas, de hoy y futuras.
   Los campos de sistema (razón social, calle, comuna, región) van en
   mayúsculas, como llegan desde las plataformas de origen.
   ========================================================================== */
(function () {
  /* --- Fechas relativas ------------------------------------------------- */
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fecha(offset) {
    const d = new Date(hoy);
    d.setDate(d.getDate() + offset);
    return iso(d);
  }
  function marca(offset, hora) {
    return fecha(offset) + 'T' + hora;
  }
  // Fecha agendada: si cae en fin de semana o feriado, pasa al siguiente día hábil
  function habil(offset) {
    const d = new Date(hoy);
    d.setDate(d.getDate() + offset);
    while (d.getDay() === 0 || d.getDay() === 6 || FERIADOS.includes(iso(d))) d.setDate(d.getDate() + 1);
    return iso(d);
  }

  /* --- Catálogos (los mismos de la plataforma) -------------------------- */
  const ZONAS = Array.from({ length: 15 }, (_, i) => 'ZONA ' + (i + 1));
  const CLUSTERS = ['C1', 'C2']; // los elige el gestor; definen la fecha compromiso
  const SEGMENTOS = ['B2B', 'EMPRESAS', 'Grandes/Corporaciones', 'Mayorista', 'P2P', 'Pyme'];
  const TOPOLOGIAS = ['GPON', 'GPON (Revisar)', 'MICRO DESPLIEGUE', 'MMOO', 'P-P', 'P2P', 'UPGRADE'];
  // Feriados: no se puede agendar ni cuentan como días hábiles
  const FERIADOS = [
    '2026-09-18', '2026-09-19', '2026-10-12', '2026-10-31', '2026-11-01', '2026-12-08', '2026-12-25',
    '2027-01-01', '2027-04-02', '2027-04-03', '2027-05-01', '2027-05-21', '2027-06-21'
  ];

  /* --- Proyectos (GetBacklog) -------------------------------------------
     Información general: código (N.º de solución), razón social, nombre del
     proyecto, segmento, tipo de trabajo, topología y agencia.              */
  function p(id, codigo, razonSocial, nombre, segmento, tipo, topologia, agencia) {
    return { id, codigo, razonSocial, nombre, segmento, tipo, topologia, agencia };
  }
  const PROYECTOS = [
    p('P1', 'CHI-004741272-2', 'SOC PRO AYUDA DEL NIÑO LISIADO', 'HABILITACION CENTROS DE REHABILITACION TELETON 2026', 'Mayorista', 'HAB', 'P2P', ''),
    p('P2', 'CHI-004752118-1', 'FARMACIAS DEL VALLE S.A.', 'ENLACES DEDICADOS RED DE LOCALES ZONA CENTRO 36 MESES', 'Grandes/Corporaciones', 'HAB', 'GPON', 'AGENCIA SANTIAGO CENTRO'),
    p('P3', 'CHI-004760935-4', 'TRANSPORTES CORDILLERA SPA', 'AUMENTO DE VELOCIDAD SUCURSALES NORTE Y SUR', 'EMPRESAS', 'UPGRADE', 'UPGRADE', 'AGENCIA ANTOFAGASTA'),
    p('P4', 'CHI-004768201-0', 'CLINICA SAN RAFAEL', 'RED MPLS CLINICAS Y CENTROS MEDICOS 2026', 'Mayorista', 'HAB', 'MMOO', 'AGENCIA LAS CONDES'),
    p('P5', 'CHI-004771456-3', 'CONSTRUCTORA ANDES SUR S.A.', 'RENOVACION DE SERVICIOS DE COMUNICACIONES ANDES SUR 2026 24 MESES', 'EMPRESAS', 'TRASLADO', 'P-P', 'AGENCIA CONCEPCION'),
    p('P6', 'CHI-004779020-7', 'VIÑA SANTA MARTA LTDA.', 'BAJA DE SERVICIOS BODEGA SAN CLEMENTE', 'Pyme', 'BAJA', 'P2P', ''),
    p('P7', 'CHI-004783377-5', 'UNIVERSIDAD DEL PACIFICO', 'CONECTIVIDAD CAMPUS Y SEDES REGIONALES', 'Grandes/Corporaciones', 'HAB', 'MICRO DESPLIEGUE', 'AGENCIA RANCAGUA'),
    p('P8', 'CHI-004790642-9', 'RETAIL AUSTRAL SPA', 'ENLACES TIENDAS RETAIL AUSTRAL 2026 36 MESES', 'Mayorista', 'HAB', 'GPON', 'AGENCIA PUNTA ARENAS'),
    p('P9', 'CHI-004795510-2', 'BANCO REGIONAL DEL SUR', 'PLAN DE MINUTOS Y ENLACES SUCURSALES BANCO REGIONAL', 'Grandes/Corporaciones', 'UPGRADE', 'P-P', 'AGENCIA VALDIVIA')
  ];

  /* --- Accesos (Base de Accesos) ----------------------------------------
     Registro, tipo de servicio, ubicación, zona y contacto en sitio.       */
  function c(nombre, telefono, correo) { return { nombre, telefono, correo }; }
  function a(id, proyectoId, codigo, servicio, calle, numero, comuna, region, lat, lon, zona, contacto) {
    return { id, proyectoId, codigo, servicio, calle, numero, comuna, region, lat, lon, zona, contacto };
  }
  const ACCESOS = [
    a('A01', 'P1', '208481', 'SERVICIO', 'AV. ARGENTINA', '1157', 'CHILLAN', 'VIII REGION', '-36.606000', '-72.103000', 'ZONA 7', c('Gustavo Saldias', '939412174', 'cliente@cliente.cl')),
    a('A11', 'P2', '208512', 'ACCESO', 'AV. PROVIDENCIA', '2133', 'PROVIDENCIA', 'XIII REGION', '-33.421300', '-70.610700', 'ZONA 1', c('Daniela Muñoz', '981234471', 'dmunoz@farmaciasdelvalle.cl')),
    a('A12', 'P2', '208513', 'ACCESO', 'AV. IRARRAZAVAL', '3450', 'ÑUÑOA', 'XIII REGION', '-33.454700', '-70.594600', 'ZONA 1', c('Felipe Araya', '973452290', 'faraya@farmaciasdelvalle.cl')),
    a('A13', 'P2', '208514', 'SERVICIO', 'AV. LIBERTAD', '1120', 'VIÑA DEL MAR', 'V REGION', '-33.015300', '-71.550000', 'ZONA 3', c('Carolina Vega', '966120384', 'cvega@farmaciasdelvalle.cl')),
    a('A21', 'P3', '209870', 'ACCESO', 'CAMINO LO BOZA', '120', 'PUDAHUEL', 'XIII REGION', '-33.408900', '-70.765000', 'ZONA 2', c('Rodrigo Saavedra', '990215537', 'rsaavedra@tcordillera.cl')),
    a('A22', 'P3', '209871', 'ACCESO', 'AV. GRECIA', '1890', 'ANTOFAGASTA', 'II REGION', '-23.660000', '-70.398000', 'ZONA 5', c('Marcela Tapia', '954801176', 'mtapia@tcordillera.cl')),
    a('A23', 'P3', '209872', 'SERVICIO', 'RUTA 5 SUR KM 1020', 'S/N', 'PUERTO MONTT', 'X REGION', '-41.469300', '-72.942400', 'ZONA 8', c('Jorge Oyarzún', '', 'joyarzun@tcordillera.cl')),
    a('A31', 'P4', '210455', 'SERVICIO', 'AV. VITACURA', '5950', 'VITACURA', 'XIII REGION', '-33.390000', '-70.573000', 'ZONA 1', c('Andrés Fuenzalida', '227548800', 'soporte.ti@clinicasanrafael.cl')),
    a('A32', 'P4', '210456', 'ACCESO', 'AV. VICUÑA MACKENNA', '7110', 'LA FLORIDA', 'XIII REGION', '-33.522000', '-70.598000', 'ZONA 2', c('Paula Riquelme', '988773012', 'priquelme@clinicasanrafael.cl')),
    a('A41', 'P5', '211390', 'ACCESO', "O'HIGGINS", '940', 'CONCEPCION', 'VIII REGION', '-36.827000', '-73.050000', 'ZONA 7', c('Héctor Sandoval', '977106645', 'hsandoval@andessur.cl')),
    a('A42', 'P5', '211391', 'SERVICIO', 'AV. ALEMANIA', '0671', 'TEMUCO', 'IX REGION', '-38.736000', '-72.610000', 'ZONA 7', c('Valentina Catrileo', '962349981', 'vcatrileo@andessur.cl')),
    a('A43', 'P5', '211392', 'PLAN DE MINUTOS', 'AV. FRANCISCO DE AGUIRRE', '0350', 'LA SERENA', 'IV REGION', '-29.905000', '-71.256000', 'ZONA 4', c('Ignacio Rivera', '991562207', 'irivera@andessur.cl')),
    a('A44', 'P5', '210078', 'ACCESO', 'AV. PEDRO DE VALDIVIA', '1215', 'CONCEPCION', 'VIII REGION', '-36.840000', '-73.040000', 'ZONA 7', c('Héctor Sandoval', '977106645', 'hsandoval@andessur.cl')),
    a('A51', 'P6', '212020', 'SERVICIO', 'CAMINO A SAN CLEMENTE KM 8', 'S/N', 'TALCA', 'VII REGION', '-35.430000', '-71.580000', 'ZONA 6', c('Cristián Lagos', '955673340', 'clagos@vinasantamarta.cl')),
    a('A52', 'P6', '212021', 'ACCESO', 'AV. APOQUINDO', '4700', 'LAS CONDES', 'XIII REGION', '-33.410000', '-70.578000', 'ZONA 1', c('Fernanda Ortiz', '983407712', 'fortiz@vinasantamarta.cl')),
    a('A61', 'P7', '213102', 'ACCESO', "AV. LIBERTADOR BERNARDO O'HIGGINS", '1840', 'SANTIAGO', 'XIII REGION', '-33.447000', '-70.665000', 'ZONA 1', c('Tomás Bravo', '970214458', 'tbravo@upacifico.cl')),
    a('A62', 'P7', '213103', 'SERVICIO', 'AV. EINSTEIN', '0570', 'RANCAGUA', 'VI REGION', '-34.170000', '-70.740000', 'ZONA 6', c('Javiera Pino', '966501893', 'jpino@upacifico.cl')),
    a('A71', 'P8', '214460', 'ACCESO', 'AV. AMERICO VESPUCIO', '1501', 'CERRILLOS', 'XIII REGION', '-33.517000', '-70.718000', 'ZONA 2', c('Sebastián Molina', '993126604', 'smolina@retailaustral.cl')),
    a('A72', 'P8', '214461', 'ACCESO', 'AV. FREI', '01110', 'PUNTA ARENAS', 'XII REGION', '-53.130000', '-70.900000', 'ZONA 8', c('Constanza Barría', '977892215', 'cbarria@retailaustral.cl')),
    a('A73', 'P8', '214462', 'SERVICIO', 'AV. HEROES DE LA CONCEPCION', '2555', 'IQUIQUE', 'I REGION', '-20.240000', '-70.140000', 'ZONA 5', c('Matías Castillo', '951238890', 'mcastillo@retailaustral.cl')),
    a('A81', 'P9', '214930', 'PLAN DE MINUTOS', 'HUERFANOS', '1160', 'SANTIAGO', 'XIII REGION', '-33.439000', '-70.653000', 'ZONA 1', c('Patricio Henríquez', '223904100', 'phenriquez@bancoregionalsur.cl')),
    a('A82', 'P9', '214931', 'ACCESO', 'ARAUCO', '255', 'VALDIVIA', 'XIV REGION', '-39.814000', '-73.245000', 'ZONA 8', c('Lorena Schmidt', '', ''))
  ];
  ACCESOS.forEach((x, i) => { x.registro = i + 1; }); // N.º de registro en la Base de Accesos

  /* --- Agendas ----------------------------------------------------------
     t(id, acceso, díasDesdeHoy, inicio, fin, cluster, solicitud (días desde hoy), centro, extra)
     centro: estado de la carga en el Centro de operaciones
       'pendiente' | 'cargado' | 'revisar' | 'error'
       fecha: última integración · enAgenda: ya existe en Agenda de Red
     estadoAgenda: estado del trabajo que informa el Centro de operaciones
       '' (sin estado) | 'por agendar' | 'agendado' | 'en ejecucion' | 'finalizado' | 'suspendido'
     carga: errores de validación de la integración (solo en 'revisar')      */
  const GESTORES = ['Camila Rojas', 'Javier Paredes', 'Matías Fuentes']; // Camila Rojas es la usuaria del prototipo
  const estadoPorFecha = f => f < fecha(0) ? 'finalizado' : f === fecha(0) ? 'en ejecucion' : 'agendado';

  function t(id, accesoId, offset, inicio, fin, cluster, solicitud, centro, extra) {
    const ac = ACCESOS.find(x => x.id === accesoId);
    const pr = PROYECTOS.find(x => x.id === ac.proyectoId);
    centro = centro || extra.centro; // las de 'revisar' traen su centro en extra
    const base = {
      id,
      proyectoId: ac.proyectoId,
      accesoId,
      datos: { razonSocial: pr.razonSocial, segmento: pr.segmento, tipoTrabajo: pr.tipo, topologia: pr.topologia, agencia: pr.agencia, oc: '' },
      contacto: Object.assign({}, ac.contacto),
      ubicacion: { comuna: ac.comuna, region: ac.region, zona: ac.zona, calle: ac.calle, numero: ac.numero, lat: ac.lat, lon: ac.lon },
      agenda: { fecha: habil(offset), inicio, fin },
      solicitud: fecha(solicitud),
      cluster,
      comentario: '',
      historial: [], // { fecha, usuario, campo, antes, despues }
      centro: Object.assign({ mensaje: '', fecha: '', enAgenda: false }, centro),
      estadoAgenda: centro.estado === 'cargado' ? estadoPorFecha(habil(offset)) : '',
      carga: null,
      modificado: { usuario: 'Camila Rojas', fecha: marca(solicitud, '11:30') },
      creador: 'Camila Rojas' // gestor que la agendó (filtro "Mis agendas")
    };
    const ag = Object.assign(base, extra || {});
    // Sin creador explícito, la agendó quien la modificó por última vez
    if (!(extra && extra.creador)) ag.creador = ag.modificado.usuario;
    return ag;
  }
  const cargado = (dia, hora) => ({ estado: 'cargado', fecha: marca(dia, hora), enAgenda: true });
  const pendiente = { estado: 'pendiente' };
  function revisar(dia, hora, fila, errores) {
    return {
      centro: { estado: 'revisar', fecha: marca(dia, hora), enAgenda: false },
      carga: { archivo: 'agendas_pending.xlsx', fila, validacion: marca(dia, hora), errores }
    };
  }
  const h = (fecha, usuario, campo, antes, despues) => ({ fecha, usuario, campo, antes, despues });

  const TRABAJOS = [
    /* --- Bandeja de hoy de Camila: parte vacía; la llena con "Agendar nuevo trabajo" */

    /* --- De otros gestores, por cargar o para revisar: se ven con "Todas" */
    t(58, 'A44', 4, '09:00', '13:00', 'C1', 0, pendiente, { modificado: { usuario: 'Javier Paredes', fecha: marca(0, '09:40') } }),
    t(57, 'A22', 5, '14:00', '18:00', 'C2', 0, pendiente, { modificado: { usuario: 'Matías Fuentes', fecha: marca(0, '09:15') } }),
    t(56, 'A62', 4, '10:00', '12:00', 'C1', 0, pendiente, { modificado: { usuario: 'Javier Paredes', fecha: marca(0, '08:55') } }),
    t(55, 'A42', 3, '17:30', '19:30', 'C1', -1, null, Object.assign(revisar(-1, '16:20', 3, [
      { hoja: 'Carga', fila: 3, campo: 'Zona', motivo: 'Zona: utilizar ZONA 1, ZONA 2, etc.' }
    ]), { modificado: { usuario: 'Matías Fuentes', fecha: marca(-1, '16:05') } })),
    t(54, 'A23', 4, '09:00', '11:00', 'C2', -1, null, Object.assign(revisar(-1, '16:20', 5, [
      { hoja: 'Carga', fila: 5, campo: 'Teléfono', motivo: 'Teléfono: obligatorio. Usa 9 dígitos o +56 y 9 dígitos.' }
    ]), { modificado: { usuario: 'Javier Paredes', fecha: marca(-1, '15:50') } })),

    /* --- Cargadas hoy por otros gestores --------------------------------- */
    t(53, 'A32', 4, '09:00', '13:00', 'C2', 0, cargado(0, '08:10'), {
      modificado: { usuario: 'Javier Paredes', fecha: marca(0, '08:05') },
      comentario: 'Confirmar acceso a la sala técnica con el contacto.'
    }),
    t(52, 'A13', 2, '14:00', '18:00', 'C1', 0, cargado(0, '08:30'), {
      modificado: { usuario: 'Matías Fuentes', fecha: marca(0, '08:20') }
    }),
    t(51, 'A81', 3, '09:00', '11:00', 'C1', 0, cargado(0, '08:50'), {
      modificado: { usuario: 'Javier Paredes', fecha: marca(0, '08:40') }
    }),

    /* --- Histórico: cargadas en días anteriores -------------------------- */
    t(50, 'A52', -1, '10:00', '12:00', 'C1', -3, cargado(-2, '10:30'), {
      comentario: 'La cuadrilla no reportó el cierre del trabajo.', estadoAgenda: 'suspendido'
    }),
    t(49, 'A01', 2, '10:00', '23:59', 'C2', -4, cargado(-2, '11:40'), {
      comentario: 'habilitacion centro Teleton',
      modificado: { usuario: 'Matías Fuentes', fecha: marca(-2, '11:30') },
      historial: [
        h(marca(-2, '11:30'), 'Matías Fuentes', 'u_zona', 'ZONA 6', 'ZONA 7'),
        h(marca(-2, '11:30'), 'Matías Fuentes', 'comentario', '', 'habilitacion centro Teleton')
      ]
    }),
    t(48, 'A73', 1, '09:00', '11:00', 'C2', -3, cargado(-2, '09:20')),
    t(47, 'A61', 0, '14:00', '18:00', 'C1', -2, cargado(-1, '12:40'), {
      comentario: 'Site survey para puntos de acceso Wi-Fi.'
    }),
    t(46, 'A51', -1, '15:00', '17:00', 'C2', -6, cargado(-5, '10:00'), {
      comentario: 'Retiro de equipos por baja del servicio.'
    }),
    t(45, 'A43', 0, '09:00', '13:00', 'C1', -3, cargado(-2, '15:20'), {
      comentario: 'Cuadrilla en sitio desde las 08:50.'
    }),
    t(44, 'A42', 7, '09:00', '13:00', 'C2', -4, cargado(-1, '17:00'), {
      comentario: 'Reagendado a pedido del cliente por cierre de oficina.',
      modificado: { usuario: 'Camila Rojas', fecha: marca(-1, '16:45') },
      historial: [
        h(marca(-1, '16:45'), 'Camila Rojas', 'fecha', habil(3), habil(7))
      ]
    }),
    t(43, 'A41', -2, '09:00', '13:00', 'C1', -5, cargado(-4, '11:00'), {
      modificado: { usuario: 'Javier Paredes', fecha: marca(-4, '10:50') }
    }),
    t(42, 'A71', -3, '09:00', '13:00', 'C2', -8, cargado(-7, '09:40')),
    t(41, 'A12', 2, '09:00', '13:00', 'C1', -2, cargado(-1, '16:50'), {
      comentario: 'Instalación de CPE y prueba de enlace 1 Gbps.',
      // Contacto editado en la plataforma: distinto del de la Base de Accesos
      contacto: { nombre: 'Ana Lagos', telefono: '973452290', correo: 'alagos@farmaciasdelvalle.cl' },
      modificado: { usuario: 'Camila Rojas', fecha: marca(-1, '16:45') },
      historial: [
        h(marca(-1, '16:45'), 'Camila Rojas', 'c_nombre', 'Felipe Araya', 'Ana Lagos'),
        h(marca(-1, '16:45'), 'Camila Rojas', 'c_correo', 'faraya@farmaciasdelvalle.cl', 'alagos@farmaciasdelvalle.cl')
      ]
    }),
    ...anteriores()
  ];
  // La de Revisar por zona trae el valor tal como venía en el archivo
  TRABAJOS.find(x => x.id === 55).ubicacion.zona = 'ZONA7';

  /* --- Histórico más antiguo, generado: para revisar la paginación ------ */
  // En producción el histórico supera las 400 agendas; aquí bastan unas 40.
  function anteriores() {
    const ids = ACCESOS.map(x => x.id);
    const horarios = [['09:00', '13:00'], ['14:00', '18:00'], ['10:00', '12:00'], ['08:30', '12:30'], ['15:00', '17:00']];
    const notas = ['', 'Instalación de CPE y prueba de enlace.', '', 'Visita técnica de factibilidad.', '', 'Cambio de equipo por falla.'];
    return Array.from({ length: 40 }, (_, i) => {
      const solicitud = -10 - Math.floor(i * 1.5);   // cada 1 o 2 días hacia atrás
      const cluster = i % 3 === 0 ? 'C2' : 'C1';
      const [inicio, fin] = horarios[i % horarios.length];
      const gestor = GESTORES[i % GESTORES.length];
      return t(40 - i, ids[(i * 5) % ids.length], solicitud + 2 + (i % 4), inicio, fin, cluster, solicitud,
        cargado(solicitud + (i % 2), i % 2 ? '09:10' : '16:40'),
        { comentario: notas[i % notas.length], modificado: { usuario: gestor, fecha: marca(solicitud, '11:30') } });
    });
  }

  window.DATOS = { PROYECTOS, ACCESOS, TRABAJOS, ZONAS, CLUSTERS, SEGMENTOS, TOPOLOGIAS, FERIADOS, GESTORES, hoyISO: fecha(0) };
})();
