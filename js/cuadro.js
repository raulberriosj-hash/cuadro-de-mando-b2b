/* ==========================================================================
   CUADRO DE MANDO · Agenda de red
   Genera un histórico simulado de solicitudes con los mismos proyectos,
   accesos, zonas, clusters y feriados de la maqueta (js/data.js) y calcula
   cada indicador a partir de él, así que los filtros recalculan todo.

   Definiciones usadas (para revisarlas con negocio):
   · Compromiso de volumen: todas las agendas ejecutadas, sobre el volumen
     comprometido por proyecto y día hábil.
   · Agenda específica: lo mismo, sin contar las agendas adicionales (creadas
     y ejecutadas el mismo día). Se comparan entre sí: si el volumen cumple y
     la agenda específica no, el compromiso se está cubriendo con adicionales.
   · SLA 2 / 4 días hábiles: agendas C1 / C2 ejecutadas a más tardar en su
     fecha compromiso (fecha agendada + 2 o 4 días hábiles).
   · Vencidas: sin ejecutar y con fecha compromiso ya pasada (al día de hoy).
   · Próximas a vencer: sin ejecutar y con compromiso hoy o el siguiente día hábil.
   · Cumplimiento de lo agendado: ejecutadas sobre agendas con fecha ya cumplida.
   ========================================================================== */
(function () {
  'use strict';
  const D = window.DATOS;
  const $ = (s, c) => (c || document).querySelector(s);
  const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ------------------------------------------------------------------------
     1. Calendario hábil (sin fines de semana ni feriados)
     ------------------------------------------------------------------------ */
  // js/datos-reales.js existe solo en el computador de trabajo (Git lo ignora). Si está, el tablero parte con esos datos
  // y "hoy" es el día del archivo; si no está, usa el histórico simulado.
  const REALES = window.DATOS_REALES || null;
  const HOY = REALES ? REALES.fecha : D.hoyISO;
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const aFecha = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const esHabil = d => d.getDay() !== 0 && d.getDay() !== 6 && !D.FERIADOS.includes(iso(d));

  const HAB = [];          // días hábiles en orden
  const ORD = {};          // fecha → n.º de día hábil (los no hábiles toman el siguiente)
  (function () {
    const d = aFecha(HOY); d.setDate(d.getDate() - 300);
    const fin = aFecha(HOY); fin.setDate(fin.getDate() + 60);
    const pend = [];
    for (; d <= fin; d.setDate(d.getDate() + 1)) {
      const s = iso(d);
      if (esHabil(d)) { HAB.push(s); pend.forEach(p => { ORD[p] = HAB.length - 1; }); pend.length = 0; ORD[s] = HAB.length - 1; }
      else pend.push(s);
    }
  })();
  const H = ORD[HOY];                       // hoy, como n.º de día hábil
  const hoyHabil = HAB[H] === HOY;
  const ordDe = s => ORD[s];
  const restarDias = (s, n) => { const d = aFecha(s); d.setDate(d.getDate() - n); return iso(d); };

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const fmtF = s => s.slice(8, 10) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4);
  const fmtFc = s => s.slice(8, 10) + '-' + s.slice(5, 7);
  const fmtN = n => Math.round(n).toLocaleString('es-CL');
  const fmtP = (x, d = 1) => (x == null || isNaN(x)) ? '—' : x.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';
  const fmtD = x => (x == null || isNaN(x)) ? '—' : x.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const plural = (n, a, b) => n === 1 ? a : b;
  const pct = (a, b) => b ? a / b * 100 : null;
  const hasta100 = v => v == null ? null : Math.min(100, v); // un cumplimiento no pasa del 100 %
  const prom = arr => arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null;

  /* ------------------------------------------------------------------------
     2. Histórico simulado (semilla fija: siempre los mismos números)
     ------------------------------------------------------------------------ */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  let rnd = mulberry32(20261215);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const wpick = pares => { let r = rnd(), acc = 0; for (const [v, w] of pares) { acc += w; if (r < acc) return v; } return pares[pares.length - 1][0]; };

  // Proyectos: los 9 de la maqueta más otros ficticios con el mismo formato de código (CHI-…),
  // para ver el tablero con una cartera de tamaño real. No cambia js/data.js (lo usa la Agenda).
  // Las cantidades y proporciones imitan una agenda real (unas 28 visitas al día, 3 de cada 4 de PEXT, 15 zonas,
  // accesos que se visitan varias veces); los clientes, códigos, accesos y personas son inventados.
  const N_PROYECTOS = 277;
  const ESCALA = 1.8; // volumen diario de la cartera completa, frente al de los 9 proyectos de la maqueta
  const rp = mulberry32(4741272);
  let PROYECTOS = D.PROYECTOS.slice();
  // Zona: [peso, comunas con su región]
  const ZONAS = {
    'ZONA 1': [53, 'XV:ARICA,I:IQUIQUE,I:POZO ALMONTE'], 'ZONA 2': [86, 'II:ANTOFAGASTA,II:CALAMA,III:COPIAPO,III:VALLENAR,III:CALDERA'],
    'ZONA 3': [63, 'IV:COQUIMBO,IV:LA SERENA,IV:OVALLE,IV:LOS VILOS'], 'ZONA 4': [52, 'V:LIMACHE,V:SAN FELIPE,V:LOS ANDES,V:QUILPUE'],
    'ZONA 5': [38, 'V:VALPARAISO,V:VIÑA DEL MAR,V:SAN ANTONIO,V:CONCON'], 'ZONA 6': [63, 'VI:RANCAGUA,VI:SAN FERNANDO,VII:TALCA,VII:CURICO,VII:CONSTITUCION'],
    'ZONA 7': [69, 'VIII:CONCEPCION,VIII:LOS ANGELES,VIII:TALCAHUANO,VIII:CHILLAN,VIII:CORONEL'], 'ZONA 8': [124, 'X:PUERTO MONTT,XIV:VALDIVIA,X:OSORNO,IX:TEMUCO,XIV:LA UNION,IX:ANGOL'],
    'ZONA 9': [94, 'XIII:LAS CONDES,XIII:PROVIDENCIA,XIII:VITACURA'], 'ZONA 10': [50, 'XIII:LA FLORIDA,XIII:PEÑALOLEN,XIII:MACUL'],
    'ZONA 11': [66, 'XIII:PUDAHUEL,XIII:SAN MIGUEL,XIII:QUINTA NORMAL,XIII:ÑUÑOA'], 'ZONA 12': [50, 'XIII:MAIPU,XIII:CERRILLOS,XIII:MELIPILLA,XIII:TALAGANTE'],
    'ZONA 13': [100, 'XIII:SANTIAGO,XIII:QUILICURA,XIII:HUECHURABA,XIII:COLINA,XIII:RECOLETA'], 'ZONA 14': [33, 'XIII:SAN BERNARDO,XIII:BUIN,XIII:PAINE'],
    'ZONA 15': [21, 'XII:PUNTA ARENAS,XII:NATALES,XI:COYHAIQUE']
  };
  const SITIOS = Object.entries(ZONAS).map(([zona, [peso, txt]]) => ({ zona, peso, comunas: txt.split(',').map(t => { const [reg, comuna] = t.split(':'); return { region: reg + ' REGION', comuna }; }) }));
  const zonaDe = comuna => (SITIOS.find(z => z.comunas.some(x => x.comuna === comuna)) || { zona: 'ZONA 8' }).zona;
  const plazo = () => rp() < .56 ? 'C1' : 'C2'; // cada sitio tiene un solo plazo de compromiso
  let ACC = D.ACCESOS.map(a => Object.assign({}, a, { zona: zonaDe(a.comuna), cluster: plazo() }));
  const ATRASO_PROY = { P3: 0.16, P8: 0.2, P5: 0.08, P9: 0.06 }; // proyectos con más atraso (distancia, permisos)
  {
    const tipos = [['HAB', .55], ['UPGRADE', .2], ['TRASLADO', .15], ['BAJA', .1]];
    // 17 × 17: cada cliente ficticio tiene una combinación distinta
    const RUBROS = ['COMERCIAL', 'SERVICIOS', 'TRANSPORTES', 'AGRICOLA', 'INMOBILIARIA', 'COLEGIO', 'CLINICA', 'HOTELES', 'LOGISTICA', 'FERRETERIA', 'PANIFICADORA', 'VIVEROS', 'IMPRENTA', 'MADERAS', 'TEXTILES', 'LABORATORIO', 'ENVASES'];
    const NOMBRES = ['LOS ALERCES', 'RIO CLARO', 'VALLE HONDO', 'PUNTA NORTE', 'EL ROBLE', 'LAGO SUR', 'ALTO MAIPO', 'LAS PALMAS', 'BOSQUE NUEVO', 'CERRO AZUL', 'LOS COPIHUES', 'AGUA BUENA', 'MONTE VERDE', 'LA CAMPIÑA', 'EL ESPINO', 'PUENTE ALTO SUR', 'LOS AROMOS'];
    const GRANDES = { 24: 29, 71: 19, 138: 12 }; // pocos proyectos concentran muchos accesos; la mayoría tiene uno
    const cuantos = () => { let x = rp(); for (const [n, w] of [[1, .8], [2, .11], [3, .03], [4, .025], [5, .012], [6, .012]]) { if (x < w) return n; x -= w; } return 7; };
    const total = SITIOS.reduce((t, z) => t + z.peso, 0);
    const sitio = () => { let x = rp() * total, z = SITIOS[0]; for (z of SITIOS) { if (x < z.peso) break; x -= z.peso; } return Object.assign({ zona: z.zona }, z.comunas[Math.floor(rp() * z.comunas.length)]); };
    let num = 8100000;
    for (let i = PROYECTOS.length + 1; i <= N_PROYECTOS; i++) {
      num += 200 + Math.floor(rp() * 1900);
      let r = rp(), tipo = 'HAB';
      for (const [t, w] of tipos) { if (r < w) { tipo = t; break; } r -= w; }
      const id = 'P' + i;
      const n = i - D.PROYECTOS.length - 1; // cliente ficticio, sin repetir la combinación
      PROYECTOS.push({ id, codigo: `CHI-00${num}-${Math.floor(rp() * 10)}`, tipo, razonSocial: `${RUBROS[n % RUBROS.length]} ${NOMBRES[(n + Math.floor(n / RUBROS.length)) % NOMBRES.length]}` });
      for (let k = GRANDES[i] || cuantos(); k > 0; k--) ACC.push(Object.assign({ id: `${id}-A${k}`, proyectoId: id, codigo: String(400100 + ACC.length), cluster: plazo() }, sitio()));
      if (rp() < .3) ATRASO_PROY[id] = +(rp() * .18).toFixed(2);
    }
  }
  const PROY = Object.fromEntries(PROYECTOS.map(p => [p.id, p]));
  const DIAS_SLA = { C1: 2, C2: 4 };
  // Zonas con más atraso: dan variación realista
  const ATRASO_ZONA = { 'ZONA 2': 0.08, 'ZONA 8': 0.1, 'ZONA 12': 0.12 };
  // Las mismas de Nexo GIT: cada responsabilidad tiene sus propias causas. El número es el peso en los datos simulados
  const RESPONSABILIDADES = {
    'Asistente': [.02, ['Cancelado', 'Creación de Flujos @tiempo', 'Facturación Anticipada', 'Facturación OK', 'Facturación Parcial', 'Pendiente Provisión/Facturación', 'Provisionado', 'Regularización Rechazo Facturación']],
    'Cliente': [.22, ['Cliente desiste proyecto (Cancelación)', 'Cliente detiene proyecto (Freezing)', 'Pendiente aprobación de Documentación por Cliente', 'Pendiente entrega contacto técnico cliente', 'Pendiente firma Acta de Cierre', 'Pendiente OC/HES por parte Cliente', 'Pendiente permisos de ingreso a sitio Cliente', 'Pendiente primer contacto con cliente', 'Pendiente respuesta cliente', 'Pendiente validación condiciones Clima/Energía/Rack en sitio Cliente', 'Pendiente validación servicios por parte cliente']],
    'Comercial': [.07, ['Pendiente Activación Planes de Minutos', 'Pendiente Avance CC', 'Pendiente documentación Portabilidad', 'Pendiente Escalado AM/Jefatura', 'Pendiente firma de Contrato', 'Pendiente Modificación Concepto facturable', 'Pendiente reunion comercial - cliente']],
    'Compras': [.1, ['Falta de Equipos', 'Llegada de Equipos', 'Pendiente Aprobación de Cesta', 'Pendiente Despacho Equipos', 'Pendiente Disponibilización Equipos', 'Pendiente OC']],
    'Gestión de Proyectos': [.12, ['Aprobación de Sobrecostos', 'En proceso de Cierre de Proyecto', 'Envío a Monitoreo', 'Envío de Paso a Operaciones', 'Pendiente Coordinación Proveedor', 'Pendiente Coordinación Técnica Especialista', 'Pendiente Memoria Técnica', 'Proceso Inicio y Análisis de proyecto', 'Regularización Rechazo Monitoreo', 'Regularización Rechazo Provisión/Facturación', 'Terminado en Q e I+R']],
    'Jefe de Productos': [.01, ['Contrato sin $', 'Contrato Vencido']],
    'Mesa Compras': [.03, ['Pendiente Aprobación de Cesta', 'Regularización de montos OC']],
    'Preventa / Diseño': [.04, ['Pendiente Aprobación Envío CC', 'Pendiente entrega Modelo de Servicios', 'Pendiente Kick Off Interno', 'Pendiente rediseño de solución']],
    'Proveedor': [.14, ['En proceso Ejecución de Trabajos', 'Pendiente Asignación JP Proveedor', 'Pendiente entrega feedback servicios', 'Pendiente entrega servicios/equipos', 'Pendiente Envío Licencias', 'Pendiente OC a Mayorista', 'Pendiente PAP SOC/CLOUD']],
    'Red': [.17, ['Agendado - En instalaciones', 'Envio Datos de Sobrecostos', 'Pendiente Acreditación', 'Pendiente Asignación IP', 'Pendiente Configuración FEN', 'Pendiente entrega de Recursos Tx', 'Pendiente envío evidencias de instalación', 'Pendiente envío nóminas', 'Pendiente evidencia Siptrunk tabla NUM', 'Pendiente Ingeniería de Detalles', 'Pendiente PEXT', 'Permisos MOP/Serviu/Municipales']],
    'Servicio': [.08, ['Pendiente Asignación Especialista', 'Pendiente Carpeta de Arranque Acreditación', 'Pendiente Charlas de Inducción Acreditación', 'Pendiente configuración servicios', 'Pendiente confirmación ventana de habilitación', 'Pendiente de Cierre de Tareas (GIT)', 'Pendiente Entrega Informe de Pruebas', 'Pendiente Entrega PDT', 'Pendiente Validación Servicios']]
  };
  const ERRORES_CARGA = [
    'Zona: utilizar ZONA 1, ZONA 2, etc.',
    'Teléfono: obligatorio. Usa 9 dígitos o +56 y 9 dígitos.',
    'Código de acceso no existe en el Centro de operaciones.',
    'Correo de contacto con formato inválido.',
    'Fecha agendada cae en feriado.',
    'El acceso ya tiene una agenda vigente.'
  ];
  const SIN_INFO = 'Sin informar';
  const tipoLabel = { HAB: 'Habilitación', UPGRADE: 'Upgrade', TRASLADO: 'Traslado', BAJA: 'Baja' };

  // Parámetros del histórico. Con estos valores por defecto se obtienen los datos de siempre;
  // el simulador de estados (js/simulador.js) los cambia para ver el tablero en otros escenarios.
  const INI = H - 175; // ~8 meses hábiles de historia
  const BASE = {
    vol: 1,            // multiplicador de solicitudes por día
    mAtraso: 1.2,       // multiplicador del atraso propio de proyectos y zonas
    atraso: 0,         // atraso extra parejo
    deriva: 0,         // atraso extra que crece hacia hoy (empeora la tendencia)
    cancel: .028, susp: .038, reag: .09,    // probabilidad de cada desenlace
    syncErr: .032, syncErrHoy: .08, syncPend: .45, // sincronización con el Centro de operaciones
    adic: .03,         // agendas adicionales del día (creadas y ejecutadas el mismo día), sobre el volumen diario
    relleno: 0,        // parte de lo que falta para el compromiso diario que se cubre con adicionales
    fuera: .02,        // accesos (de los de plazo largo) en un clúster que no debería usarse, C5 a C8
    vacio: false       // sin solicitudes en todo el histórico
  };
  // Volumen comprometido por proyecto y día hábil: proporcional a sus accesos y al volumen
  // habitual de solicitudes de ese día (crece junto con la operación)
  const VOL_K = 1; // calibrado para que un período normal ronde el 95 % de agenda específica
  const AG = [];
  let nId = 1200;
  const accPorProy = {};
  ACC.forEach(ac => { accPorProy[ac.proyectoId] = (accPorProy[ac.proyectoId] || 0) + 1; });
  const volDia = d => (11.5 + 4 * (d - INI) / (H - INI)) * ESCALA;
  const compDia = (pid, d) => volDia(d) * VOL_K * accPorProy[pid] / ACC.length;
  function generar(P) {
  AG.length = 0; nId = 1200; rnd = mulberry32(20261215);
  if (P.vacio) return;
  // La mitad de las solicitudes son de sitios con trabajo de los últimos días: por eso un acceso se visita varias veces seguidas
  let recientes = [];
  const elegir = d => {
    recientes = recientes.filter(x => d - x.d <= 3);
    const ac = recientes.length && rnd() < .5 ? pick(recientes).ac : pick(ACC);
    recientes.push({ d, ac });
    return ac;
  };
  const cCancel = P.cancel, cSusp = cCancel + P.susp, cReag = cSusp + P.reag;
  for (let i = INI; i <= H; i++) {
    const tend = (i - INI) / (H - INI);
    const n = Math.round((9 + tend * 4 + rnd() * 5) * ESCALA * P.vol);
    for (let k = 0; k < n; k++) {
      const ac = elegir(i), pr = PROY[ac.proyectoId];
      const a = {
        id: ++nId, proyectoId: pr.id, acceso: ac.codigo, comuna: ac.comuna, region: ac.region, zona: ac.zona, tipo: pr.tipo,
        cluster: ac.cluster,
        sol: i, ag: null, fecha: null, comp: null, ejec: null,
        estado: 'por agendar', reag: false, adicional: false, azar: null, // azar: número gastado al incumplir; mantiene estables los datos simulados
        sync: null, syncMin: Math.floor(rnd() * 600), error: null
      };
      AG.push(a);
      const tAg = wpick([[0, .2], [1, .38], [2, .24], [3, .12], [4, .06]]);
      a.ag = i + tAg;
      if (a.ag > H || (a.ag === H && rnd() < .35)) { a.ag = null; continue; } // aún sin agendar
      a.fecha = a.ag + wpick([[1, .2], [2, .3], [3, .25], [4, .15], [5, .1]]);
      a.comp = a.fecha + DIAS_SLA[a.cluster];

      // Sincronización con el Centro de operaciones
      if (a.ag === H) a.sync = rnd() < P.syncPend ? 'pendiente' : rnd() < P.syncErrHoy ? 'error' : 'ok';
      else a.sync = rnd() < P.syncErr ? 'error' : 'ok';
      if (a.sync === 'error') a.error = pick(ERRORES_CARGA);

      const r = rnd();
      if (r < cCancel) { a.estado = 'cancelada'; a.azar = rnd(); continue; }
      if (r < cSusp && a.fecha <= H) { a.estado = 'suspendida'; a.azar = rnd(); continue; }
      let ej = a.fecha;
      if (r < cReag) { // pospuesta y reagendada
        a.reag = true; a.azar = rnd();
        ej = a.fecha + 2 + Math.floor(rnd() * 5);
      } else {
        const q = Math.min(.85, Math.max(0, ((ATRASO_PROY[pr.id] || 0) + (ATRASO_ZONA[a.zona] || 0)) * .7 * P.mAtraso + P.atraso + tend * P.deriva));
        ej = a.fecha + wpick([[0, .9 - q], [1, .06 + q * .4], [2, .025 + q * .3], [3, .01 + q * .2], [5, .005 + q * .1]]);
      }
      const postergada = a.id % 2 ? 'pospuesta' : 'reagendada'; // reagendada: ya tiene nueva fecha; pospuesta: aún sin fecha
      if (a.fecha > H) { a.estado = a.reag ? postergada : 'confirmada'; continue; }
      if (ej < H) { a.estado = 'ejecutada'; a.ejec = ej; }
      else if (a.fecha === H && !a.reag) a.estado = 'en ejecucion';
      else a.estado = a.reag ? postergada : 'confirmada';
      if (a.estado === 'ejecutada' && a.ejec > a.comp && a.azar == null) a.azar = rnd();
      if (a.estado === 'confirmada' && a.comp < H && a.azar == null) a.azar = rnd();
    }
  }

  // Agendas adicionales: se crean y se ejecutan el mismo día, fuera de lo planificado
  const ejecPorDia = {};
  AG.forEach(a => { if (a.estado === 'ejecutada') ejecPorDia[a.ejec] = (ejecPorDia[a.ejec] || 0) + 1; });
  const adicional = (d, ac) => {
    const pr = PROY[ac.proyectoId], cluster = ac.cluster;
    AG.push({
      id: ++nId, proyectoId: pr.id, acceso: ac.codigo, comuna: ac.comuna, region: ac.region, zona: ac.zona, tipo: pr.tipo,
      cluster, sol: d, ag: d, fecha: d, comp: d + DIAS_SLA[cluster], ejec: d,
      estado: 'ejecutada', reag: false, adicional: true,
      sync: 'ok', syncMin: Math.floor(rnd() * 600), error: null
    });
  };
  for (let d = INI; d < H; d++) {
    for (let k = Math.floor(volDia(d) * P.adic + rnd()); k > 0; k--) adicional(d, pick(ACC));
    if (!P.relleno) continue;
    const falta = volDia(d) * VOL_K - (ejecPorDia[d] || 0); // lo que falta ese día para el compromiso
    for (let k = Math.floor(Math.max(0, falta) * P.relleno + rnd()); k > 0; k--) adicional(d, pick(ACC));
  }
  }

  /* Accesos: cada uno junta sus visitas en orden (primero planta externa, después habilitación, IDD o E2E) hasta que
     cierra. Se arma sobre las agendas ya generadas, con su propia semilla: no cambia ningún otro indicador. */
  const ACCS = [];
  const ROLES = [['PEXT', '--rol-pext'], ['Habilitación', '--rol-hab'], ['IDD', '--rol-idd'], ['E2E', '--rol-e2e']];
  const RESULT = {
    exitosa: ['Visitas exitosas', '--res-exitosa', 'Habilitaciones terminadas en la visita.'],
    pext: ['PEXT OK', '--res-pext', 'Visitas que dejaron terminada la planta externa.'],
    continua: ['Continuación', '--res-continua', 'Visitas ejecutadas cuyo trabajo sigue otro día.'],
    finalizado: ['Finalizados', '--res-finalizado', 'Accesos cerrados con IDD o E2E.'],
    fallida: ['Visitas fallidas', '--res-fallida', 'Visitas que no se pudieron hacer en su fecha.'],
    sinres: ['Sin resultado', '--res-sinres', 'Visitas con fecha pasada que siguen como agendadas.'], // solo en los datos reales
    ejecucion: ['En ejecución', '--res-ejecucion', 'Visitas de hoy en curso.'],
    agendado: ['Agendado', '--res-agendado', 'Visitas con fecha para ese día.']
  };
  const UMBRAL = { C1: 3, C2: 5 }; // agendas de PEXT desde las que un acceso entra a la bandeja de arrastre
  const CLUSTERS = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'Sin clúster'];
  const CL_ALERTA = ['C5', 'C6', 'C7', 'C8']; // no deberían tener agendas: si aparecen, se alerta
  // Responsables ficticios
  const JEFES = ['Antonia Becerra', 'Bruno Salvatierra', 'Catalina Iturra', 'Diego Montecinos', 'Elisa Quiroga', 'Franco Leiva', 'Gabriela Ossandón', 'Hernán Valdebenito', 'Isidora Pizarro', 'Joaquín Larenas', 'Karina Urrutia', 'Leonardo Sáez'];
  const AREAS = ['Mónica Arriagada', 'Nicolás Bustamante', 'Olga Retamal', 'Pablo Ferrada'];
  const GERENCIAS = ['Raquel Inostroza', 'Samuel Cárcamo', 'Teresa Olivares'];
  PROYECTOS.forEach((p, i) => { const j = (i * 5) % JEFES.length; p.jefe = JEFES[j]; p.area = AREAS[j % AREAS.length]; p.gerencia = GERENCIAS[(i + Math.floor(i / 4)) % GERENCIAS.length]; });

  function armarAccesos(P) {
    ACCS.length = 0;
    const az = mulberry32(8812026), sitios = {};
    const peso = pares => { let x = az(); for (const [v, w] of pares) { if (x < w) return v; x -= w; } return pares[0][0]; };
    const abrir = (a, k) => {
      const x = {
        cod: String(410200 + ACCS.length), proyectoId: a.proyectoId, visitas: [], cierre: null, pextOk: false, espera: 6 + Math.floor(az() * 26),
        clus: a.cluster === 'C1' ? 'C1' : peso([['Sin clúster', .4], ['C2', .32], ['C3', .22], ['C4', .06]]),
        rol: az() < .72 ? 'PEXT' : peso([['Habilitación', .82], ['IDD', .16], ['E2E', .02]])
      };
      const m = az(); // cuántos caen en un clúster que no debería usarse (C5 a C8)
      if (a.cluster !== 'C1' && m < P.fuera) x.clus = CL_ALERTA[Math.floor(m / P.fuera * CL_ALERTA.length)];
      ACCS.push(x); (sitios[k] = sitios[k] || []).push(x);
      return x;
    };
    const ultimo = x => x.visitas[x.visitas.length - 1].dia;
    AG.forEach(a => { // día de la visita: el real si se ejecutó; si no, el fijado
      a.sitio = a.acceso;
      a.dia = a.fecha == null || a.estado === 'cancelada' || (a.estado === 'pospuesta' && a.fecha > H) ? null : a.ejec != null ? a.ejec : a.fecha;
    });
    AG.filter(a => a.dia != null).sort((x, y) => x.dia - y.dia || x.id - y.id).forEach(a => {
      const k = a.sitio + a.cluster;
      const libres = (sitios[k] || []).filter(x => {
        if (x.cierre == null && a.dia - ultimo(x) > x.espera) x.cierre = ultimo(x) + x.espera; // el backlog lo dio por cerrado
        return x.cierre == null && ultimo(x) < a.dia;
      });
      const x = libres.length && az() < .92 ? (az() < .4 ? libres.reduce((m, y) => y.visitas.length > m.visitas.length ? y : m) : libres[Math.floor(az() * libres.length)]) : abrir(a, k);
      x.visitas.push(a);
      Object.assign(a, { acceso: x.cod, clus: x.clus, rol: x.rol, nVisita: x.visitas.length });
      a.res = a.estado === 'ejecutada' ? 'continua' : a.dia > H ? 'agendado' : a.estado === 'en ejecucion' ? 'ejecucion' : 'fallida';
      if (a.estado !== 'ejecutada') return;
      if (x.rol === 'PEXT') {
        if (az() < .15) { a.res = 'pext'; x.pextOk = true; x.rol = peso([['Habilitación', .9], ['IDD', .06], ['E2E', .04]]); }
      } else if (az() < .5) { a.res = x.rol === 'Habilitación' ? 'exitosa' : 'finalizado'; x.cierre = a.dia; }
    });
    ACCS.forEach(x => { if (x.cierre == null && H - ultimo(x) > x.espera) x.cierre = ultimo(x) + x.espera; });
    // Sin visita: las por agendar pueden ser de un acceso ya abierto; las canceladas quedan como accesos aparte
    AG.filter(a => a.dia == null).forEach(a => {
      const k = a.sitio + a.cluster, libres = a.estado === 'cancelada' ? [] : (sitios[k] || []).filter(x => x.visitas.length && x.cierre == null);
      const x = libres.length && az() < .5 ? libres[Math.floor(az() * libres.length)] : abrir(a, k);
      Object.assign(a, { acceso: x.cod, clus: x.clus, rol: x.rol, nVisita: null, res: null });
    });
  }

  /* Datos reales: cada fila del Excel es una agenda. Las definiciones de arrastre, cierre y bandeja son las del sitio de
     monitoreo de la operación. Lo que el archivo no trae queda sin dato (—), nunca inventado. */
  let REAL = false, PRIMERO = INI; // PRIMERO: primer día con datos
  { // con su propio azar, para no alterar el resto de los datos simulados
    const azar = mulberry32(20261228), resp = Object.entries(RESPONSABILIDADES);
    PROYECTOS.forEach(p => {
      let r = azar(), x = resp[0];
      for (x of resp) { if (r < x[1][0]) break; r -= x[1][0]; }
      p.resp = x[0]; p.causa = x[1][1][x[1][1].length - 1 - Math.floor(azar() ** 2 * x[1][1].length)];
    });
  }
  const SIM = { PROYECTOS, ACC };
  const REL = REALES && {
    PROYECTOS: REALES.proyectos.map(([codigo, razonSocial, resp, causa], i) => ({ id: 'R' + i, codigo, razonSocial, resp, causa, /* opcionales: el archivo de agendas no los trae */ jefe: '—', area: '—', gerencia: '—' })),
    ACC: REALES.filas.map(f => ({ region: f.r || SIN_INFO, zona: f.z }))
  };
  if (REL) REL.PROYECTOS.forEach((p, i) => { PROY[p.id] = p; p.tipo = [...new Set(REALES.filas.filter(f => f.p === i).map(f => f.t))].join(', '); });
  const ESTADO_REAL = { Finalizado: 'ejecutada', Suspendido: 'suspendida', Agendado: 'confirmada', 'Por agendar': 'por agendar' };
  function resultadoReal(f, dia) {
    if (dia > H && f.e !== 'Finalizado') return 'agendado'; // aún no ocurre, aunque el óptico ya figure OK
    if (f.t === 'PEXT' && (f.e === 'Finalizado' || f.o)) return 'pext';
    if (f.e === 'Finalizado') return f.t === 'Habilitación' ? 'exitosa' : 'finalizado';
    if (f.q === 'Comercial' || f.q === 'Técnico') return 'fallida';
    return f.e === 'Suspendido' ? 'continua' : dia < H ? 'sinres' : 'agendado';
  }
  function cargarReales() {
    AG.length = 0; ACCS.length = 0;
    const accs = {};
    REALES.filas.slice().sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : x.f - y.f).forEach(f => {
      const ord = ORD[f.d], clus = f.k || 'Sin clúster', plazo = DIAS_SLA[f.k], sinFecha = f.e === 'Por agendar';
      const a = {
        id: f.f, proyectoId: 'R' + f.p, acceso: f.a, sitio: f.a, comuna: f.c || SIN_INFO, region: f.r || SIN_INFO, zona: f.z, tipo: f.t, rol: f.t, clus,
        cluster: plazo ? f.k : null, sol: ord, ag: null, iso: f.d, fecha: sinFecha ? null : ord,
        comp: plazo && !sinFecha ? ord + plazo : undefined, // solo C1 y C2 tienen plazo de compromiso
        ejec: f.e === 'Finalizado' ? ord : null, estado: ESTADO_REAL[f.e], reag: false, adicional: false,
        hora: f.h, horaFin: f.j, tecnico: f.v, comentario: f.s, quiebre: f.q === 'Comercial' || f.q === 'Técnico' ? f.q : '',
        sync: null, syncMin: 0, error: null, dia: sinFecha ? null : ord, nVisita: null, res: sinFecha ? null : resultadoReal(f, ord)
      };
      AG.push(a);
      const x = accs[f.a] || (accs[f.a] = { cod: f.a, visitas: [], cierre: null, pextOk: false, mayorista: false, clus: 'Sin clúster' });
      if (!x.proyectoId) ACCS.push(x);
      Object.assign(x, { proyectoId: a.proyectoId, rol: a.rol }, f.k ? { clus } : {});
      if (f.m) x.mayorista = true;
      if (a.res === 'pext' || (f.t === 'PEXT' && f.o)) x.pextOk = true;
      if (sinFecha) return; // aún por agendar: no es una visita
      x.visitas.push(a); a.nVisita = x.visitas.length;
      if (x.cierre == null && f.e === 'Finalizado' && (f.t === 'Habilitación' || f.t === 'E2E')) x.cierre = ord;
    });
  }
  function preparar(P) {
    REAL = !!(P.real && REALES);
    ({ PROYECTOS, ACC } = REAL ? REL : SIM);
    PRIMERO = REAL ? Math.min(...REALES.filas.map(f => ORD[f.d])) : INI;
    if (REAL) cargarReales(); else { generar(P); armarAccesos(P); }
  }
  preparar(Object.assign({}, BASE, { real: true }));

  /* ------------------------------------------------------------------------
     3. Estado de la pantalla y filtros
     ------------------------------------------------------------------------ */
  const st = { periodo: 30, proyecto: '', region: '', zona: '', tipo: '', gran: 'semana', granPlan: 'semana', dim: 'proyecto', porque: 'resp', rolArr: '', verRes: 'rol' };

  const pasaDim = a => (!st.proyecto || a.proyectoId === st.proyecto) && (!st.region || a.region === st.region)
    && (!st.zona || a.zona === st.zona) && (!st.tipo || a.tipo === st.tipo);
  const accPasa = ac => (!st.proyecto || ac.proyectoId === st.proyecto) && (!st.region || ac.region === st.region)
    && (!st.zona || ac.zona === st.zona) && (!st.tipo || PROY[ac.proyectoId].tipo === st.tipo);

  // Rango en días hábiles de los últimos N días corridos, hasta hoy
  const rango = dias => [ordDe(restarDias(HOY, dias - 1)), H];
  // Los N días corridos justo antes del período elegido, para comparar
  const rangoAnterior = dias => [ordDe(restarDias(HOY, 2 * dias - 1)), ordDe(restarDias(HOY, dias - 1)) - 1];
  const en = (x, r) => x != null && x >= r[0] && x <= r[1];
  const ejecutadaEn = r => a => a.estado === 'ejecutada' && a.ejec < H && en(a.ejec, r); // hoy todavía no se cierra

  /* ------------------------------------------------------------------------
     4. Indicadores
     ------------------------------------------------------------------------ */
  let porProy = null;
  const AG_PROY = () => porProy || (porProy = AG.reduce((g, a) => { (g[a.proyectoId] = g[a.proyectoId] || []).push(a); return g; }, {}));
  // Volumen comprometido de un proyecto en el rango (solo los accesos que pasan los filtros); null si no tiene
  function compVolDe(pid, r) {
    if (REAL) return (AG_PROY()[pid] || []).filter(a => en(a.fecha, r) && a.fecha < H && pasaDim(a)).length || null; // comprometido = lo agendado
    const accs = ACC.filter(ac => ac.proyectoId === pid), parte = accs.filter(accPasa).length / accs.length;
    if (!parte) return null;
    let v = 0;
    for (let d = r[0]; d <= Math.min(r[1], H - 1); d++) v += compDia(pid, d) * parte;
    return v;
  }
  function compromiso(lista, r) {
    const enFecha = lista.filter(a => en(a.fecha, r) && a.fecha < H && a.estado !== 'cancelada');
    const ejecutadas = lista.filter(ejecutadaEn(r));
    const compVol = PROYECTOS.reduce((t, p) => t + (compVolDe(p.id, r) || 0), 0);
    const sla = cl => {
      const base = lista.filter(a => a.cluster === cl && en(a.comp, r) && a.comp < H && a.estado !== 'cancelada');
      return pct(base.filter(a => a.estado === 'ejecutada' && a.ejec <= a.comp).length, base.length);
    };
    const conComp = conCompromisoEn(lista, r);
    return {
      aTiempo: pct(conComp.filter(ejecutadaATiempo).length, conComp.length),
      volumen: lista.length ? hasta100(pct(ejecutadas.length, compVol)) : null,
      especifica: REAL ? null : lista.length ? hasta100(pct(ejecutadas.filter(a => !a.adicional).length, compVol)) : null,
      sla2: sla('C1'), sla4: sla('C2'),
      adiciones: REAL ? null : ejecutadas.filter(a => a.adicional).length,
      agendado: pct(enFecha.filter(a => a.estado === 'ejecutada').length, enFecha.length)
    };
  }
  const abiertas = a => ['confirmada', 'en ejecucion', 'reagendada', 'pospuesta'].includes(a.estado);

  function calcular() {
    const lista = AG.filter(pasaDim);
    const r = rango(st.periodo);
    const solicitudes = lista.filter(a => en(a.sol, r));
    const cuenta = e => solicitudes.filter(a => a.estado === e).length;
    const cargadas = lista.filter(a => en(a.ag, r));
    const rAnt = rangoAnterior(st.periodo), antes = lista.filter(a => en(a.ag, rAnt)), errAnt = antes.filter(a => a.sync === 'error').length;
    return {
      previo: rAnt[0] < PRIMERO ? {} : Object.assign(compromiso(lista, rAnt), { // sin el período anterior completo no se compara
        solicitudes: lista.filter(a => en(a.sol, rAnt)).length, syncErr: errAnt,
        syncExito: pct(antes.filter(a => a.sync === 'ok').length, antes.length)
      }),
      lista, r, solicitudes,
      actual: compromiso(lista, r),
      vencidas: lista.filter(a => abiertas(a) && a.comp < H).length,
      proximas: lista.filter(a => abiertas(a) && (a.comp === H || a.comp === H + 1)).length,
      gestion: {
        total: solicitudes.length, porAgendar: cuenta('por agendar'), confirmadas: cuenta('confirmada'), enEjecucion: cuenta('en ejecucion'),
        accesos: new Set(solicitudes.map(a => a.acceso)).size,
        ejecutadas: cuenta('ejecutada'), reagendadas: cuenta('reagendada'), pospuestas: cuenta('pospuesta'),
        suspendidas: cuenta('suspendida'), canceladas: cuenta('cancelada')
      },
      tiempos: tiempos(lista, r),
      sync: {
        ok: cargadas.filter(a => a.sync === 'ok').length,
        err: cargadas.filter(a => a.sync === 'error').length,
        pend: lista.filter(a => a.sync === 'pendiente').length
      }
    };
  }
  function tiempos(lista, r) {
    if (REAL) return { solAg: null, agEj: null, atraso: null };
    const ej = lista.filter(a => a.estado === 'ejecutada' && en(a.ejec, r));
    return {
      solAg: prom(lista.filter(a => en(a.ag, r)).map(a => a.ag - a.sol)),
      agEj: prom(ej.map(a => a.ejec - a.ag)),
      atraso: prom(ej.filter(a => a.ejec > a.comp).map(a => a.ejec - a.comp))
    };
  }

  /* ------------------------------------------------------------------------
     5. Bloques de indicadores
     ------------------------------------------------------------------------ */
  // Los 8 estados en que está hoy cada solicitud (suman el total)
  const ETAPAS = [
    ['porAgendar', 'Por agendar', '--st-por-agendar'],
    ['confirmadas', 'Confirmadas', '--st-confirmada'],
    ['enEjecucion', 'En ejecución', '--st-en-ejecucion'],
    ['ejecutadas', 'Ejecutadas', '--st-ejecutada'],
    ['reagendadas', 'Reagendadas', '--st-reagendada'],
    ['pospuestas', 'Pospuestas', '--st-pospuesta'],
    ['suspendidas', 'Suspendidas', '--st-suspendida'],
    ['canceladas', 'Canceladas', '--st-cancelada']
  ];

  // Cambio frente al período anterior. mejor: 1 si subir es bueno, -1 si bajar es bueno, 0 si es neutro
  function cambio(ahora, antes, mejor, unidad, corto) {
    if (ahora == null || antes == null) return '';
    const d = +(ahora - antes).toFixed(unidad === 'pts' ? 1 : 0);
    const ref = corto ? '<span class="sr-only"> frente al período anterior</span>' : ' vs. período anterior';
    if (!d) return `<span class="cm-cambio">Sin cambios${ref}</span>`;
    const tono = !mejor ? '' : d * mejor > 0 ? ' cm-cambio--bien' : ' cm-cambio--mal';
    const n = unidad === 'pts' ? fmtD(Math.abs(d)) + ' pts' : fmtN(Math.abs(d));
    return `<span class="cm-cambio${tono}">${icon(d > 0 ? 'trending-up' : 'trending-down')}<b><span class="sr-only">${d > 0 ? 'Sube' : 'Baja'} </span>${d > 0 ? '+' : '−'}${n}</b>${ref}</span>`;
  }

  // Botón que cubre todo el indicador y abre su modal de detalle (ver la sección 8)
  const ver = (clave, etiqueta) => `<button type="button" class="cm-ver" data-detalle="${clave}" aria-haspopup="dialog" aria-label="Ver proyectos de ${etiqueta}"></button>`;

  // 1. Control de automatización con el Centro de operaciones
  function renderAuto(c) {
    const s = c.sync;
    // l: nombre corto a la vista; completo: el del indicador, para el detalle y los lectores de pantalla
    const celda = (l, v, cls, clave, ctx, completo) => `<div class="cm-auto__celda${cls ? ' cm-auto__celda--' + cls : ''}${clave ? ' cm-con-ver' : ''}"><dt>${l}</dt><dd>${v}${ctx ? `<span class="cm-auto__ctx">${ctx}</span>` : ''}${clave ? ver(clave, completo) : ''}</dd></div>`;
    const p = c.previo;
    if (REAL) {
      $('#auto').innerHTML = `<dl class="cm-auto__datos">${['Éxito', 'Sincronizadas', 'Pendientes', 'Con errores de carga'].map(l => celda(l, '—')).join('')}${celda('Última actualización', fmtF(HOY))}</dl>`;
      return;
    }
    $('#auto').innerHTML = `
      <dl class="cm-auto__datos">
        ${celda('Éxito', fmtP(pct(s.ok, s.ok + s.err)), '', 'sync-exito', cambio(pct(s.ok, s.ok + s.err), p.syncExito, 1, 'pts', true), 'Éxito de la automatización')}
        ${celda('Sincronizadas', fmtN(s.ok), '', 'sync-ok', s.ok + s.err ? `de ${fmtN(s.ok + s.err)}` : '', 'Sincronizadas')}
        ${celda('Pendientes', fmtN(s.pend), '', 'sync-pend', 'hoy', 'Pendientes de sincronización')}
        ${celda('Con errores de carga', fmtN(s.err), s.err ? 'err' : '', 'sync-err', s.err || p.syncErr ? cambio(s.err, p.syncErr, -1, '', true) : '', 'Con errores de carga')}
        ${celda('Última actualización', ULTIMA, '', '', `${HOY.slice(8, 10)}/${HOY.slice(5, 7)}/${HOY.slice(0, 4)}`)}
      </dl>`;
  }

  // 2. Gestión de agendas: total y distribución por estado
  function renderGestion(c) {
    const g = c.gestion, tot = g.total || 1;
    $('#gestion').innerHTML = `
      <div class="cm-gestion__total">
        <div class="cm-con-ver">
          <h3 class="cm-gestion__label">Solicitudes de agenda</h3>
          <p class="cm-gestion__value">${fmtN(g.total)}</p>
          ${cambio(g.total, c.previo.solicitudes, 0)}
          ${ver('solicitudes', 'Solicitudes de agenda')}
        </div>
        <p class="cm-gestion__pct cm-con-ver"><b class="is-nulo">${fmtN(g.accesos)}</b> ${plural(g.accesos, 'Acceso único', 'Accesos únicos')}${ver('accesos', 'Accesos únicos')}</p>
        <p class="cm-gestion__pct cm-con-ver"><b${c.actual.agendado >= META_SLA - 5 ? '' : ' class="is-nulo"'}>${fmtP(c.actual.agendado)}</b> Cumplimiento<span class="sr-only"> de lo agendado</span>${ver('agendado', 'Cumplimiento de lo agendado')}</p>
      </div>
      <div class="cm-gestion__dist">
        <div class="cm-barra" id="ch-estados" role="img" aria-label="Distribución por estado"></div>
        <dl class="cm-estados">
          ${ETAPAS.map(([k, l, v]) => `<div class="cm-estado cm-con-ver"><dt><span class="cm-punto" style="background:var(${v})"></span>${l}</dt><dd>${fmtN(g[k])}<small>${fmtP(g[k] / tot * 100, 0)}</small>${ver('estado:' + k, l)}</dd></div>`).join('')}
        </dl>
      </div>`;
    if (!hayHC || !g.total) return;
    grafico('ch-estados', {
      chart: { type: 'bar', height: 20, margin: [0, 0, 0, 0], spacing: [0, 0, 0, 0] },
      legend: { enabled: false },
      xAxis: { visible: false, categories: ['Solicitudes'] },
      yAxis: { visible: false, min: 0, max: 100, reversedStacks: false },
      tooltip: { outside: true, formatter: function () { return tt(this.series.name, fila(this.color, 'Solicitudes', `${fmtN(this.point.n)} · ${fmtP(this.y, 0)}`)); } },
      plotOptions: { bar: { cursor: 'pointer', stacking: 'percent', borderWidth: 2, borderColor: '#ffffff', borderRadius: 0, pointPadding: 0, groupPadding: 0, pointWidth: 20, dataLabels: { enabled: false } } },
      series: ETAPAS.map(([k, l, v]) => ({ name: l, color: css(v), data: [{ y: g[k] / tot * 100, n: g[k] }], point: { events: { click: () => abrirDetalle('estado:' + k) } } }))
    });
  }

  // 2. Tiempo de gestión: el recorrido de una agenda, de la solicitud a la ejecución
  function renderTiempos(c) {
    const t = c.tiempos;
    const hito = (l, color) => `<li class="cm-flujo__hito"><span class="cm-flujo__nodo" style="--nodo:var(${color})"></span>${l}</li>`;
    const tramo = (v, l, clave) => `<li class="cm-flujo__tramo cm-con-ver"><b>${fmtD(v)}</b><span><strong>Días promedio</strong>${l}</span>${ver(clave, 'Días promedio ' + l)}</li>`;
    $('#tiempos').innerHTML = `
      <ol class="cm-flujo">
        ${hito('Solicitud', '--support-500')}${tramo(t.solAg, 'desde solicitud a agendamiento', 'dias-agendar')}
        ${hito('Agendamiento', '--corporate-600')}${tramo(t.agEj, 'desde agendamiento a ejecución', 'dias-ejecutar')}
        ${hito('Ejecución', '--success-500')}
      </ol>
      <hr class="cm-tiempos__sep">
      <button type="button" class="cm-atraso" data-detalle="atraso" aria-haspopup="dialog">${icon('alert-triangle')}<span>Promedio de días de atraso</span><b>${t.atraso == null ? '—' : fmtD(t.atraso) + ' días'}</b></button>`;
  }

  // 3. Cumplimiento: cada indicador con su valor, sin imponer cómo compararlos.
  //    El volumen de compromiso va más grande porque es el más global.
  const META_SLA = 95; // % esperado de cumplimiento SLA (supuesto, para el color de la cifra)
  const tonoSla = v => v == null ? '' : v >= META_SLA ? 'ok' : v >= META_SLA - 5 ? 'warn' : 'err';
  const textoTono = { ok: 'cumple la meta', warn: 'cerca de la meta', err: 'bajo la meta' };
  function renderHero(c) {
    const a = c.actual;
    $('#hero').innerHTML = `
      <h3 class="cm-hero__label" id="t-agenda">Cumplimiento de agenda</h3>
      <div class="cm-agenda">
        <div class="cm-con-ver">
          <p class="cm-agenda__k" id="k-volumen">Volumen de compromiso</p>
          <div class="cm-agenda__fila"><p class="cm-agenda__v" aria-describedby="k-volumen">${fmtP(a.volumen)}</p>${cambio(a.volumen, c.previo.volumen, 1, 'pts')}</div>
          ${ver('volumen', 'Volumen de compromiso')}
        </div>
        <ul class="cm-agenda__datos">
          <li><button type="button" class="cm-dato cm-dato--esp" data-detalle="especifica" aria-haspopup="dialog">${icon('calendar')}<b>${fmtP(a.especifica)}</b>Agenda específica</button></li>
          <li><button type="button" class="cm-dato cm-dato--adic" data-detalle="adiciones" aria-haspopup="dialog">${icon('plus-circle')}<b>${a.adiciones == null ? '—' : fmtN(a.adiciones)}</b>${plural(a.adiciones, 'Adición ejecutada', 'Adiciones ejecutadas')}</button></li>
        </ul>
      </div>`;

    const sla = (dias, v, antes) => {
      const t = tonoSla(v);
      return `<div class="cm-sla__dato cm-con-ver"><dt><b>${dias}</b> días hábiles</dt><dd class="${t ? 'is-' + t : ''}">${fmtP(v)}${t ? icon({ ok: 'circle-check', warn: 'alert-circle', err: 'alert-triangle' }[t]) : ''}${t ? `<span class="sr-only"> (${textoTono[t]})</span>` : ''}${ver('sla:' + dias, `SLA ${dias} días hábiles`)}</dd><dd class="cm-sla__cambio">${cambio(v, antes, 1, 'pts', true)}</dd></div>`;
    };
    // Sin pendientes no hay alarma: tono neutro y visto bueno
    const alerta = (tono, ic, n, l, clave) => `<li><button type="button" class="cm-alerta cm-alerta--${n ? tono : 'cero'}" data-detalle="${clave}" aria-haspopup="dialog">${icon(n ? ic : 'circle-check')}<b>${fmtN(n)}</b>${l}</button></li>`;
    $('#sla').innerHTML = `
      <div class="cm-hero__cab"><h3 class="cm-hero__label" id="t-sla">Cumplimiento SLA de compromiso</h3><span class="cm-meta">Meta ${META_SLA}%</span></div>
      <dl class="cm-sla">${sla(2, a.sla2, c.previo.sla2)}${sla(4, a.sla4, c.previo.sla4)}</dl>
      <ul class="cm-hero__alertas" aria-label="Alertas">
        ${alerta('err', 'calendar-x', c.vencidas, plural(c.vencidas, 'agenda vencida', 'agendas vencidas'), 'vencidas')}
        ${alerta('warn', 'hourglass', c.proximas, 'próximas a vencer', 'proximas')}
      </ul>`;
  }

  /* ------------------------------------------------------------------------
     6. Highcharts: tema con los tokens de Inelcom
     ------------------------------------------------------------------------ */
  const C = {
    s1: css('--cm-serie-1'), s2: css('--cm-serie-2'), plan: css('--cm-plan'), ejec: css('--cm-ejec'), adic: css('--cm-adic'),
    grid: css('--cm-grid'), eje: css('--cm-eje'), alerta: css('--warning-500'),
    t1: css('--text-primary'), t2: css('--text-secondary'), t3: css('--text-tertiary'), borde: css('--border-default')
  };
  const hayHC = typeof window.Highcharts !== 'undefined';
  if (hayHC) {
    Highcharts.setOptions({
      lang: { decimalPoint: ',', thousandsSep: '.', months: MESES, shortMonths: MES_CORTO },
      chart: { backgroundColor: 'transparent', style: { fontFamily: 'Inter, sans-serif' }, spacing: [8, 4, 4, 4], animation: { duration: 350 } },
      title: { text: null }, credits: { enabled: false }, exporting: { enabled: false },
      colors: [C.s1, C.s2],
      xAxis: { lineColor: C.eje, tickLength: 0, labels: { style: { color: C.t3, fontSize: '12px' } }, title: { text: null } },
      yAxis: { gridLineColor: C.grid, labels: { style: { color: C.t3, fontSize: '12px' } }, title: { text: null } },
      legend: {
        align: 'left', verticalAlign: 'top', margin: 12, padding: 0, itemDistance: 16, symbolRadius: 2, symbolHeight: 10, symbolWidth: 10,
        itemStyle: { color: C.t2, fontSize: '12px', fontWeight: '500' }, itemHoverStyle: { color: C.t1 }
      },
      tooltip: {
        useHTML: true, backgroundColor: '#ffffff', borderColor: C.borde, borderRadius: 8, padding: 10,
        shadow: { color: 'rgba(6,27,55,.12)', offsetX: 0, offsetY: 4, width: 8 }, style: { color: C.t1, fontSize: '12px' }
      },
      plotOptions: {
        series: { animation: { duration: 450 }, states: { inactive: { opacity: 0.35 } } },
        column: { borderWidth: 0, borderRadius: { radius: 4, where: 'end' }, maxPointWidth: 24, pointPadding: 0.06, groupPadding: 0.16 },
        bar: {
          borderWidth: 0, borderRadius: { radius: 4, where: 'end' }, maxPointWidth: 14, pointPadding: 0.14, groupPadding: 0.06,
          dataLabels: { enabled: true, crop: false, overflow: 'allow', style: { color: C.t1, fontSize: '12px', fontWeight: '700', textOutline: 'none' } }
        },
        line: { lineWidth: 2, marker: { enabled: false, radius: 4, symbol: 'circle', lineWidth: 2, lineColor: '#ffffff' } },
        area: { lineWidth: 2, marker: { enabled: false, radius: 4, symbol: 'circle', lineWidth: 2, lineColor: '#ffffff' } }
      },
      accessibility: {
        enabled: true, point: { descriptionFormat: '{point.category}, {series.name}: {point.y:.1f}.' },
        screenReaderSection: { beforeChartFormat: '<div>{chartTitle}</div><div>{chartLongdesc}</div>', afterChartFormat: '{endOfChartMarker}' }
      }
    });
    Highcharts.setOptions({ lang: { accessibility: {
      defaultChartTitle: 'Gráfico', chartContainerLabel: '{title}. Gráfico interactivo.', svgContainerLabel: 'Gráfico interactivo', drillUpButton: 'Volver',
      legend: { legendItem: 'Mostrar u ocultar {itemName}', legendLabel: 'Leyenda', legendLabelNoTitle: 'Leyenda del gráfico' },
      screenReaderSection: { beforeRegionLabel: '', afterRegionLabel: '', endOfChartMarker: 'Fin del gráfico.' }
    } } });
  }
  const NOMBRE_CH = { 'ch-estados': 'Distribución por estado', 'ch-plan': 'Estado de agendas', 'ch-evol': 'Evolución del cumplimiento', 'ch-dim': 'Cumplimiento por grupo', 'ch-causas': 'Proyectos sin cumplir, por responsabilidad y causa',
    'ch-res': 'Resultados por día', 'ch-arr': 'Arrastre, agendas y habilitaciones por día' };

  const CH = {};
  function grafico(id, opts) {
    if (!hayHC) { $('#' + id).innerHTML = '<p class="cm-vacio">No se pudo cargar Highcharts.</p>'; return; }
    if (CH[id]) CH[id].destroy();
    $('#' + id).innerHTML = '';
    CH[id] = Highcharts.chart(id, Object.assign({ lang: { accessibility: { chartContainerLabel: `${NOMBRE_CH[id]}. Gráfico interactivo.`, defaultChartTitle: NOMBRE_CH[id] } } }, opts));
  }
  // Mismo mensaje y mismo alto que el gráfico, para que la tarjeta no salte
  function sinDatos(id, texto) {
    if (CH[id]) { CH[id].destroy(); delete CH[id]; }
    $('#' + id).innerHTML = `<p class="cm-vacio">${texto}</p>`;
  }
  const fila = (color, nombre, valor) => `<div class="cm-tt__r"><span class="cm-tt__s" style="background:${color}"></span>${nombre}<b>${valor}</b></div>`;
  const tt = (titulo, filas) => `<div class="cm-tt"><div class="cm-tt__t">${esc(titulo)}</div>${filas}</div>`;
  // Barras horizontales: una serie, valor en la punta; las filas vacías mantienen el alto de cada barra
  // Margen izquierdo según la etiqueta más larga (hasta el 55 % del ancho), para que ninguna quede cortada
  const lienzo = document.createElement('canvas').getContext('2d');
  const anchoTexto = t => { lienzo.font = '12px Inter, sans-serif'; return lienzo.measureText(t).width; };
  function barras(id, data, cats, fmt, extra, alElegir) {
    const parte = id === 'ch-causas'; // las causas son largas y empiezan parecido: van en dos líneas en vez de cortarse
    const tope = $('#' + id).clientWidth * (parte ? .64 : .55), largo = Math.max(0, ...cats.map(anchoTexto)) * 1.08 + 24;
    const izq = Math.ceil(Math.min(tope, largo));
    grafico(id, Object.assign({
      chart: { type: 'bar', marginRight: extra.derecha || 52, marginLeft: izq, events: extra.eventos || {} },
      legend: { enabled: false },
      xAxis: { categories: cats, min: 0, max: cats.length - 1, lineColor: 'transparent', labels: { style: Object.assign({ color: C.t2, fontSize: parte && tope < 200 ? '11px' : '12px', whiteSpace: 'nowrap' }, largo > tope ? Object.assign({ width: (izq - 12) + 'px' }, parte ? { whiteSpace: 'normal', textOverflow: 'none' } : { textOverflow: 'ellipsis' }) : {}) } },
      tooltip: { formatter: function () { return tt(this.point.name, fila(this.point.color, this.series.name, fmt(this.y))); } },
      plotOptions: { bar: { cursor: 'pointer', point: { events: { click: function () { alElegir(this.name); } } }, dataLabels: { formatter: function () { return fmt(this.y); } } } }
    }, extra));
    if (!CH[id]) return;
    // El nombre de cada barra también abre su detalle
    const ticks = CH[id].xAxis[0].ticks;
    data.forEach((d, i) => { const l = ticks[i] && ticks[i].label; if (l) l.addClass('cm-etiqueta').on('click', () => alElegir(d.name)); });
  }

  /* ------------------------------------------------------------------------
     7. Gráficos
     ------------------------------------------------------------------------ */
  // Cortes de tiempo para la evolución: últimos 30 días hábiles, 12 semanas o 6 meses
  function semanas(desde) {
    const out = [];
    const d = aFecha(desde); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    for (; iso(d) <= HOY; d.setDate(d.getDate() + 7)) {
      const dom = new Date(d); dom.setDate(dom.getDate() + 6);
      const r = [ordDe(iso(d)), Math.min(ordDe(iso(dom)) - (esHabil(dom) ? 0 : 1), H - 1)];
      if (r[1] >= r[0]) out.push({ r, cat: fmtFc(iso(d)), nombre: `Semana del ${fmtFc(iso(d))}` });
    }
    return out;
  }
  function cortes(gran) {
    if (gran === 'semana') return semanas(restarDias(HOY, 7 * 11));
    const out = [];
    if (gran === 'dia') {
      for (let i = ordDe(restarDias(HOY, 29)); i < H; i++) out.push({ r: [i, i], cat: fmtFc(HAB[i]), nombre: fmtF(HAB[i]) });
    } else {
      const d = aFecha(HOY);
      for (let k = 5; k >= 0; k--) {
        const ini = new Date(d.getFullYear(), d.getMonth() - k, 1), fin = new Date(d.getFullYear(), d.getMonth() - k + 1, 0);
        out.push({ r: [ordDe(iso(ini)), Math.min(ordDe(iso(fin)) - (esHabil(fin) ? 0 : 1), H - 1)], cat: MES_CORTO[ini.getMonth()], nombre: MESES[ini.getMonth()] + ' ' + ini.getFullYear() });
      }
    }
    return out;
  }
  // Cortes del período elegido en el filtro, agrupados por día, semana o mes
  function cortesPeriodo(r, gran) {
    const out = [];
    if (gran === 'dia') {
      for (let i = r[0]; i < H; i++) out.push({ r: [i, i], cat: fmtFc(HAB[i]), nombre: fmtF(HAB[i]) });
      return out;
    }
    if (gran === 'mes') {
      const d0 = aFecha(HAB[r[0]]), d1 = aFecha(HOY);
      for (let m = new Date(d0.getFullYear(), d0.getMonth(), 1); m <= d1; m.setMonth(m.getMonth() + 1)) {
        const fin = new Date(m.getFullYear(), m.getMonth() + 1, 0);
        out.push({
          r: [Math.max(ordDe(iso(m)), r[0]), Math.min(ordDe(iso(fin)) - (esHabil(fin) ? 0 : 1), H - 1)],
          cat: MES_CORTO[m.getMonth()], nombre: MESES[m.getMonth()] + ' ' + m.getFullYear()
        });
      }
      return out;
    }
    return semanas(HAB[r[0]]).map(k => Object.assign(k, { r: [Math.max(k.r[0], r[0]), k.r[1]] }));
  }
  const ejecutadaATiempo = a => a.estado === 'ejecutada' && a.ejec <= a.comp;
  const conCompromisoEn = (lista, r) => lista.filter(a => en(a.comp, r) && a.comp < H && a.estado !== 'cancelada');

  // Evolución del volumen de compromiso y de la agenda específica
  function gEvolucion(c) {
    const conDatos = g => cortes(g).filter(k => k.r[1] >= PRIMERO), cs = conDatos(st.gran), nSem = conDatos('semana').length, nMes = conDatos('mes').length;
    $('label[for="g-semana"]').textContent = `${nSem} ${plural(nSem, 'semana', 'semanas')}`;
    $('label[for="g-mes"]').textContent = `${nMes} ${plural(nMes, 'mes', 'meses')}`;
    if (!c.lista.length) return sinDatos('ch-evol', 'Sin agendas para mostrar');
    const vals = cs.map(k => compromiso(c.lista, k.r));
    const red = v => v == null ? null : +v.toFixed(1);
    const serie = clave => vals.map((v, i) => ({ y: red(v[clave]), nombre: cs[i].nombre }));
    const todos = vals.flatMap(v => [v.volumen, v.especifica]).filter(v => v != null);
    const ejeMin = Math.max(0, Math.floor((Math.min(...todos, 100) - 3) / 5) * 5);
    const ultimo = () => ({ enabled: true, crop: false, overflow: 'allow', align: 'left', x: 6, y: 4, allowOverlap: false,
      style: { fontSize: '13px', fontWeight: '700', color: C.t1, textOutline: 'none' },
      formatter: function () { return this.point.index === cs.length - 1 ? fmtP(this.y) : null; } });
    // Clic en cualquier punto o zona del gráfico: detalle del día, semana o mes más cercano
    const elegir = i => { if (cs[i]) abrirDetalle('corte', cs[i]); };
    grafico('ch-evol', {
      chart: { type: 'line', spacingTop: 20, marginRight: 52, events: { click: e => elegir(Math.round(e.xAxis[0].value)) } },
      plotOptions: { series: { cursor: 'pointer', point: { events: { click: function () { elegir(this.index); } } } } },
      legend: { enabled: true, align: 'center', verticalAlign: 'bottom', margin: 12, itemDistance: 24, itemStyle: { color: C.t2, fontSize: '12px', fontWeight: '400' } },
      xAxis: { categories: cs.map(k => k.cat), labels: { step: Math.max(st.gran === 'dia' ? 3 : 1, Math.ceil(cs.length * 44 / Math.max(1, $('#ch-evol').clientWidth - 90))), rotation: 0 }, crosshair: { color: C.grid, width: 1 } },
      yAxis: { min: ejeMin, max: 100, tickInterval: 100 - ejeMin <= 30 ? 5 : 10, labels: { format: '{value}%' } },
      tooltip: { shared: true, formatter: function () { return tt(this.points[0].point.nombre, this.points.map(p => fila(p.color, p.series.name, fmtP(p.y))).join('')); } },
      series: [
        { name: 'Volumen de compromiso', color: C.plan, data: serie('volumen'), dataLabels: ultimo() }, // sin relleno: el eje no parte de cero
        { name: 'Agenda específica', color: C.s1, data: serie('especifica'), dataLabels: ultimo() }
      ].slice(0, REAL ? 1 : 2)
    });
  }

  const PLAN = [
    { nombre: 'Planificadas', color: C.plan, es: (a, r) => !a.adicional && en(a.fecha, r) && a.estado !== 'cancelada', desc: 'Agendas con visita fijada en este período, sin contar las canceladas.' },
    { nombre: 'Ejecutadas', color: C.ejec, es: (a, r) => !a.adicional && ejecutadaEn(r)(a), desc: 'Agendas planificadas que se ejecutaron en este período.' },
    { nombre: 'Adicionadas', color: C.adic, es: (a, r) => a.adicional && ejecutadaEn(r)(a), desc: 'Agendas creadas y ejecutadas el mismo día.' }
  ];
  const conDatosDesde = r => [Math.max(r[0], PRIMERO), r[1]];
  function gPlan(c) {
    const cs = cortesPeriodo(conDatosDesde(c.r), st.granPlan);
    if (!cs.some(k => c.lista.some(a => PLAN.some(p => p.es(a, k.r))))) return sinDatos('ch-plan', 'Sin agendas en el período');
    const serie = i => ({
      name: PLAN[i].nombre, stack: i ? 'ejec' : 'plan', color: PLAN[i].color, data: cs.map(k => ({ y: c.lista.filter(a => PLAN[i].es(a, k.r)).length, nombre: k.nombre })),
      point: { events: { click: function () { abrirDetalle('plan:' + i, cs[this.index]); } } }
    });
    const adic = cs.map(k => c.lista.filter(a => PLAN[2].es(a, k.r)).length);
    grafico('ch-plan', {
      chart: { type: 'column' },
      legend: { align: 'center', verticalAlign: 'bottom', margin: 12, itemDistance: 24, itemStyle: { color: C.t2, fontSize: '12px', fontWeight: '400' } },
      xAxis: { categories: cs.map(k => k.cat), labels: { step: cs.length > 16 ? Math.ceil(cs.length / 12) : 1 } },
      yAxis: { allowDecimals: false, reversedStacks: false, stackLabels: { enabled: cs.length <= 6, crop: false, overflow: 'allow', allowOverlap: true, style: { color: C.t2, fontSize: '11px', fontWeight: '600', textOutline: 'none' },
        formatter: function () { const n = this.stack === 'ejec' ? adic[this.x] : 0; return n ? `+${n}` + ($('#ch-plan').clientWidth / cs.length > 90 ? ' ' + plural(n, 'adición', 'adiciones') : '') : ''; } } },
      tooltip: { shared: true, formatter: function () { return tt(this.points[0].point.nombre, this.points.map(p => fila(p.color, p.series.name, fmtN(p.y))).join('')); } },
      plotOptions: { column: { cursor: 'pointer', stacking: 'normal', maxPointWidth: 32, borderWidth: 1, borderColor: '#ffffff', borderRadius: { radius: 4, where: 'end', scope: 'stack' }, groupPadding: cs.length > 10 ? 0.12 : 0.22 } },
      series: [serie(0), serie(1), serie(2)].slice(0, REAL ? 2 : 3)
    });
  }

  /* --- Listas con buscador y paginación: 10 elementos por página --- */
  const POR_PAGINA = 10;
  const sinTilde = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const LISTAS = { dim: { q: '', pag: 1, args: null }, causas: { q: '', pag: 1, args: null } };
  const DIM = {
    proyecto: { etiq: a => PROY[a.proyectoId].codigo, titulo: 'proyecto', unidad: ['proyecto', 'proyectos'] },
    region: { etiq: a => a.region, titulo: 'región', unidad: ['región', 'regiones'] },
    zona: { etiq: a => a.zona, titulo: 'zona', unidad: ['zona', 'zonas'] },
    tipo: { etiq: a => tipoLabel[a.tipo] || a.tipo, titulo: 'tipo de trabajo', unidad: ['tipo de trabajo', 'tipos de trabajo'] }
  };

  // todos: la lista completa, con orden y colores ya fijados (cada elemento conserva su color al buscar o paginar)
  function pintarLista(id, todos, fmt, serie, ejeMax, unidad, armar, tam = POR_PAGINA) { // armar: series propias, en vez de una sola barra
    const L = LISTAS[id];
    L.args = [todos, fmt, serie, ejeMax, unidad, armar, tam];
    const q = sinTilde(L.q.trim());
    const hallados = q ? todos.filter(d => sinTilde(d.name).includes(q)) : todos;
    const paginas = Math.max(1, Math.ceil(hallados.length / tam));
    L.pag = Math.min(Math.max(1, L.pag), paginas);
    const desde = (L.pag - 1) * tam, pagina = hallados.slice(desde, desde + tam);
    $('#q-' + id).disabled = !todos.length;

    $('#pie-' + id).textContent = hallados.length
      ? `${desde + 1}–${desde + pagina.length} de ${hallados.length} ${plural(hallados.length, unidad[0], unidad[1])}`
      : '';
    const nav = $('#pager-' + id);
    nav.hidden = paginas <= 1;
    nav.innerHTML = nav.hidden ? '' : `<button type="button" class="btn btn--secondary btn--sm" data-pagina="${L.pag - 1}"${L.pag === 1 ? ' disabled' : ''}>${icon('chevron-left')}Anterior</button>
      <button type="button" class="btn btn--secondary btn--sm" data-pagina="${L.pag + 1}"${L.pag === paginas ? ' disabled' : ''}>Siguiente${icon('chevron-right')}</button>`;

    if (!pagina.length) {
      if (CH['ch-' + id]) { CH['ch-' + id].destroy(); delete CH['ch-' + id]; }
      $('#ch-' + id).innerHTML = `<p class="cm-vacio">${todos.length ? `Sin resultados para “${esc(L.q.trim())}”` : L.vacio || 'Sin datos en el período'}</p>`;
      return;
    }
    const cats = pagina.map(d => d.name);
    while (cats.length < Math.min(tam, todos.length)) cats.push('');
    const data = pagina.map(d => Object.assign({}, d));
    barras('ch-' + id, data, cats, fmt, armar ? armar(data, ejeMax) : { yAxis: { visible: false, min: 0, max: ejeMax }, series: [{ name: serie, data }] }, name => abrirDetalle((id === 'dim' ? 'dimension:' : 'porque:') + name));
  }

  // Por qué se incumple: responsabilidad y causa de los proyectos con agendas sin cumplir en el período
  const PORQUE = {
    resp: { nombre: 'Responsabilidad', unidad: ['responsabilidad', 'responsabilidades'], tam: 11 }, // caben todas en una página
    causa: { nombre: 'Causa', unidad: ['causa', 'causas'], tam: 10 }
  };
  const porQue = p => p.resp ? `Responsabilidad: ${p.resp} · Causa: ${p.causa || 'sin informar'}` : '';
  const sinCumplirEn = (lista, r) => conCompromisoEn(lista, r).filter(a => !ejecutadaATiempo(a));
  function gPorQue(c) {
    const d = PORQUE[st.porque], cuenta = {};
    new Set(sinCumplirEn(c.lista, c.r).map(a => a.proyectoId)).forEach(id => { const n = PROY[id][st.porque]; if (n) cuenta[n] = (cuenta[n] || 0) + 1; });
    const todos = Object.entries(cuenta).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'es'))
      .map(([name, y], i) => ({ name, y, color: i === 0 ? C.alerta : C.s1 })); // la principal, destacada
    $('#q-causas').placeholder = 'Buscar ' + d.unidad[0];
    LISTAS.causas.vacio = PROYECTOS.some(p => p.resp) ? '' : 'Falta cargar la responsabilidad y la causa de los proyectos';
    pintarLista('causas', todos, fmtN, 'Proyectos', Math.max(1, ...todos.map(x => x.y)) * 1.1, d.unidad, null, d.tam);
  }

  // Barra de cada grupo: sin cumplir + cumplidas, con "cumplidas de total" en la punta
  const pctCorto = x => x.ok === x.n ? 100 : x.ok ? Math.min(99, Math.max(1, Math.round(x.ok / x.n * 100))) : 0; // 100% solo si se cumplieron todas
  const cumplidasDe = x => `${fmtN(x.ok)} de ${fmtN(x.n)}`;
  function apiladas(data, max) {
    const conPct = $('#ch-dim').clientWidth >= 360; // en el teléfono el porcentaje queda en el detalle flotante: las barras necesitan ese ancho
    const anchoPunta = x => anchoTexto(cumplidasDe(x)) * 1.1 + (conPct ? 6 + anchoTexto(pctCorto(x) + '%') : 0);
    const abrir = { events: { click: function () { abrirDetalle('dimension:' + this.name); } } };
    const serie = (name, color, y) => ({ name, color, data: data.map(x => ({ name: x.name, y: y(x) })), point: abrir });
    return {
      derecha: Math.ceil(Math.max(...data.map(anchoPunta))) + 10,
      eventos: { render: function () { // la etiqueta va en la punta de cada barra, también en la más larga
        if (this.cmPuntas) this.cmPuntas.destroy();
        const g = this.cmPuntas = this.renderer.g('puntas').attr({ zIndex: 6 }).add();
        data.forEach((x, i) => this.renderer.text(cumplidasDe(x), this.yAxis[0].toPixels(x.n) + 6, this.xAxis[0].toPixels(i) + 4).css({ color: C.t1, fontSize: '12px', fontWeight: '700' }).add(g));
        if (conPct) data.forEach((x, i) => this.renderer.text(pctCorto(x) + '%', this.yAxis[0].toPixels(x.n) + 12 + anchoTexto(cumplidasDe(x)) * 1.1, this.xAxis[0].toPixels(i) + 4).css({ color: C.t2, fontSize: '12px' }).add(g));
      } },
      yAxis: { labels: { enabled: false }, gridLineWidth: 0, min: 0, max, endOnTick: false, reversedStacks: false },
      tooltip: { shared: true, formatter: function () { const x = data[this.points[0].point.index]; return x ? tt(x.name, fila(C.alerta, 'Sin cumplir', fmtN(x.y)) + fila(C.s2, 'Cumplidas', fmtN(x.ok)) + fila('transparent', 'Cumplimiento', fmtP(pct(x.ok, x.n)))) : false; } },
      plotOptions: { bar: { cursor: 'pointer', stacking: 'normal', borderWidth: 1, borderColor: '#ffffff', borderRadius: { radius: 4, where: 'end', scope: 'stack' }, dataLabels: { enabled: false } } },
      series: [serie('Sin cumplir', C.alerta, x => x.y), serie('Cumplidas', C.s2, x => x.ok)]
    };
  }
  function gDimension(c) {
    const d = DIM[st.dim];
    $('#dim-nombre').textContent = d.titulo;
    $('#q-dim').placeholder = 'Buscar ' + d.titulo;
    const grupos = {};
    conCompromisoEn(c.lista, c.r).forEach(a => {
      const g = grupos[d.etiq(a)] || (grupos[d.etiq(a)] = { n: 0, ok: 0 });
      g.n++; if (ejecutadaATiempo(a)) g.ok++;
    });
    // Primero donde hay más agendas sin cumplir
    const todos = Object.entries(grupos).map(([name, g]) => ({ name, n: g.n, ok: g.ok, y: g.n - g.ok })).sort((x, y) => y.y - x.y || y.n - x.n || x.name.localeCompare(y.name, 'es', { numeric: true }));
    leyenda('dim', todos.length ? [['Sin cumplir', '--warning-500'], ['Cumplidas', '--cm-serie-2']] : []);
    pintarLista('dim', todos, fmtN, 'Agendas', Math.max(1, ...todos.map(x => x.n)), d.unidad, apiladas);
  }

  /* ------------------------------------------------------------------------
     8. Modal de detalle: de qué proyectos y agendas sale cada indicador
     Cada entrada devuelve las mismas agendas que cuenta el indicador:
       tipo 'conteo'   → agendas por proyecto y % del total
       tipo 'razon'    → cuántas cumplen (ok) sobre la base, por proyecto
       tipo 'promedio' → promedio de días (dias) por proyecto
       tipo 'meta'     → ejecutadas frente al volumen comprometido, por proyecto
     ------------------------------------------------------------------------ */
  const conDias = n => n == null ? '—' : `${fmtN(n)} ${plural(n, 'día', 'días')}`;
  const promDias = v => v == null ? '—' : `${fmtD(v)} días`;
  const fechaH = i => i == null ? '—' : fmtF(HAB[i]);
  const ESTADO_AG = {
    'por agendar': ['Por agendar', 'pending'], confirmada: ['Confirmada', 'scheduled'], 'en ejecucion': ['En ejecución', 'running'], ejecutada: ['Ejecutada', 'done'],
    reagendada: ['Reagendada', 'pending'], pospuesta: ['Pospuesta', 'pending'], suspendida: ['Suspendida', 'suspended'], cancelada: ['Cancelada', '']
  };
  const COLS = {
    solicitud: ['Solicitud', a => fechaH(a.sol)],
    agendada: ['Agendamiento', a => fechaH(a.ag)],
    visita: ['Fecha de visita', a => a.iso ? fmtF(a.iso) : fechaH(a.fecha)],
    compromiso: ['Compromiso', a => fechaH(a.comp)],
    ejecucion: ['Ejecución', a => fechaH(a.ejec)],
    dias: ['Días', (a, d) => conDias(d.dias(a)), 'num'],
    vencidaHace: ['Vencida hace', a => conDias(H - a.comp), 'num'],
    vence: ['Vence', a => a.comp === H ? 'Hoy' : fechaH(a.comp)],
    origen: ['Origen', a => a.adicional ? 'Adición' : 'Planificada'],
    error: ['Error de carga', a => a.error || '—', 'texto'],
    zona: ['Zona', a => a.zona],
    cluster: ['Clúster', a => a.clus],
    resultado: ['Resultado', (a, d) => `<span class="cm-res cm-res--${d.ok(a) ? 'ok' : 'err'}">${icon(d.ok(a) ? 'circle-check' : 'circle-x')}${d.resultado[d.ok(a) ? 0 : 1]}</span>`, 'html'],
    estado: ['Estado', a => `<span class="ar-agenda-state ar-agenda-state--${ESTADO_AG[a.estado][1]}">${ESTADO_AG[a.estado][0]}</span>`, 'html']
  };
  const NOMBRE_RES = { exitosa: 'Exitosa', pext: 'PEXT OK', continua: 'Continuación', finalizado: 'Finalizado', fallida: 'Fallida', sinres: 'Sin resultado', ejecucion: 'En ejecución', agendado: 'Agendado' };
  const UN_ACCESO = ['acceso', 'accesos'];
  const alDia = () => `Al ${fmtF(HOY)}`;

  function definirDetalle(clave, corte) {
    const c = calcular(), r = c.r, l = c.lista, sep = clave.indexOf(':');
    const k = sep < 0 ? clave : clave.slice(0, sep), x = sep < 0 ? '' : clave.slice(sep + 1);
    const cargadas = l.filter(a => en(a.ag, r) && (a.sync === 'ok' || a.sync === 'error'));
    const enFecha = l.filter(a => en(a.fecha, r) && a.fecha < H && a.estado !== 'cancelada');
    const cumplen = ['Cumple', 'No cumple'];
    switch (k) {
      case 'sync-exito': return { titulo: 'Éxito de la automatización', valor: fmtP(pct(c.sync.ok, c.sync.ok + c.sync.err)), desc: 'Agendas que se cargaron sin errores en el Centro de operaciones, sobre el total procesado.',
        tipo: 'razon', lista: cargadas, ok: a => a.sync === 'ok', resultado: ['Sincronizada', 'Con error'], cab: ['Sincronizadas', 'Procesadas', 'Éxito'], cols: ['agendada', 'error', 'resultado'] };
      case 'sync-ok': return { titulo: 'Agendas sincronizadas', valor: fmtN(c.sync.ok), desc: 'Agendas cargadas correctamente en el Centro de operaciones.', tipo: 'conteo', lista: cargadas.filter(a => a.sync === 'ok'), cols: ['agendada', 'visita', 'estado'] };
      case 'sync-pend': return { titulo: 'Pendientes de sincronización', valor: fmtN(c.sync.pend), desc: 'Agendas que todavía no se cargan en el Centro de operaciones.', periodo: alDia(), tipo: 'conteo', lista: l.filter(a => a.sync === 'pendiente'), cols: ['agendada', 'visita', 'estado'] };
      case 'sync-err': return { titulo: 'Agendas con errores de carga', valor: fmtN(c.sync.err), desc: 'Agendas que el Centro de operaciones rechazó y hay que corregir.', tipo: 'conteo', lista: cargadas.filter(a => a.sync === 'error'), cols: ['agendada', 'error', 'estado'] };
      case 'solicitudes': return { titulo: 'Solicitudes de agenda', valor: fmtN(c.gestion.total), desc: REAL ? 'Agendas con fecha en el período, en el estado en que están hoy.' : 'Solicitudes recibidas en el período, en el estado en que están hoy.', tipo: 'conteo', lista: c.solicitudes, cols: ['solicitud', 'visita', 'estado'] };
      case 'accesos': { // la agenda más reciente de cada acceso
        const ult = {}; c.solicitudes.forEach(a => { if (!ult[a.acceso] || a.id > ult[a.acceso].id) ult[a.acceso] = a; });
        return { titulo: 'Accesos únicos', valor: fmtN(c.gestion.accesos), desc: 'Accesos distintos con solicitudes en el período, con su agenda más reciente.', tipo: 'conteo', unidad: UN_ACCESO, lista: Object.values(ult), cols: ['cluster', 'visita', 'estado'] };
      }
      case 'acceso': { // con |PEXT: solo las que cuenta la bandeja de arrastre
        const [cod, rol] = x.split('|'), a = ACCS.find(y => y.cod === cod), p = PROY[a.proyectoId], lista = a.visitas.filter(v => v.dia <= H && (!rol || v.rol === rol)), dias = diasDesde(a.visitas[0].dia);
        return { titulo: 'Acceso @' + a.cod, valor: `${fmtN(lista.length)} <small>${rol ? plural(lista.length, 'agenda de ' + rol, 'agendas de ' + rol) : plural(lista.length, 'visita', 'visitas')}</small>`, desc: '', periodo: a.clus,
          datos: [['Primera visita', dias ? `Hace ${fmtN(dias)} ${plural(dias, 'día', 'días')}` : 'Hoy'], ['Zona', a.visitas[0].zona], ['Jefe de proyecto', p.jefe], ['Jefe de área', p.area], ['Gerencia comercial', p.gerencia]],
          tipo: 'conteo', ficha: true, uno: true, archivo: 'acceso-' + a.cod, lista, orden: (y, z) => z.dia - y.dia };
      }
      case 'cluster': {
        const [cl, gr] = x.split('|'), lista = c.solicitudes.filter(a => a.clus === cl && grupoCl(a) === gr);
        return { titulo: `${cl}: agendas ${GRUPOS.find(g => g[0] === gr)[1].toLowerCase()}`, valor: fmtN(lista.length), desc: gr === 'sinestado' ? 'Agendas con error de carga: el Centro de operaciones no confirma su estado.' : '', tipo: 'conteo', ficha: true, lista };
      }
      case 'cluster-alerta': {
        const lista = c.solicitudes.filter(fueraDeUso);
        return { titulo: 'Agendas en clústeres C5 a C8', valor: fmtN(lista.length), desc: 'No debería haber agendas en estos clústeres.', tipo: 'conteo', ficha: true, lista };
      }
      case 'lista': return Object.assign({ valor: fmtN(corte.lista.length), desc: '', tipo: 'conteo', ficha: true }, corte); // desde los gráficos por día
      case 'agendado': return { titulo: 'Cumplimiento de lo agendado', valor: fmtP(c.actual.agendado), desc: 'Agendas ejecutadas, sobre las que ya tuvieron su fecha de visita.',
        tipo: 'razon', lista: enFecha, ok: a => a.estado === 'ejecutada', resultado: ['Ejecutada', 'Sin ejecutar'], cab: ['Ejecutadas', 'Agendadas', 'Cumplimiento'], cols: ['visita', 'ejecucion', 'estado'] };
      case 'estado': {
        const nombre = ETAPAS.find(e => e[0] === x)[1];
        const de = { porAgendar: ['por agendar'], confirmadas: ['confirmada'], enEjecucion: ['en ejecucion'], ejecutadas: ['ejecutada'], reagendadas: ['reagendada'], pospuestas: ['pospuesta'], suspendidas: ['suspendida'], canceladas: ['cancelada'] }[x];
        const extra = { porAgendar: ['solicitud', 'zona'], confirmadas: ['visita', 'compromiso'], enEjecucion: ['visita', 'compromiso'], ejecutadas: ['visita', 'ejecucion'] }[x] || ['visita', 'zona'];
        return { titulo: 'Agendas ' + nombre.toLowerCase(), valor: fmtN(c.gestion[x]), desc: `${REAL ? 'Agendas' : 'Solicitudes'} del período que hoy están en este estado.`, tipo: 'conteo', lista: c.solicitudes.filter(a => de.includes(a.estado)), cols: [...extra, 'estado'] };
      }
      case 'dias-agendar': return { titulo: 'Días desde solicitud a agendamiento', valor: promDias(c.tiempos.solAg), desc: 'Promedio de días hábiles entre la solicitud y el agendamiento.', tipo: 'promedio', lista: l.filter(a => en(a.ag, r)), dias: a => a.ag - a.sol, cols: ['solicitud', 'agendada', 'dias'] };
      case 'dias-ejecutar': return { titulo: 'Días desde agendamiento a ejecución', valor: promDias(c.tiempos.agEj), desc: 'Promedio de días hábiles entre el agendamiento y la ejecución.', tipo: 'promedio', lista: l.filter(ejecutadaEn(r)), dias: a => a.ejec - a.ag, cols: ['agendada', 'ejecucion', 'dias'] };
      case 'atraso': return { titulo: 'Días de atraso', valor: promDias(c.tiempos.atraso), desc: 'Promedio de días hábiles de atraso de las agendas ejecutadas después de su fecha de compromiso.', tipo: 'promedio', lista: l.filter(a => ejecutadaEn(r)(a) && a.ejec > a.comp), dias: a => a.ejec - a.comp, cols: ['compromiso', 'ejecucion', 'dias'] };
      case 'volumen': return { titulo: 'Volumen de compromiso', valor: fmtP(c.actual.volumen), desc: REAL ? 'Agendas finalizadas sobre las agendadas del período.' : 'Todas las agendas ejecutadas, incluidas las adiciones, sobre el volumen comprometido.', tipo: 'meta', r, lista: l.filter(ejecutadaEn(r)), cols: ['visita', 'ejecucion', 'origen'] };
      case 'especifica': return { titulo: 'Agenda específica', valor: fmtP(c.actual.especifica), desc: 'Agendas ejecutadas sin contar las adiciones, sobre el volumen comprometido.', tipo: 'meta', r, lista: l.filter(a => ejecutadaEn(r)(a) && !a.adicional), cols: ['visita', 'ejecucion', 'estado'] };
      case 'adiciones': return { titulo: 'Adiciones ejecutadas', valor: fmtN(c.actual.adiciones), desc: 'Agendas creadas y ejecutadas el mismo día.', tipo: 'conteo', lista: l.filter(a => ejecutadaEn(r)(a) && a.adicional), cols: ['ejecucion', 'zona', 'estado'] };
      case 'sla': return { titulo: `SLA de ${x} días hábiles`, valor: fmtP(x === '2' ? c.actual.sla2 : c.actual.sla4), desc: `Agendas con plazo de ${x} días hábiles ejecutadas a más tardar en su fecha de compromiso.`,
        tipo: 'razon', lista: conCompromisoEn(l, r).filter(a => DIAS_SLA[a.cluster] === +x), ok: ejecutadaATiempo, resultado: cumplen, cab: ['Cumplen', 'Con compromiso', 'Cumplimiento'], cols: ['compromiso', 'ejecucion', 'resultado'] };
      case 'vencidas': return { titulo: 'Agendas vencidas', valor: fmtN(c.vencidas), desc: 'Agendas sin ejecutar cuya fecha de compromiso ya pasó.', periodo: alDia(), tipo: 'conteo', lista: l.filter(a => abiertas(a) && a.comp < H), orden: (a, b) => a.comp - b.comp, cols: ['compromiso', 'vencidaHace', 'estado'] };
      case 'proximas': return { titulo: 'Agendas próximas a vencer', valor: fmtN(c.proximas), desc: 'Agendas sin ejecutar con compromiso para hoy o el siguiente día hábil.', periodo: alDia(), tipo: 'conteo', lista: l.filter(a => abiertas(a) && (a.comp === H || a.comp === H + 1)), orden: (a, b) => a.comp - b.comp, cols: ['visita', 'vence', 'estado'] };
      case 'plan': {
        const p = PLAN[+x], lista = l.filter(a => p.es(a, corte.r));
        return { titulo: 'Agendas ' + p.nombre.toLowerCase(), valor: fmtN(lista.length), desc: p.desc, periodo: corte.nombre, tipo: 'conteo', lista, cols: ['visita', 'ejecucion', 'estado'] };
      }
      case 'corte': {
        const v = compromiso(l, corte.r);
        const valor = REAL ? fmtP(v.volumen) : `${fmtP(v.volumen)} <small>volumen de compromiso</small> ${fmtP(v.especifica)} <small>agenda específica</small>`;
        return { titulo: 'Cumplimiento de agenda', valor, desc: '', periodo: corte.nombre, tipo: 'meta', r: corte.r, conEspecifica: !REAL, lista: l.filter(ejecutadaEn(corte.r)), cols: ['visita', 'ejecucion', 'origen'] };
      }
      case 'dimension': {
        const lista = conCompromisoEn(l, r).filter(a => DIM[st.dim].etiq(a) === x);
        return { titulo: st.dim === 'proyecto' ? 'Cumplimiento del proyecto' : 'Cumplimiento en ' + x, valor: fmtP(pct(lista.filter(ejecutadaATiempo).length, lista.length)), desc: (st.dim === 'proyecto' && lista.length && porQue(PROY[lista[0].proyectoId])) || 'Agendas ejecutadas a más tardar en su fecha de compromiso.',
          tipo: 'razon', lista, ok: ejecutadaATiempo, resultado: cumplen, cab: ['Cumplen', 'Con compromiso', 'Cumplimiento'], cols: ['compromiso', 'ejecucion', 'resultado'] };
      }
      case 'porque': {
        const otra = st.porque === 'resp' ? 'causa' : 'resp', lista = sinCumplirEn(l, r).filter(a => PROY[a.proyectoId][st.porque] === x);
        const ids = [...new Set(lista.map(a => a.proyectoId))];
        return { titulo: `${PORQUE[st.porque].nombre}: ${x}`, valor: `${fmtN(ids.length)} <small>${plural(ids.length, 'proyecto', 'proyectos')} sin cumplir</small>`, desc: ids.length === 1 ? `${PORQUE[otra].nombre}: ${PROY[ids[0]][otra] || 'sin informar'}` : '',
          tipo: 'conteo', colProy: [PORQUE[otra].nombre, p => p[otra] || '—'], lista, cols: ['visita', 'compromiso', 'estado'] };
      }
    }
    return null;
  }


  /* --- Ficha de cada agenda: todo lo que se sabe de ella (hora, lugar, técnico, resultado RED, gestión B2B y comentario) ---
     Con los datos reales sale del archivo y lo que no trae queda vacío. En los simulados se inventa con el azar propio de
     cada agenda y cada acceso, así siempre es igual y no cambia ningún indicador. */
  const FICTICIO = {
    calles: ['AV. LOS ALERCES', 'CALLE LAS ENCINAS', 'AV. DEL PARQUE', 'PASAJE EL MOLINO', 'CALLE LOS TILOS', 'AV. RIO CLARO', 'CALLE LA ESTACION', 'AV. LAS TORRES', 'CALLE EL MIRADOR', 'AV. COSTANERA NORTE'],
    contactos: ['Amparo Leiton', 'Benjamín Oróstica', 'Camilo Duarte', 'Dominga Farías', 'Emilio Santander', 'Florencia Maturana', 'Gaspar Villalón', 'Josefa Quintul', 'Lucas Arancibia', 'Martina Ovalle'],
    zonas: ['Ulises Carrasco', 'Verónica Almendras', 'Waldo Inzunza', 'Ximena Toledo', 'Yerko Balmaceda'],
    horas: ['10:00', '10:00', '10:00', '10:00', '10:00', '09:00', '09:00', '11:00', '14:00', '08:00', '15:30'],
    obs: {
      Comercial: ['Cliente no autoriza el ingreso', 'Falta el permiso de la administración del edificio', 'El contacto no responde en el sitio', 'Cliente pide una nueva fecha', 'Sala de equipos sin acceso'],
      'Técnico': ['Ducto obstruido, requiere obra civil', 'Sin fibra disponible en la caja', 'Falta un equipo para terminar', 'Atenuación fuera de rango'],
      continua: ['Tendido en curso, continúa otro día', 'Fusión pendiente en la cámara', 'Se avanza en la canalización interna'],
      sigue: ['Configuración en curso, continúa otro día', 'Faltan las pruebas con el cliente', 'Falta validar el servicio'], // continuación que no es de PEXT
      pext: ['Planta externa terminada', 'Fibra tendida y medida'], exitosa: ['Servicio habilitado y probado', 'Servicio en línea, cliente conforme'],
      finalizado: ['Trabajo terminado y documentado'], ejecucion: ['En sitio']
    },
    b2b: { bien: ['Cierre validado con el cliente', 'Evidencias revisadas'], mal: ['Se coordina una nueva fecha con el cliente', 'Se solicita el permiso de ingreso', 'Se escala al jefe de área'] },
    trabajo: {
      PEXT: ['Tender fibra desde la cámara hasta la sala de equipos del cliente.', 'Construir la acometida y dejar la fibra medida.', 'Continuar el tendido por la canalización existente.'],
      'Habilitación': ['Habilitar el enlace de internet de 100 Mbps.', 'Subir el enlace a 200 Mbps y configurar el puerto en modo troncal.', 'Habilitar el servicio y probar con el cliente.'],
      IDD: ['Instalar el equipo del cliente y dejarlo en línea.'], E2E: ['Hacer la planta externa y la habilitación en una sola visita.']
    }
  };
  function ficha(a) {
    if (a.ficha) return a.ficha;
    if (a.iso) return (a.ficha = { hora: a.hora || '', fin: a.horaFin || '', tecnico: a.tecnico || '', calle: '', contacto: '', fono: '', respZona: '', quiebre: a.quiebre || '', obs: '', b2b: '', b2bQuiebre: '', b2bObs: '', comentario: a.comentario || '' });
    const de = (az, l) => l[Math.floor(az() * l.length)], F = FICTICIO;
    const x = mulberry32(+a.acceso * 31 + 7), y = mulberry32(a.id * 7919 + 17);
    const f = { calle: `${de(x, F.calles)} ${100 + Math.floor(x() * 4800)}`, contacto: de(x, F.contactos), fono: `9 0000 ${1000 + Math.floor(x() * 9000)}`, respZona: F.zonas[(+a.zona.replace(/\D/g, '') || 0) % F.zonas.length] };
    const hora = de(y, F.horas), tec = 1 + Math.floor(y() * 6), qb = y() < .45 ? 'Comercial' : 'Técnico', o = y(), g = y(), h = y();
    const hecha = ['exitosa', 'pext', 'finalizado'].includes(a.res), mal = a.res === 'fallida';
    const lista = F.obs[mal ? qb : a.res === 'continua' && a.rol !== 'PEXT' ? 'sigue' : a.res], conB2b = (hecha && g < .55) || (mal && g < .6);
    return (a.ficha = Object.assign(f, {
      hora: a.fecha == null ? '' : hora, fin: '', tecnico: a.fecha == null ? '' : `CUADRILLA ${tec}`, quiebre: mal ? qb : '', obs: lista ? lista[Math.floor(o * lista.length)] : '',
      b2b: conB2b ? (hecha ? 'Validada' : 'En gestión') : '', b2bQuiebre: conB2b && mal ? (qb === 'Comercial' ? 'Cliente' : 'Red') : '',
      b2bObs: conB2b ? de(() => h, F.b2b[hecha ? 'bien' : 'mal']) : '', comentario: de(y, F.trabajo[a.rol] || F.trabajo.PEXT)
    }));
  }
  const fechaDe = a => a.iso || (a.dia != null ? HAB[a.dia] : a.fecha != null ? HAB[a.fecha] : null);
  const accesoDe = a => ACCS.find(x => x.cod === a.acceso);
  const cerrado = x => x.cierre != null && x.cierre <= H;
  const conDato = v => v && v !== '—' && v !== SIN_INFO;
  const claveRes = a => a.res ? `<span class="cm-clave"><span class="cm-punto" style="background:var(${RESULT[a.res][1]})"></span>${NOMBRE_RES[a.res]}${ficha(a).quiebre ? ` · ${ficha(a).quiebre}` : ''}</span>` : '<span class="is-nada">Sin resultado</span>';
  const pildora = a => `<span class="ar-agenda-state ar-agenda-state--${ESTADO_AG[a.estado][1]}">${ESTADO_AG[a.estado][0]}</span>`;
  const dos = (a, b) => `<span class="cell-2"><span class="cm-f__1">${a}</span>${b ? `<span class="meta" title="${b}">${b}</span>` : ''}</span>`;
  // Columnas de las listas de agendas: el dato principal arriba y su contexto abajo. [clave, título, clase, celda, valor para ordenar]
  const F_COLS = {
    acceso: ['Acceso', 'cm-f__acc', a => dos(`<button type="button" class="cm-det__link cell-id" aria-label="Ver la vida de la agenda del acceso ${esc(a.acceso)}">@${esc(a.acceso)}</button>`, a.clus + (a.nVisita ? ` · visita ${a.nVisita}` : '')), a => a.acceso],
    visitaN: ['Visita', 'cm-f__n', a => `<button type="button" class="cm-det__link cell-id" aria-label="Ver la vida de la agenda, visita ${a.nVisita || ''}">${a.nVisita || '—'}</button>`, a => a.nVisita],
    proy: ['Proyecto', 'cm-f__proy', a => dos(esc(PROY[a.proyectoId].codigo), esc(PROY[a.proyectoId].razonSocial)), a => PROY[a.proyectoId].codigo],
    fecha: ['Fecha', 'cm-f__fecha', a => dos(fechaDe(a) ? fmtF(fechaDe(a)) : 'Sin fecha', ficha(a).hora), a => fechaDe(a) && fechaDe(a) + ficha(a).hora],
    rol: ['Trabajo', 'cm-f__rol', a => dos(a.rol, a.zona), a => a.rol],
    rolTec: ['Trabajo', 'cm-f__tec', a => dos(a.rol, esc(ficha(a).tecnico)), a => a.rol],
    res: ['Resultado', 'cm-f__res', a => dos(claveRes(a), esc(ficha(a).obs)), a => a.res && NOMBRE_RES[a.res]],
    estado: ['Estado', 'cm-f__estado', pildora, a => ESTADO_AG[a.estado][0]],
    jefe: ['Jefe de proyecto', 'cm-f__jefe', a => dos(esc(PROY[a.proyectoId].jefe), esc(PROY[a.proyectoId].area)), a => PROY[a.proyectoId].jefe]
  };
  const colsFicha = d => d.uno ? ['visitaN', 'fecha', 'rolTec', 'res', 'estado'] : ['acceso', 'proy', 'fecha', 'rol', 'res', 'estado'].concat(REAL ? [] : 'jefe');
  const textoFicha = a => { const p = PROY[a.proyectoId], f = ficha(a); return [a.id, a.acceso, p.codigo, p.razonSocial, p.jefe, p.area, p.gerencia, a.comuna, a.zona, a.clus, a.rol, NOMBRE_RES[a.res] || '', ESTADO_AG[a.estado][0], f.quiebre, f.obs, f.tecnico, f.respZona].join(' '); };
  // Al exportar va todo lo que se sabe de cada agenda, una columna por dato
  const EXPORTA = [
    ['Acceso', a => a.acceso], ['Proyecto', a => PROY[a.proyectoId].codigo], ['Cliente', a => PROY[a.proyectoId].razonSocial], ['Clúster', a => a.clus], ['Visita', a => a.nVisita || ''],
    ['Fecha', a => fechaDe(a) ? fmtF(fechaDe(a)) : ''], ['Hora', a => ficha(a).hora], ['Tipo de trabajo', a => a.rol], ['Técnico asignado', a => ficha(a).tecnico],
    ['Estado', a => ESTADO_AG[a.estado][0]], ['Resultado RED', a => NOMBRE_RES[a.res] || ''], ['Quiebre RED', a => ficha(a).quiebre], ['Observación RED', a => ficha(a).obs],
    ['Resultado B2B', a => ficha(a).b2b], ['Quiebre B2B', a => ficha(a).b2bQuiebre], ['Observación B2B', a => ficha(a).b2bObs],
    ['Calle', a => ficha(a).calle], ['Comuna', a => a.comuna], ['Zona', a => a.zona], ['Responsable de zona', a => ficha(a).respZona], ['Contacto', a => ficha(a).contacto], ['Teléfono', a => ficha(a).fono],
    ['Jefe de proyecto', a => PROY[a.proyectoId].jefe], ['Jefe de área', a => PROY[a.proyectoId].area], ['Gerencia comercial', a => PROY[a.proyectoId].gerencia],
    ['Estado del acceso', a => { const x = accesoDe(a); return x ? (cerrado(x) ? 'Cerrado' : 'Abierto') : ''; }], ['Comentario', a => ficha(a).comentario]
  ];

  /* --- Vida de la agenda: cómo está, qué pasó en cada visita del acceso y todos sus datos --- */
  function pintarVida() {
    const a = V.vida, f = ficha(a), p = PROY[a.proyectoId], x = accesoDe(a), dia = fechaDe(a);
    const nada = t => `<span class="is-nada">${t}</span>`;
    $('#det-titulo').textContent = 'Vida de la agenda';
    $('#det-ctx').textContent = [`Acceso @${a.acceso}`, a.nVisita && `Visita ${a.nVisita}`, dia ? fmtF(dia) + (f.hora ? `, ${f.hora}` : '') : 'Sin fecha'].filter(Boolean).join(' · ');
    const abierto = x && x.visitas.length && x.visitas[0].dia <= H ? diasDesde(x.visitas[0].dia) : null;
    // Pasos de esta agenda (el archivo real solo trae el estado de su día de corte)
    const pasos = a.iso ? [] : [['Solicitada', a.sol], ['Agendada', a.ag], [a.reag && a.ejec !== a.fecha ? 'Primera fecha fijada' : 'Fecha de visita', a.fecha], ['Ejecutada', a.ejec]].filter(s => s[1] != null);
    const sub = a.estado === 'por agendar' ? '' : a.iso ? `Al ${fmtF(HOY)}` : a.ag != null ? `Agendada el ${fechaH(a.ag)}` : '';
    const todas = AG.filter(b => b.acceso === a.acceso).sort((b, c) => (fechaDe(c) || '9999').localeCompare(fechaDe(b) || '9999') || c.id - b.id);
    const hito = b => {
      const g = ficha(b), es = b === a, d = fechaDe(b);
      const cuerpo = `<span class="cm-hito__fila"><b>${d ? fmtF(d) : 'Sin fecha'}</b>${g.hora ? `<span>${g.hora}</span>` : ''}<span>${b.rol}</span></span>
        <span class="cm-hito__res">${b.res && b.res !== 'agendado' ? NOMBRE_RES[b.res] + (g.quiebre ? ` · ${g.quiebre}` : '') : 'Sin resultado'}</span>${g.obs ? `<span class="cm-hito__obs">${esc(g.obs)}</span>` : ''}`;
      const punto = `<span class="cm-hito__punto" style="--punto:var(${b.res ? RESULT[b.res][1] : '--res-agendado'})"></span>`;
      return es ? `<li class="cm-hito is-actual" aria-current="true">${punto}<div class="cm-hito__caja">${cuerpo}${pildora(b)}
          ${pasos.length ? `<ol class="cm-pasos">${pasos.map(([t, i]) => `<li><span>${t}</span><b>${fechaH(i)}</b></li>`).join('')}</ol>` : ''}</div></li>`
        : `<li class="cm-hito">${punto}<button type="button" class="cm-hito__caja" data-hito="${b.id}">${cuerpo}${pildora(b)}</button></li>`;
    };
    const grupo = (t, filas) => `<section class="cm-vida__grupo"><h3>${t}</h3><dl>${filas.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${conDato(v) ? esc(v) : nada('—')}</dd></div>`).join('')}</dl></section>`;
    $('#det-vida').innerHTML = `
      <div class="cm-vida__estado">
        <section><h3>Estado</h3><p>${pildora(a)}</p>${sub ? `<p class="meta">${sub}</p>` : ''}</section>
        <section><h3>Resultado RED</h3><p class="cm-vida__dato">${a.res && a.res !== 'agendado' ? claveRes(a) : nada('Sin resultado')}</p>${f.obs ? `<p class="meta">${esc(f.obs)}</p>` : ''}</section>
        <section><h3>Gestión B2B</h3><p class="cm-vida__dato">${f.b2b ? f.b2b + (f.b2bQuiebre ? ` · ${f.b2bQuiebre}` : '') : nada(a.iso ? '—' : 'Sin validación registrada')}</p>${f.b2bObs ? `<p class="meta">${esc(f.b2bObs)}</p>` : ''}</section>
      </div>
      <div class="cm-vida__cols">
        <section class="cm-vida__recorrido"><header><h3>Recorrido del acceso</h3><p class="meta">${fmtN(todas.length)} ${plural(todas.length, 'agenda', 'agendas')}${x && cerrado(x) ? ` · cerrado el ${fechaH(x.cierre)}` : abierto ? ` · abierto hace ${fmtN(abierto)} ${plural(abierto, 'día', 'días')}` : ''}</p></header>
          <ol class="cm-hitos">${todas.map(hito).join('')}</ol></section>
        <div class="cm-vida__datos">
          ${f.comentario ? `<section class="cm-vida__grupo"><h3>Comentario de la agenda</h3><p class="cm-vida__texto">${esc(f.comentario)}</p></section>` : ''}
          ${grupo('Visita', [['Fecha y hora', dia ? fmtF(dia) + (f.hora ? `, ${f.hora}${f.fin ? ` a ${f.fin}` : ''} (${+f.hora.slice(0, 2) < 13 ? 'AM' : 'PM'})` : '') : 'Sin fecha'], ['Tipo de trabajo', a.rol], ['Técnico asignado', f.tecnico], a.comp != null && ['Compromiso', fechaH(a.comp)]])}
          ${grupo('Lugar', [['Calle', f.calle], ['Comuna', a.comuna], ['Zona', a.zona], ['Responsable de zona', f.respZona], f.contacto && ['Contacto', `${f.contacto}, ${f.fono}`]])}
          ${grupo('Proyecto', [['Clúster', a.clus], ['Jefe de proyecto', p.jefe], ['Jefe de área', p.area], ['Gerencia comercial', p.gerencia]])}
        </div>
      </div>`;
    $('#det-vida').scrollTop = 0;
  }
  function verVida(id) {
    const a = AG.find(b => b.id === +id);
    if (!a) return;
    if (!V.vida) V.lista = { id: a.id, y: $('#det-tabla').scrollTop, x: $('#det-tabla').scrollLeft }; // para volver al mismo punto
    V.vida = a;
    pintarDetalle();
    $('#det-volver').focus();
  }

  // Resumen por proyecto: cada fila trae sus celdas y el orden (primero lo que más pesa o preocupa)
  const bajo = (n, comp) => comp > 0 && n / comp < .9995; // lo que se lee como 100,0% ya cumple
  function porProyecto(d) {
    const g = {};
    d.lista.forEach(a => (g[a.proyectoId] = g[a.proyectoId] || []).push(a));
    if (d.tipo === 'meta' && calcular().lista.length) PROYECTOS.forEach(p => { if (!g[p.id] && compVolDe(p.id, d.r)) g[p.id] = []; });
    const filas = Object.entries(g).map(([id, as]) => {
      const p = PROY[id];
      if (d.tipo === 'razon') { const ok = as.filter(d.ok).length; return { p, as, baja: ok < as.length, orden: [ok / as.length, -as.length], celdas: [fmtN(ok), fmtN(as.length), fmtP(pct(ok, as.length))] }; }
      if (d.tipo === 'promedio') { const m = prom(as.map(d.dias)); return { p, as, orden: [-m, -as.length], celdas: [fmtN(as.length), fmtD(m)] }; }
      if (d.tipo === 'meta') {
        const comp = compVolDe(id, d.r) || 0, esp = as.filter(a => !a.adicional).length, v = n => fmtP(hasta100(pct(n, comp)));
        return { p, as, baja: bajo(as.length, comp) || (!!d.conEspecifica && bajo(esp, comp)), orden: [as.length - comp, 0], celdas: [fmtD(comp), fmtN(as.length), v(as.length)].concat(d.conEspecifica ? v(esp) : []) };
      }
      return { p, as, orden: [-as.length, 0], celdas: [fmtN(as.length)].concat(d.colProy ? [] : fmtP(pct(as.length, d.lista.length))) };
    });
    return filas.sort((x, y) => x.orden[0] - y.orden[0] || x.orden[1] - y.orden[1] || x.p.codigo.localeCompare(y.p.codigo));
  }
  // Orden por columna del modal (clic en el encabezado). Las fechas y los días ordenan por su valor, no por el texto
  const CLAVE_ORDEN = { solicitud: a => a.sol, agendada: a => a.ag, visita: a => a.iso || a.fecha, compromiso: a => a.comp, vence: a => a.comp, ejecucion: a => a.ejec, dias: (a, d) => d.dias(a), vencidaHace: a => H - a.comp, resultado: (a, d) => d.ok(a) ? 1 : 0, estado: a => ESTADO_AG[a.estado][0] };
  const aNumero = t => t === '—' ? null : parseFloat(t.replace(/\./g, '').replace(',', '.'));
  const comparar = (x, y) => x == null || y == null ? (x == null) - (y == null) : typeof x === 'string' ? x.localeCompare(y, 'es', { numeric: true }) : x - y;
  function ordenar(lista, valor) {
    if (!V.col) return lista;
    const dir = V.asc ? 1 : -1; // los vacíos quedan siempre al final
    return lista.map(x => [valor(x), x]).sort(([a], [b]) => a == null || b == null ? comparar(a, b) : comparar(a, b) * dir).map(p => p[1]);
  }
  const cabProyecto = d => d.tipo === 'razon' ? d.cab : d.tipo === 'promedio' ? ['Agendas', 'Días promedio']
    : d.tipo === 'meta' ? (d.conEspecifica ? ['Comprometidas', 'Ejecutadas', 'Volumen', 'Específica'] : ['Comprometidas', 'Ejecutadas', 'Cumplimiento']) : d.colProy ? ['Agendas sin cumplir'] : [d.unidad ? 'Accesos' : 'Agendas', '% del total'];

  const dlg = $('#dlg-detalle');
  const V = { d: null, filas: [], base: 0, vista: 'proyectos', unico: false, vuelta: null, proy: '', q: '', rol: '', pag: 1, col: '', asc: true, vida: null, lista: null };
  const celdaProyecto = p => `<span class="cell-2"><span class="cell-id">${esc(p.codigo)}</span><span class="meta">${esc(p.razonSocial)}</span></span>`;

  const SIN_COL = ['agendada', 'ejecucion', 'origen', 'error']; // columnas que el archivo real no trae
  // corte: { r, nombre } cuando se abre desde un día, semana o mes de un gráfico
  function abrirDetalle(clave, corte) {
    const d = definirDetalle(clave, corte);
    if (!d) return;
    if (REAL && d.cols) d.cols = [...new Set(d.cols.map(k => k === 'solicitud' ? 'visita' : k))].filter(k => !SIN_COL.includes(k));
    const orden = d.orden || (d.ficha ? (a, b) => (fechaDe(b) || '9999').localeCompare(fechaDe(a) || '9999') || b.id - a.id : (a, b) => (d.ok ? d.ok(a) - d.ok(b) : 0) || (d.dias ? d.dias(b) - d.dias(a) : 0) || b.sol - a.sol || b.id - a.id);
    d.lista = d.lista.slice().sort(orden);
    // Solo los proyectos que explican el indicador: en los conteos, los que tienen esas agendas;
    // en los porcentajes, los que están bajo el 100%. Los promedios se forman con todos.
    // En las listas de agendas (d.ficha) cada fila ya dice su proyecto: no pasan por el resumen por proyecto.
    const todas = d.ficha ? [{ p: PROY[d.lista[0] ? d.lista[0].proyectoId : ''] }] : porProyecto(d), pct100 = d.tipo === 'razon' || d.tipo === 'meta';
    V.unico = todas.length === 1; // un solo proyecto: el resumen sobra, se muestran sus agendas
    Object.assign(V, { d, base: todas.length, filas: pct100 && !V.unico ? todas.filter(f => f.baja) : todas, proy: V.unico && !d.ficha ? todas[0].p.id : '', q: '', rol: '', pag: 1, col: '', asc: true, vuelta: null, vida: null });
    V.vista = V.unico ? 'agendas' : 'proyectos';
    const filtros = [st.proyecto && PROY[st.proyecto].codigo, st.region, st.zona, st.tipo && (tipoLabel[st.tipo] || st.tipo)].filter(Boolean);
    d.ctx = [d.periodo || `Últimos ${st.periodo} días`, ...filtros].join(' · ');
    $('#det-valor').innerHTML = d.valor;
    $('#det-desc').textContent = d.desc;
    const datos = (d.datos || []).filter(x => conDato(x[1]));
    $('#det-datos').hidden = !datos.length;
    $('#det-datos').innerHTML = datos.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    $('#det-q').value = '';
    pintarDetalle();
    if (!dlg.open) dlg.showModal();
  }

  function pintarDetalle() {
    const { d, vista } = V, proyectos = vista === 'proyectos', q = sinTilde(V.q.trim().replace(/^@/, ''));
    const halla = (...t) => !q || sinTilde(t.join(' ')).includes(q);
    // La vida de una agenda ocupa el lugar de la lista
    ['#det-resumen', '#det-buscar', '#det-tabla', '#det-pies'].forEach(s => { $(s).hidden = !!V.vida; });
    $('#det-vida').hidden = !V.vida;
    $('#det-exp').hidden = !!V.vida || proyectos;
    $('#det-volver').lastChild.textContent = V.vida ? 'Volver a la lista' : 'Volver a proyectos';
    if (V.vida) {
      $('#det-rol').hidden = true;
      $('#det-volver').hidden = $('#det-unico').hidden = false;
      $('#det-unico').innerHTML = celdaProyecto(PROY[V.vida.proyectoId]);
      pintarVida();
      return;
    }
    $('#det-titulo').textContent = d.titulo;
    $('#det-ctx').textContent = d.ctx;
    // Tipo de trabajo: solo si la lista tiene más de uno
    const roles = d.ficha ? ROLES.map(r => [r[0], d.lista.filter(a => a.rol === r[0]).length]).filter(r => r[1]) : [];
    $('#det-rol').hidden = roles.length < 2;
    $('#det-rol .segmented').innerHTML = roles.length < 2 ? '' : [['', d.lista.length], ...roles].map(([k, n], i) => `<input type="radio" id="det-rol-${i}" name="det-rol" value="${k}"${V.rol === k ? ' checked' : ''}><label for="det-rol-${i}">${k || 'Todos'}${k ? ` <b>${fmtN(n)}</b>` : ''}</label>`).join('');
    $('#det-q').placeholder = proyectos ? (d.colProy ? `Buscar por código, cliente o ${d.colProy[0].toLowerCase()}` : 'Buscar por código o cliente') : d.uno ? 'Buscar por resultado, técnico o fecha' : d.ficha ? 'Buscar acceso, proyecto, cliente o zona' : 'Buscar por agenda, acceso o comuna';
    $('#det-volver').hidden = proyectos || V.unico;
    $('#det-unico').hidden = proyectos || (d.ficha && !d.uno);
    $('#det-unico').innerHTML = $('#det-unico').hidden ? '' : celdaProyecto(PROY[d.uno ? d.lista[0].proyectoId : V.proy]);

    const colProy = d.colProy || ['Tipo de trabajo', p => tipoLabel[p.tipo] || p.tipo];
    const valorProy = f => V.col === 'codigo' ? f.p.codigo : V.col === 'tipo' ? colProy[1](f.p) : aNumero(f.celdas[+V.col]);
    const valorAg = a => d.ficha ? F_COLS[V.col][3](a) : V.col === 'id' ? a.id : V.col === 'acceso' ? a.acceso : (CLAVE_ORDEN[V.col] || COLS[V.col][1])(a, d);
    const todos = proyectos ? ordenar(V.filas.filter(f => halla(f.p.codigo, f.p.razonSocial, d.colProy ? colProy[1](f.p) : '')), valorProy)
      : ordenar(d.lista.filter(a => (d.ficha ? !V.rol || a.rol === V.rol : a.proyectoId === V.proy) && halla(textoFicha(a), fechaDe(a) ? fmtF(fechaDe(a)) : '')), valorAg);
    V.todos = todos;
    const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
    V.pag = Math.min(Math.max(1, V.pag), paginas);
    const desde = (V.pag - 1) * POR_PAGINA, pagina = todos.slice(desde, desde + POR_PAGINA);

    const tho = (t, col, cls) => {
      const activa = V.col === String(col);
      return `<th scope="col"${cls ? ` class="${cls}"` : ''}${activa ? ` aria-sort="${V.asc ? 'ascending' : 'descending'}"` : ''}><button type="button" class="cm-orden${activa ? ' is-activa' : ''}" data-col="${col}">${t}${icon(activa && V.asc ? 'chevron-up' : 'chevron-down')}</button></th>`;
    };
    let cab, cuerpo;
    if (proyectos) {
      cab = tho('Proyecto', 'codigo', 'cm-det__proy') + tho(colProy[0], 'tipo', d.colProy ? 'cm-det__porque' : '') + cabProyecto(d).map((t, i) => tho(t, i, 'is-num')).join('');
      cuerpo = pagina.map(f => {
        const hay = f.as.length > 0;
        const nums = f.celdas.map((v, i) => `<td class="is-num${i === f.celdas.length - 1 ? ' is-clave' : ''}">${v}</td>`).join('');
        const cod = hay ? `<span class="cell-2"><button type="button" class="cm-det__link cell-id" aria-label="Ver ${d.unidad ? 'los accesos' : 'las agendas'} de ${esc(f.p.codigo)}">${esc(f.p.codigo)}</button><span class="meta">${esc(f.p.razonSocial)}</span></span>` : celdaProyecto(f.p);
        return `<tr${hay ? ` class="row" data-proy="${f.p.id}"` : ''}><td>${cod}</td><td${d.colProy ? ' class="cm-det__porque"' : ''}>${esc(colProy[1](f.p))}</td>${nums}</tr>`;
      });
    } else if (d.ficha) {
      const cols = colsFicha(d).map(k => [k, ...F_COLS[k]]);
      cab = cols.map(([k, t, cls]) => tho(t, k, cls)).join('');
      cuerpo = pagina.map(a => `<tr class="row" data-agenda="${a.id}">${cols.map(([, , cls, celda]) => `<td class="${cls}">${celda(a)}</td>`).join('')}</tr>`);
    } else {
      const cols = d.cols.map(k => COLS[k]);
      const celda = (a, [, f, c]) => {
        const v = f(a, d);
        if (c === 'html') return `<td>${v}</td>`;
        return c === 'texto' ? `<td class="cm-det__causa">${esc(v)}</td>` : `<td${c === 'num' ? ' class="is-num"' : ''}>${esc(v)}</td>`;
      };
      cab = tho('Agenda', 'id', 'cm-det__id') + tho('Acceso', 'acceso')
        + cols.map(([t, , c], i) => tho(t, d.cols[i], c === 'num' ? 'is-num' : c === 'texto' ? 'cm-det__texto' : c === 'html' ? 'cm-det__estado' : '')).join('');
      cuerpo = pagina.map(a => `<tr class="row" data-agenda="${a.id}"><td><button type="button" class="cm-det__link cell-id" aria-label="Ver la vida de la agenda ${a.id}">${a.id}</button></td><td><span class="cell-2"><span>@${esc(a.acceso)}</span><span class="meta">${esc(a.comuna)}</span></span></td>${cols.map(k => celda(a, k)).join('')}</tr>`);
    }
    $('#det-tabla').innerHTML = pagina.length
      ? `<table class="table cm-det__tabla${!proyectos && d.ficha ? ` cm-f${d.uno ? ' cm-f--uno' : ''}` : ''}"><caption class="sr-only">${esc(d.titulo)}: ${proyectos ? 'proyectos' : 'agendas'}</caption><thead><tr>${cab}</tr></thead><tbody>${cuerpo.join('')}</tbody></table>`
      : `<p class="cm-vacio">${q ? `Sin resultados para “${esc(V.q.trim())}”` : proyectos && V.base ? 'Todos los proyectos están al 100%' : 'No hay agendas en este indicador'}</p>`;
    $('#det-tabla').scrollTop = 0;
    $('#det-pie').textContent = todos.length
      ? `${fmtN(desde + 1)}–${fmtN(desde + pagina.length)} de ${fmtN(todos.length)} ${proyectos ? plural(todos.length, 'proyecto', 'proyectos') : plural(todos.length, ...(d.unidad || ['agenda', 'agendas']))}` : '';
    $('#det-ant').disabled = V.pag === 1; $('#det-sig').disabled = V.pag === paginas;
    $('#det-pager').hidden = paginas === 1;
    $('#det-exp').disabled = !todos.length;
  }

  document.addEventListener('click', e => { const b = e.target.closest('[data-detalle]'); if (b) abrirDetalle(b.dataset.detalle); });
  dlg.addEventListener('click', e => {
    if (e.target === dlg || e.target.closest('[data-cerrar]')) { dlg.close(); return; } // clic fuera del modal o en la X
    const orden = e.target.closest('[data-col]');
    if (orden) { // primer clic: textos de la A a la Z, números de mayor a menor; segundo clic: al revés
      const col = orden.dataset.col, num = orden.closest('th').classList.contains('is-num');
      Object.assign(V, { asc: V.col === col ? !V.asc : !num, col, pag: 1 });
      pintarDetalle();
      $(`#det-tabla [data-col="${col}"]`).focus();
      return;
    }
    const ag = e.target.closest('[data-hito], tr[data-agenda]');
    if (ag) { verVida(ag.dataset.hito || ag.dataset.agenda); return; }
    const fila = e.target.closest('tr[data-proy]');
    if (!fila) return;
    V.vuelta = { q: V.q, pag: V.pag, col: V.col, asc: V.asc }; // para volver a la lista tal como estaba
    Object.assign(V, { vista: 'agendas', proy: fila.dataset.proy, q: '', pag: 1, col: '', asc: true });
    $('#det-q').value = '';
    pintarDetalle();
    $('#det-volver').focus();
  });
  $('#det-rol').addEventListener('change', e => { V.rol = e.target.value; V.pag = 1; pintarDetalle(); $('#det-rol input:checked').focus(); });
  $('#det-exp').addEventListener('click', () => descargar(V.d.archivo || sinTilde(V.d.titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), [EXPORTA.map(c => c[0]), ...V.todos.map(a => EXPORTA.map(c => c[1](a)))]));
  $('#det-volver').addEventListener('click', () => {
    if (V.vida) { // de la vida de la agenda a la lista, en el mismo punto
      V.vida = null;
      pintarDetalle();
      $('#det-tabla').scrollTo(V.lista.x, V.lista.y);
      const b = $(`#det-tabla tr[data-agenda="${V.lista.id}"] button`);
      if (b) b.focus({ preventScroll: true });
      return;
    }
    const proy = V.proy;
    Object.assign(V, { vista: 'proyectos', proy: '' }, V.vuelta);
    $('#det-q').value = V.q;
    pintarDetalle();
    const fila = $(`#det-tabla tr[data-proy="${proy}"] button`);
    if (fila) fila.focus();
  });
  $('#det-q').addEventListener('input', e => { V.q = e.target.value; V.pag = 1; pintarDetalle(); });
  [['#det-ant', -1], ['#det-sig', 1]].forEach(([id, n]) => $(id).addEventListener('click', () => {
    V.pag += n; pintarDetalle();
    if ($(id).disabled) $(n > 0 ? '#det-ant' : '#det-sig').focus();
  }));

  /* ------------------------------------------------------------------------
     9. Arrastre, resultados de las visitas, clústeres y accesos
     ------------------------------------------------------------------------ */
  // Días en pantalla: los gráficos por día muestran los que caben y se recorren con ‹ ›
  const VENT = {
    arr: { atras: 0, ancho: 88, max: 16 }, // atras: cuántos días se ha retrocedido desde el último
    res: { atras: 0, ancho: 72, max: 16 }
  };
  const caben = (id, caja) => { const w = VENT[id], n = Math.floor($(caja).clientWidth / w.ancho); w.caja = caja; w.n = Math.max(4, Math.min(w.max, n)); return w.n; };
  function ventana(id, caja, desde, hasta) {
    const w = VENT[id], total = hasta - desde + 1, n = Math.min(caben(id, caja), total);
    w.atras = Math.max(0, Math.min(w.atras, total - n));
    const fin = hasta - w.atras, ini = fin - n + 1, dias = [];
    for (let i = ini; i <= fin; i++) dias.push(i);
    const nav = $('#vent-' + id);
    nav.innerHTML = `<button type="button" data-mover="1" aria-label="Días anteriores"${ini <= desde ? ' disabled' : ''}>${icon('chevron-left')}</button>
      <span aria-live="polite">${fmtFc(HAB[ini])} al ${fmtFc(HAB[fin])}</span>
      <button type="button" data-mover="-1" aria-label="Días siguientes"${w.atras === 0 ? ' disabled' : ''}>${icon('chevron-right')}</button>`;
    return dias;
  }
  const leyenda = (id, filas) => { $('#ley-' + id).innerHTML = filas.map(([n, v]) => `<li><span class="cm-punto" style="background:var(${v})"></span>${n}</li>`).join(''); };
  const porDia = lista => { const g = {}; lista.forEach(a => { if (a.dia != null) (g[a.dia] = g[a.dia] || []).push(a); }); return g; };
  const verLista = (titulo, dia, lista, extra) => { if (lista.length) abrirDetalle('lista', Object.assign({ titulo, periodo: dia, lista }, extra)); };
  const estiloValor = (color, px) => ({ color, fontSize: (px || 12) + 'px', fontWeight: '700', textOutline: 'none' });

  /* --- Arrastre: accesos con una visita anterior que siguen abiertos al empezar el día --- */
  function arrastre(lista, rol, dias) {
    const ids = new Set(lista.map(a => a.acceso)), accs = ACCS.filter(x => x.visitas.length && ids.has(x.cod)), g = porDia(lista);
    return dias.map(d => {
      const previas = []; // última visita de cada acceso que viene arrastrado
      accs.forEach(x => {
        if (x.visitas[0].dia >= d || (x.cierre != null && x.cierre < d)) return;
        let u = null;
        for (const v of x.visitas) { if (v.dia >= d) break; u = v; }
        if (!rol || u.rol === rol) previas.push(u);
      });
      const hoy = (g[d] || []).filter(a => !rol || a.rol === rol);
      return { d, previas, nuevas: hoy.filter(a => a.nVisita === 1), siguen: hoy.filter(a => a.nVisita > 1), hab: hoy.filter(a => a.res === 'exitosa') };
    });
  }
  const ARR = [
    ['nuevas', 'Agendas nuevas', '--arr-nuevas', 'Primera visita de cada acceso.'],
    ['siguen', 'Continuidad o retoma', '--arr-siguen', 'Visitas de accesos que ya tenían una anterior.'],
    ['hab', 'Habilitaciones diarias', '--arr-hab', 'Habilitaciones terminadas ese día.']
  ];
  const LISTA_ARR = { desc: 'Accesos con una visita anterior y sin cierre al empezar el día. Cada uno con su última agenda.', unidad: UN_ACCESO, orden: (a, b) => a.dia - b.dia || a.id - b.id }; // primero lo que más espera
  function gArrastre(c) {
    const dias = ventana('arr', '#ch-arr', conDatosDesde(c.r)[0], H), v = arrastre(c.lista, st.rolArr, dias);
    const conDatos = v.some(x => x.previas.length || x.nuevas.length || x.siguen.length);
    // Cifra de hoy y cuánto cambió frente al inicio del período
    const [hoy, ini] = arrastre(c.lista, st.rolArr, [H, c.r[0]]), n = hoy.previas.length;
    $('#arr-hoy').innerHTML = `<div class="cm-con-ver"><p class="cm-arr__v">${fmtN(n)}</p><p class="cm-arr__k">${plural(n, 'acceso arrastrado', 'accesos arrastrados')} hoy</p>${n ? `<button type="button" class="cm-ver" data-arrastre="${H}" aria-haspopup="dialog" aria-label="Ver los accesos arrastrados hoy"></button>` : ''}</div>
      ${c.lista.length && c.r[0] > PRIMERO ? cambio(n, ini.previas.length, -1).replace('vs. período anterior', `en ${st.periodo} días`) : ''}`;
    if (!conDatos) { sinDatos('ch-arr', 'Sin agendas ni accesos en arrastre'); return; }
    const y = v.map(x => x.previas.length), min = Math.min(...y), max = Math.max(...y), alto = Math.max(4, max - min);
    const verArr = i => verLista('Accesos en arrastre', `Al inicio del ${fmtF(HAB[dias[i]])}`, v[i].previas, LISTA_ARR);
    const tono = d => d > 0 ? [css('--warning-200'), css('--warning-900')] : d < 0 ? [css('--success-200'), css('--success-800')] : [css('--neutral-200'), C.t2];
    // Un bloque por día (arrastre, agendas, habilitaciones y fecha). La línea une los bloques y el cambio va sobre ella, entre un día y el siguiente
    const HUECO = 16, cat = $('#ch-arr').clientWidth / dias.length, ancho = Math.min(26, (cat - HUECO) * .42), angosto = cat < 82;
    function bloques() {
      if (this.cmBloques) this.cmBloques.destroy();
      const g = this.cmBloques = this.renderer.g('bloques').attr({ zIndex: 0 }).add(), w = this.plotWidth / dias.length;
      dias.forEach((d, i) => this.renderer.rect(this.plotLeft + w * i + HUECO / 2, 0, w - HUECO, this.chartHeight, 8).attr({ fill: css('--arr-bloque') }).add(g));
    }
    const cambios = y.slice(1).map((b, i) => {
      const d = b - y[i], [bg, tx] = tono(d);
      return { x: i + .5, y: (b + y[i]) / 2, d, dataLabels: { backgroundColor: bg, style: estiloValor(tx, 11), format: d > 0 ? '+' + d : d < 0 ? '−' + -d : '=' } };
    });
    grafico('ch-arr', {
      chart: { type: 'column', spacing: [0, 0, 8, 0], marginLeft: 0, marginRight: 0, events: { render: bloques } }, legend: { enabled: false },
      xAxis: { categories: dias.map((d, i) => { const k = v[i].nuevas.length + v[i].siguen.length; return `<b>${fmtFc(HAB[d])}</b><br>${k} ${angosto ? 'ag.' : plural(k, 'agenda', 'agendas')}`; }), min: 0, max: dias.length - 1, lineWidth: 0, labels: { step: 1, autoRotation: false, style: { color: C.t2, fontSize: '12px', textOverflow: 'none', whiteSpace: 'nowrap' } } },
      yAxis: [
        { visible: false, top: '0%', height: '42%', min: min - alto * .3, max: max + alto * .75, startOnTick: false, endOnTick: false },
        { visible: false, top: '44%', height: '56%', maxPadding: .1, reversedStacks: false }
      ],
      tooltip: { shared: true, formatter: function () {
        const p = this.point || this.points[0].point;
        if (p.d != null) return tt(`Del ${fmtFc(HAB[dias[p.x - .5]])} al ${fmtFc(HAB[dias[p.x + .5]])}`, p.d ? `${fmtN(Math.abs(p.d))} ${plural(Math.abs(p.d), 'acceso', 'accesos')} ${p.d > 0 ? 'más' : 'menos'} en arrastre` : 'El arrastre se mantuvo igual');
        const x = v[p.x];
        return tt(fmtF(HAB[dias[p.x]]), fila(css('--arr-arrastre'), 'Arrastre al inicio del día', fmtN(y[p.x])) + ARR.map(([k, nombre, color]) => fila(css(color), nombre, fmtN(x[k].length))).join(''));
      } },
      plotOptions: {
        series: { cursor: 'pointer', states: { inactive: { enabled: false } } },
        column: { yAxis: 1, maxPointWidth: 40, pointPadding: 0, groupPadding: (1 - 2 * ancho / cat) / 2, borderWidth: 1, borderColor: css('--arr-bloque'), borderRadius: { radius: 4, where: 'end', scope: 'stack' }, dataLabels: { enabled: true, crop: false, overflow: 'allow', allowOverlap: true, formatter: function () { return this.y ? `<span style="color:${C.t1}">${this.y}</span>` : `<span style="color:${C.t3};font-weight:400">0</span>`; }, style: estiloValor(C.t1) } }
      },
      series: ARR.map(([k, nombre, color, desc]) => Object.assign({ yAxis: 1, name: nombre, color: css(color), data: v.map(x => x[k].length) }, k === 'hab' ? {} : {
        stacking: 'normal', dataLabels: { style: estiloValor('#ffffff'), formatter: function () { return this.y && this.point.shapeArgs && this.point.shapeArgs.height >= 14 ? this.y : null; } } // las habilitaciones van aparte: ya están dentro del total
      }, { point: { events: { click: function () { verLista(nombre, fmtF(HAB[dias[this.index]]), v[this.index][k], { desc }); } } } })).concat([
        { type: 'line', name: 'Arrastre al inicio del día', color: css('--arr-arrastre'), data: y, zIndex: 5, marker: { enabled: true, radius: 5 }, // sin relleno: el eje no parte de cero y exageraría los cambios
          point: { events: { click: function () { verArr(this.index); } } },
          dataLabels: { enabled: true, y: -8, crop: false, overflow: 'allow', allowOverlap: true, style: estiloValor(C.t1, 14), formatter: function () { return fmtN(this.y); } } },
        { type: 'scatter', name: 'Cambio entre días', zIndex: 6, cursor: 'default', color: 'transparent', marker: { enabled: true, symbol: 'circle', radius: 12, fillColor: 'rgba(255,255,255,0)', lineWidth: 0, states: { hover: { enabled: false } } }, data: cambios,
          dataLabels: { enabled: true, align: 'center', verticalAlign: 'middle', y: 0, padding: 4, borderRadius: 9, crop: false, overflow: 'allow', allowOverlap: true } }
      ])
    });
  }

  /* --- Resultados por día: las visitas por rol. Cómo terminaron está en Resumen de resultados --- */
  // Los tramos muy bajos llevan su número al costado, con una línea
  function llamadas() {
    if (this.cmLlamadas) this.cmLlamadas.destroy();
    const g = this.cmLlamadas = this.renderer.g('llamadas').attr({ zIndex: 6 }).add();
    if (this.xAxis[0].len / this.xAxis[0].categories.length < 62) return; // sin espacio: queda en el tooltip
    this.xAxis[0].categories.forEach((_, i) => {
      let previo = Infinity;
      this.series.map(s => s.points[i]).filter(p => p && p.y && p.shapeArgs && p.shapeArgs.height < 15)
        .sort((a, b) => b.shapeArgs.y - a.shapeArgs.y).forEach(p => {
          const s = p.shapeArgs, x = this.plotLeft + s.x + s.width, y = this.plotTop + s.y + s.height / 2, yt = Math.min(y, previo - 19);
          previo = yt;
          this.renderer.path([['M', x, y], ['L', x + 6, yt], ['L', x + 10, yt]]).attr({ stroke: p.series.color, 'stroke-width': 1 }).add(g);
          this.renderer.rect(x + 10, yt - 8, 18, 16, 4).attr({ fill: '#ffffff', stroke: p.series.color, 'stroke-width': 1 }).add(g);
          this.renderer.text(String(p.y), x + 19, yt + 4).attr({ align: 'center' }).css({ color: C.t1, fontSize: '11px', fontWeight: '700' }).add(g);
        });
    });
  }
  function gResultados(c) {
    const dias = ventana('res', '#ch-res', conDatosDesde(c.r)[0], H + 1), g = porDia(c.lista);
    const porRol = st.verRes === 'rol', hay = new Set(c.lista.filter(a => a.dia != null && a.dia >= c.r[0] && a.dia <= H + 1).map(a => a.res));
    // Por resultado: abajo lo terminado, arriba lo que quedó sin terminar
    const series = porRol ? ROLES.map(([n, v]) => [n, v, a => a.rol === n, `Visitas con rol ${n}.`])
      : ['exitosa', 'pext', 'finalizado', 'continua', 'fallida', 'sinres', 'ejecucion', 'agendado'].filter(k => hay.has(k)).map(k => [RESULT[k][0], RESULT[k][1], a => a.res === k, RESULT[k][2]]);
    leyenda('res', series);
    if (!dias.some(d => g[d])) return sinDatos('ch-res', 'Sin visitas en el período');
    const manana = dias.indexOf(H + 1), claros = ['--rol-idd', '--rol-e2e', '--res-pext', '--res-sinres', '--res-agendado'];
    grafico('ch-res', {
      chart: { type: 'column', spacing: [8, 20, 0, 0], animation: false, events: { render: llamadas } }, legend: { enabled: false },
      xAxis: { categories: dias.map((d, i) => fmtFc(HAB[d]) + (i === manana ? '<br>Agendado' : '')), labels: { step: 1, autoRotation: false, style: { color: C.t2, textOverflow: 'none', whiteSpace: 'nowrap' } },
        plotBands: manana < 0 ? [] : [{ from: manana - .5, to: manana + .5, color: css('--neutral-100') }] },
      yAxis: { labels: { enabled: false }, allowDecimals: false, reversedStacks: false, stackLabels: { enabled: true, crop: false, overflow: 'allow', allowOverlap: true, style: estiloValor(C.t1, 14), formatter: function () { return this.total ? fmtN(this.total) : ''; } } },
      tooltip: { shared: true, formatter: function () {
        const ps = this.points.filter(p => p.y);
        return ps.length ? tt(`${fmtF(HAB[dias[ps[0].point.index]])} · ${ps.reduce((t, p) => t + p.y, 0)} visitas`, ps.map(p => fila(p.color, p.series.name, fmtN(p.y))).join('')) : false; } },
      plotOptions: { series: { animation: false }, column: { cursor: 'pointer', stacking: 'normal', maxPointWidth: 40, pointPadding: 0, groupPadding: .2, borderWidth: 1, borderColor: '#ffffff', borderRadius: { radius: 4, where: 'end', scope: 'stack' } } },
      series: series.map(([n, v, es, desc]) => ({ name: n, color: css(v), data: dias.map(d => (g[d] || []).filter(es).length),
        dataLabels: { enabled: true, style: estiloValor(claros.includes(v) ? C.t1 : '#ffffff'), formatter: function () { return this.y && this.point.shapeArgs && this.point.shapeArgs.height >= 15 ? this.y : null; } },
        point: { events: { click: function () { const d = dias[this.index]; verLista(n, fmtF(HAB[d]), g[d].filter(es), { desc }); } } } }))
    });
  }

  /* --- Resumen de resultados: cómo terminaron las visitas del período, de más a menos --- */
  const verResultado = k => {
    const c = calcular();
    verLista(RESULT[k][0], `Últimos ${st.periodo} días`, c.lista.filter(a => a.res === k && a.dia >= c.r[0] && a.dia <= H), { desc: RESULT[k][2] });
  };
  function gResumen(c) {
    // Las de hoy que siguen agendadas todavía no tienen resultado: no entran
    const visitas = c.lista.filter(a => a.dia != null && a.dia >= c.r[0] && a.dia <= H && a.res !== 'agendado'), total = visitas.length;
    if (!total) { $('#ch-sum').innerHTML = '<p class="cm-vacio">Sin visitas en el período</p>'; return; }
    const filas = Object.keys(RESULT).map(k => ({ k, n: visitas.filter(a => a.res === k).length }))
      .filter(f => f.n || !['agendado', 'ejecucion', 'sinres'].includes(f.k)).sort((a, b) => b.n - a.n);
    const max = filas[0].n;
    $('#ch-sum').innerHTML = `<ul class="cm-sum">${filas.map(({ k, n }) => {
      const [nombre, v] = RESULT[k];
      return `<li><button type="button" class="cm-sum__fila" data-res="${k}"${n ? ' aria-haspopup="dialog"' : ' disabled'}><span class="cm-sum__k">${nombre}</span>
        <span class="cm-sum__pista"><span class="cm-sum__barra" style="width:${(n / max * 100).toFixed(2)}%;background:var(${v})"></span></span>
        <b class="cm-sum__n">${fmtN(n)}</b><span class="cm-sum__pct">${fmtP(pct(n, total))}</span></button></li>`;
    }).join('')}</ul>`;
  }
  $('#ch-sum').addEventListener('click', ev => { const b = ev.target.closest('[data-res]'); if (b) verResultado(b.dataset.res); });

  /* --- Agendas por clúster, y alerta de los que no deberían tener agendas (C5 a C8) --- */
  const grupoCl = a => a.estado === 'cancelada' ? 'canceladas' : a.estado === 'ejecutada' ? 'finalizadas' : a.sync === 'error' ? 'sinestado' : 'pendientes';
  const GRUPOS = [
    ['finalizadas', 'Finalizadas', '--cl-finalizadas'], ['pendientes', 'Pendientes', '--cl-pendientes'],
    ['canceladas', 'Canceladas', '--cl-canceladas'], ['sinestado', 'Sin estado confirmado', '--cl-sinestado']
  ];
  const fueraDeUso = a => CL_ALERTA.includes(a.clus);
  function renderCluster(c) {
    const g = {}; c.solicitudes.forEach(a => (g[a.clus] = g[a.clus] || []).push(a));
    leyenda('cl', GRUPOS.map(x => x.slice(1)));
    const mal = c.solicitudes.filter(fueraDeUso), cuantas = CL_ALERTA.filter(k => g[k]).map(k => `${k}: ${fmtN(g[k].length)}`).join(' · ');
    // Alerta arriba de la página: aparece solo si hay agendas en C5 a C8
    const caja = $('#cm-alerta-cl');
    caja.hidden = !mal.length;
    caja.innerHTML = mal.length ? `<span class="cm-aviso__ic">${icon('alert-triangle')}</span>
      <div><h2>${fmtN(mal.length)} ${plural(mal.length, 'agenda', 'agendas')} en clústeres C5 a C8</h2><p>No debería haber agendas en estos clústeres. ${cuantas}</p></div>
      <button type="button" class="btn btn--secondary" data-detalle="cluster-alerta" aria-haspopup="dialog">Ver agendas</button>` : '';
    if (!c.solicitudes.length) { $('#cluster').innerHTML = '<p class="cm-vacio">Sin agendas en el período</p>'; return; }
    const max = Math.max(...Object.values(g).map(x => x.length));
    // De C1 a C8 siempre, aunque estén en cero
    $('#cluster').innerHTML = CLUSTERS.map(k => {
      const as = g[k] || [], alerta = as.length > 0 && CL_ALERTA.includes(k), fin = as.filter(a => grupoCl(a) === 'finalizadas').length;
      const tramos = GRUPOS.map(([id, n, v]) => { const m = as.filter(a => grupoCl(a) === id).length; return m ? `<button type="button" class="cm-cl__tramo cm-cl__tramo--${id}" style="flex:${m} 0 0;background:var(${v})" data-detalle="cluster:${k}|${id}" aria-haspopup="dialog" aria-label="${k}, ${n}: ${m}" title="${n}: ${fmtN(m)}">${fmtN(m)}</button>` : ''; }).join('');
      return `<li class="cm-cl__fila${alerta ? ' is-alerta' : as.length ? '' : ' is-cero'}"><span class="cm-cl__k">${alerta ? icon('alert-triangle') : ''}${k}</span>
        <span class="cm-cl__pista"><span class="cm-cl__barra" style="width:${as.length / max * 100}%">${tramos}</span></span>
        <b class="cm-cl__n">${fmtN(as.length)}</b><span class="cm-cl__pct">${as.length ? `<b>${fmtP(pct(fin, as.length), 0)}</b> finalizadas` : ''}</span></li>`;
    }).join('');
  }

  /* --- Tablas de accesos: buscador, clúster, orden y 10 por página --- */
  const diasDesde = i => Math.round((aFecha(HOY) - aFecha(HAB[i])) / 864e5);
  const RESPONSABLES = [['jefe', 'Jefe de proyecto', 'cm-t__resp', f => f.p.jefe], ['area', 'Jefe de área', 'cm-t__resp', f => f.p.area], ['gerencia', 'Gerencia comercial', 'cm-t__resp', f => f.p.gerencia]];
  const COL_ACC = ['cod', 'Acceso', 'cm-t__acc', f => f.x.cod], COL_CL = ['clus', 'Clúster', 'cm-t__cl', f => f.x.clus];
  const TABLAS = {
    band: { q: '', pag: 1, col: 'agendas', asc: false, clus: '', filas: [], archivo: 'bandeja-de-arrastre', nada: 'No hay accesos sobre el umbral',
      cols: [COL_ACC, ['proy', 'Proyecto', 'cm-t__proy', f => f.p.codigo], COL_CL, ['agendas', 'Agendas', 'is-num', f => f.n], ['sobre', 'Sobre umbral', 'is-num', f => f.n - UMBRAL[f.x.clus]], ...RESPONSABLES] },
    rank: { q: '', pag: 1, col: 'puesto', asc: true, clus: '', filas: [], archivo: 'ranking-de-accesos', nada: 'No hay accesos activos',
      cols: [['puesto', '#', 'cm-t__pos', f => f.puesto], COL_ACC, ['proy', 'Proyecto', 'cm-t__proy', f => f.p.codigo], COL_CL, ['visitas', 'Visitas', 'is-num', f => f.n], ['dias', 'Días desde primera visita', 'is-num', f => f.dias, 'Primera visita'], ...RESPONSABLES] }
  };
  // Accesos abiertos que pasan los filtros; las visitas futuras no cuentan
  const activos = () => ACCS.filter(x => x.visitas.length && x.cierre == null && x.visitas[0].dia <= H && pasaDim(x.visitas[0]))
    .map(x => ({ x, p: PROY[x.proyectoId], hechas: x.visitas.filter(a => a.dia <= H) }));
  function renderBandeja() {
    TABLAS.band.filas = activos().filter(f => !f.x.pextOk && !f.x.mayorista && UMBRAL[f.x.clus])
      .map(f => Object.assign(f, { n: f.hechas.filter(a => a.rol === 'PEXT').length })).filter(f => f.n >= UMBRAL[f.x.clus])
      .sort((a, b) => b.n - a.n || a.x.cod.localeCompare(b.x.cod));
    const F = TABLAS.band.filas;
    $('#res-band').innerHTML = F.length ? `<p class="cm-t__cifra"><b>${fmtN(F.length)}</b> ${plural(F.length, 'acceso', 'accesos')} con ${UMBRAL.C1} o más agendas en C1, o ${UMBRAL.C2} o más en C2</p>` : '';
    pintarTabla('band');
  }
  function renderRanking() {
    TABLAS.rank.filas = activos().map(f => Object.assign(f, { n: f.hechas.length, dias: diasDesde(f.x.visitas[0].dia) }))
      .sort((a, b) => b.n - a.n || b.dias - a.dias || a.x.cod.localeCompare(b.x.cod)).slice(0, 30).map((f, i) => Object.assign(f, { puesto: i + 1 }));
    const F = TABLAS.rank.filas, total = F.reduce((t, f) => t + f.n, 0);
    $('#res-rank').innerHTML = F.length ? `<p class="cm-t__cifra"><b>${fmtN(total)}</b> ${plural(total, 'visita', 'visitas')} en ${fmtN(F.length)} ${plural(F.length, 'acceso', 'accesos')}</p>` : '';
    pintarTabla('rank');
  }
  function filasTabla(T) {
    const q = sinTilde(T.q.trim().replace(/^@/, '')), valor = T.cols.find(c => c[0] === T.col)[3], dir = T.asc ? 1 : -1;
    return T.filas.filter(f => (!T.clus || f.x.clus === T.clus) && (!q || sinTilde([f.x.cod, f.p.codigo, f.p.razonSocial, f.x.visitas[0].zona, f.p.jefe, f.p.area, f.p.gerencia].join(' ')).includes(q)))
      .map((f, i) => [valor(f), i, f]).sort((a, b) => comparar(a[0], b[0]) * dir || a[1] - b[1]).map(t => t[2]);
  }
  function pintarTabla(id) {
    const T = TABLAS[id], opciones = (id === 'band' ? Object.keys(UMBRAL) : CLUSTERS).filter(k => id === 'band' || /^C\d/.test(k) || T.filas.some(f => f.x.clus === k));
    if (!opciones.includes(T.clus)) T.clus = '';
    $('#cl-' + id).innerHTML = ['', ...opciones].map(k => `<input type="radio" id="cl-${id}-${k.replace(/\W/g, '') || 'total'}" name="cl-${id}" value="${k}"${T.clus === k ? ' checked' : ''}><label for="cl-${id}-${k.replace(/\W/g, '') || 'total'}">${k ? `${k} <b>${fmtN(T.filas.filter(f => f.x.clus === k).length)}</b>` : 'Todos'}</label>`).join('');
    const todos = filasTabla(T), paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
    T.pag = Math.min(Math.max(1, T.pag), paginas);
    const desde = (T.pag - 1) * POR_PAGINA, pagina = todos.slice(desde, desde + POR_PAGINA);
    const cab = T.cols.map(([k, t, cls, , corto]) => { const act = T.col === k; return `<th scope="col"${cls ? ` class="${cls}"` : ''}${act ? ` aria-sort="${T.asc ? 'ascending' : 'descending'}"` : ''}><button type="button" class="cm-orden${act ? ' is-activa' : ''}" data-col="${k}">${corto || t}${icon(act && T.asc ? 'chevron-up' : 'chevron-down')}</button></th>`; }).join('');
    const CELDA = {
      puesto: f => `<span class="cm-puesto${f.puesto <= 3 ? ' is-top' : ''}">${f.puesto}</span>`,
      clus: f => `<span class="cm-clus">${f.x.clus}</span>`,
      agendas: f => `<b>${fmtN(f.n)}</b>`, visitas: f => `<b>${fmtN(f.n)}</b>`,
      sobre: f => { const n = f.n - UMBRAL[f.x.clus]; return n ? `<span class="cm-sobre">+${n}</span>` : '<span class="cm-sobre is-cero">0</span>'; },
      dias: f => f.dias ? `hace <b>${fmtN(f.dias)}</b> ${plural(f.dias, 'día', 'días')}` : 'hoy'
    };
    const celda = (f, [k, t, cls, val, corto]) => k === 'cod' ? `<td class="${cls}"><button type="button" class="cm-det__link cell-id" aria-haspopup="dialog" aria-label="Ver las visitas del acceso ${f.x.cod}">@${f.x.cod}</button></td>`
      : k === 'proy' ? `<td class="${cls}">${celdaProyecto(f.p)}</td>` : `<td class="${cls} cm-t__${k}${val(f) === '—' ? ' is-nada' : ''}" data-t="${corto || t}">${CELDA[k] ? CELDA[k](f) : esc(String(val(f)))}</td>`;
    $('#tabla-' + id).innerHTML = pagina.length
      ? `<table class="table cm-t"><thead><tr>${cab}</tr></thead><tbody>${pagina.map(f => `<tr class="row" data-acceso="${f.x.cod}">${T.cols.map(k => celda(f, k)).join('')}</tr>`).join('')}</tbody></table>`
      : `<p class="cm-vacio">${!T.filas.length ? T.nada : T.q.trim() ? 'Sin resultados para la búsqueda' : `No hay accesos de ${T.clus}`}</p>`;
    $('#pie-' + id).textContent = todos.length ? `${desde + 1}–${desde + pagina.length} de ${fmtN(todos.length)} ${plural(todos.length, 'acceso', 'accesos')}` : '';
    $('#pager-' + id).innerHTML = paginas === 1 ? '' : `<button type="button" class="btn btn--secondary btn--sm" data-pagina="-1"${T.pag === 1 ? ' disabled' : ''}>${icon('chevron-left')}Anterior</button>
      <button type="button" class="btn btn--secondary btn--sm" data-pagina="1"${T.pag === paginas ? ' disabled' : ''}>Siguiente${icon('chevron-right')}</button>`;
    $('#exp-' + id).disabled = !todos.length;
  }
  // Archivo que Excel abre directo: separado por punto y coma, con lo que se ve filtrado y ordenado
  function exportar(id) {
    const T = TABLAS[id], cols = T.cols.flatMap(c => c[0] === 'proy' ? [c, ['cliente', 'Cliente', '', f => f.p.razonSocial]] : [c]);
    descargar(T.archivo, [cols.map(c => c[1]), ...filasTabla(T).map(f => cols.map(c => c[3](f)))]);
  }
  function descargar(archivo, filas) {
    const celda = v => String(v === '—' ? '' : v).replace(/^[=+@-]/, "'$&").replace(/"/g, '""'); // un texto que parte con = u otro signo no debe leerse como fórmula
    const txt = filas.map(l => l.map(v => `"${celda(v)}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], { type: 'text/csv;charset=utf-8' }));
    a.download = `${archivo}_${HOY}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  Object.keys(TABLAS).forEach(id => {
    const T = TABLAS[id];
    $('#q-' + id).addEventListener('input', e => { T.q = e.target.value; T.pag = 1; pintarTabla(id); });
    $('#cl-' + id).addEventListener('change', e => { T.clus = e.target.value; T.pag = 1; pintarTabla(id); $(`#cl-${id} input:checked`).focus(); });
    $('#exp-' + id).addEventListener('click', () => exportar(id));
    $('#tabla-' + id).addEventListener('click', e => {
      const o = e.target.closest('[data-col]'), f = e.target.closest('[data-acceso]');
      if (o) { const k = o.dataset.col, num = o.closest('th').classList.contains('is-num'); Object.assign(T, { asc: T.col === k ? !T.asc : !num, col: k, pag: 1 }); pintarTabla(id); $(`#tabla-${id} [data-col="${k}"]`).focus(); }
      else if (f) abrirDetalle('acceso:' + f.dataset.acceso + (id === 'band' ? '|PEXT' : ''));
    });
    $('#pager-' + id).addEventListener('click', e => {
      const b = e.target.closest('[data-pagina]'); if (!b) return;
      T.pag += +b.dataset.pagina; pintarTabla(id);
      const otra = $(`#pager-${id} [data-pagina="${b.dataset.pagina}"]`);
      (otra.disabled ? $(`#pager-${id} button:not(:disabled)`) : otra).focus();
    });
  });
  const PINTA = { arr: gArrastre, res: gResultados };
  Object.keys(PINTA).forEach(id => $('#vent-' + id).addEventListener('click', e => {
    const b = e.target.closest('[data-mover]'); if (!b) return;
    VENT[id].atras += +b.dataset.mover * VENT[id].n;
    PINTA[id](calcular());
    const otra = $(`#vent-${id} [data-mover="${b.dataset.mover}"]`);
    (otra.disabled ? $(`#vent-${id} button:not(:disabled)`) || otra : otra).focus();
  }));
  $('#arr-hoy').addEventListener('click', e => {
    if (!e.target.closest('[data-arrastre]')) return;
    verLista('Accesos en arrastre', `Al inicio del ${fmtF(HAB[H])}`, arrastre(calcular().lista, st.rolArr, [H])[0].previas, LISTA_ARR);
  });
  $('#rol-arr').addEventListener('change', e => { st.rolArr = e.target.value; gArrastre(calcular()); });
  // Al cambiar el ancho caben más o menos días
  let espera;
  window.addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => Object.keys(PINTA).forEach(id => { const n = VENT[id].n; if (caben(id, VENT[id].caja) !== n) PINTA[id](calcular()); }), 200); });
  function reiniciar() { // vuelve cada lista y gráfico por día a su inicio
    LISTAS.dim.pag = LISTAS.causas.pag = TABLAS.band.pag = TABLAS.rank.pag = 1;
    Object.values(VENT).forEach(w => { w.atras = 0; });
  }

  /* ------------------------------------------------------------------------
     10. Filtros y render
     ------------------------------------------------------------------------ */
  let ULTIMA;
  const ahora = new Date();
  const minDia = ahora.getHours() * 60 + ahora.getMinutes();
  const ult = Math.max(8 * 60, Math.floor(minDia / 10) * 10); // la integración corre cada 10 minutos
  const ULTIMA_REAL = String(Math.floor(ult / 60)).padStart(2, '0') + ':' + String(ult % 60).padStart(2, '0');

  ULTIMA = ULTIMA_REAL;

  function llenar(id, valores) {
    const sel = $(id);
    valores.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
  }
  const ROMANOS = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15, XVI: 16 };
  function opciones() {
  ['#f-proyecto', '#f-region', '#f-zona', '#f-tipo'].forEach(id => { $(id).length = 1; }); // queda solo "Todos"
  llenar('#f-proyecto', PROYECTOS.map(p => [p.id, p.codigo]));
  llenar('#f-region', [...new Set(ACC.map(a => a.region))].sort((a, b) => (ROMANOS[a.split(' ')[0]] || 99) - (ROMANOS[b.split(' ')[0]] || 99)).map(r => [r, r]));
  llenar('#f-zona', [...new Set(ACC.map(a => a.zona))].sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5))).map(z => [z, z]));
  llenar('#f-tipo', (REAL ? ROLES.map(r => r[0]) : [...new Set(PROYECTOS.map(p => p.tipo))]).map(t => [t, tipoLabel[t] || t]));
  }
  opciones();

  const FILTROS = ['proyecto', 'region', 'zona', 'tipo'];
  // Un solo aviso cuando no hay nada que mostrar, con la salida más útil
  function renderAviso(c) {
    const nada = !c.gestion.total && !c.lista.some(a => ejecutadaEn(c.r)(a)), filtrado = FILTROS.some(k => st[k]);
    const caja = $('#cm-aviso');
    caja.hidden = !nada;
    if (!nada) { caja.innerHTML = ''; return; }
    const accion = filtrado ? '<button type="button" class="btn btn--secondary" data-aviso="limpiar">Limpiar filtros</button>'
      : st.periodo < 90 ? '<button type="button" class="btn btn--secondary" data-aviso="90">Ver 90 días</button>' : '';
    caja.innerHTML = `<span class="cm-aviso__ic">${icon('inbox')}</span><div><h2>${filtrado ? 'No hay agendas con estos filtros' : `No hay agendas en los últimos ${st.periodo} días`}</h2><p>${filtrado ? 'Prueba con otro proyecto, región o zona, o quita los filtros.' : 'Cuando se registren solicitudes, los indicadores aparecerán aquí.'}</p></div>${accion}`;
  }

  const SIN_DATO = ['dias-agendar', 'dias-ejecutar', 'atraso', 'especifica', 'adiciones']; // sin dato en el archivo: no abren detalle
  function render() {
    const c = calcular();
    $('#cm-limpiar').hidden = ![st.proyecto, st.region, st.zona, st.tipo].some(Boolean);
    FILTROS.forEach(k => {
      $('.cm-chip', $('#f-' + k).closest('.cm-filtro')).classList.toggle('is-activo', !!st[k]);
      $(`[data-quitar="${k}"]`).hidden = !st[k];
    });
    $('#val-proy').textContent = form.elements.proyecto.selectedOptions[0].textContent;
    verActivos();
    $('#cm-anuncio').textContent = `${fmtN(c.gestion.total)} solicitudes en los últimos ${st.periodo} días`;
    renderAviso(c);
    renderAuto(c); renderGestion(c); renderTiempos(c); renderHero(c);
    gEvolucion(c); gPlan(c); gPorQue(c); gDimension(c);
    gArrastre(c); gResultados(c); gResumen(c); renderCluster(c); renderBandeja(); renderRanking();
    if (REAL) SIN_DATO.forEach(k => $$(`#main [data-detalle="${k}"]`).forEach(b => { if (b.classList.contains('cm-ver')) b.remove(); else b.disabled = true; }));
  }

  const form = $('#cm-filtros');
  form.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'periodo') st.periodo = +t.value;
    else if (['proyecto', 'region', 'zona', 'tipo'].includes(t.name)) st[t.name] = t.value;
    else return;
    reiniciar();
    render();
  });
  $('#cm-aviso').addEventListener('click', e => {
    const b = e.target.closest('[data-aviso]');
    if (!b) return;
    if (b.dataset.aviso === 'limpiar') $('#cm-limpiar').click(); else { $('#p-90').click(); $('#p-90').focus(); }
  });
  // Cada filtro aplicado se quita con su propia ×
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-quitar]');
    if (!b) return;
    const k = b.dataset.quitar;
    st[k] = ''; form.elements[k].value = '';
    reiniciar();
    render();
    enfocar(k);
  });
  const enfocar = k => (k === 'proyecto' ? $('#btn-proy') : form.elements[k]).focus();

  /* --- Filtros aplicados: al bajar aparecen bajo la barra, solo si hay alguno --- */
  function verActivos() {
    const caja = $('#cm-activos'), puestos = FILTROS.filter(k => st[k]);
    const ver = puestos.length > 0 && form.getBoundingClientRect().bottom <= $('#main').getBoundingClientRect().top;
    const clave = puestos.map(k => k + st[k]).join('|');
    if (caja.dataset.clave !== clave) {
      caja.dataset.clave = clave;
      caja.innerHTML = `<span class="cm-activos__k" aria-hidden="true">${icon('filter')}</span>` + puestos.map(k => {
        const t = form.elements[k].selectedOptions[0].textContent;
        return `<button type="button" class="cm-activo" data-activo="${k}" aria-label="Quitar filtro ${esc(t)}">${esc(t)}${icon('x')}</button>`;
      }).join('') + (puestos.length > 1 ? '<button type="button" class="btn-link" data-activo="todos">Limpiar</button>' : '');
    }
    caja.hidden = !ver;
    $('#cm-topbar').classList.toggle('con-activos', ver);
  }
  $('#cm-activos').addEventListener('click', e => {
    const b = e.target.closest('[data-activo]'); if (!b) return;
    (b.dataset.activo === 'todos' ? FILTROS : [b.dataset.activo]).forEach(k => { st[k] = ''; form.elements[k].value = ''; });
    reiniciar();
    render();
    ($('.cm-activo') || $('#cm-nav a[aria-current]')).focus({ preventScroll: true });
  });
  $('#main').addEventListener('scroll', verActivos, { passive: true });

  /* --- Filtro Proyecto: lista con buscador por código o cliente --- */
  const pop = $('#pop-proy'), btnProy = $('#btn-proy'), qProy = $('#q-proy'), listaProy = $('#lista-proy');
  let marcada = 0;
  function pintarProyectos() {
    const q = sinTilde(qProy.value.trim());
    const op = (id, cod, cli) => `<li role="option" id="op-${id || 'todos'}" data-id="${id}" aria-selected="${st.proyecto === id}"><b>${esc(cod)}</b>${cli ? `<span>${esc(cli)}</span>` : ''}</li>`;
    const hallados = PROYECTOS.filter(p => !q || sinTilde(p.codigo + ' ' + p.razonSocial).includes(q));
    listaProy.innerHTML = (q ? '' : op('', 'Todos')) + hallados.map(p => op(p.id, p.codigo, p.razonSocial)).join('')
      || `<li class="cm-combo__nada">Sin resultados para “${esc(qProy.value.trim())}”</li>`;
    marcarOpcion(q ? 0 : Math.max(0, $$('[role="option"]', listaProy).findIndex(o => o.dataset.id === st.proyecto)));
  }
  function marcarOpcion(i) {
    const ops = $$('[role="option"]', listaProy);
    ops.forEach(o => o.classList.remove('is-marcada'));
    if (!ops.length) { qProy.removeAttribute('aria-activedescendant'); return; }
    marcada = Math.min(ops.length - 1, Math.max(0, i));
    const o = ops[marcada];
    o.classList.add('is-marcada');
    qProy.setAttribute('aria-activedescendant', o.id);
    // solo se desliza la lista, no la página
    if (o.offsetTop < listaProy.scrollTop) listaProy.scrollTop = o.offsetTop;
    else if (o.offsetTop + o.offsetHeight > listaProy.scrollTop + listaProy.clientHeight) listaProy.scrollTop = o.offsetTop + o.offsetHeight - listaProy.clientHeight;
  }
  function abrirProy(si, foco) {
    if (pop.hidden === !si) return;
    pop.hidden = !si; btnProy.setAttribute('aria-expanded', String(si));
    if (si) { qProy.value = ''; pintarProyectos(); qProy.focus({ preventScroll: true }); } else if (foco) btnProy.focus({ preventScroll: true });
  }
  function elegirProy(o) {
    if (!o) return;
    form.elements.proyecto.value = o.dataset.id;
    abrirProy(false, true);
    form.elements.proyecto.dispatchEvent(new Event('change', { bubbles: true }));
  }
  btnProy.addEventListener('mousedown', e => { if (!pop.hidden) e.preventDefault(); }); // en Safari, si no, se cierra y se vuelve a abrir
  btnProy.addEventListener('click', () => abrirProy(pop.hidden, true));
  qProy.addEventListener('input', pintarProyectos);
  qProy.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); marcarOpcion(marcada + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Enter') { e.preventDefault(); elegirProy($('.is-marcada', listaProy)); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); abrirProy(false, true); }
  });
  listaProy.addEventListener('mousedown', e => e.preventDefault()); // el foco sigue en el buscador
  listaProy.addEventListener('click', e => elegirProy(e.target.closest('[role="option"]')));
  $('#cmb-proy').addEventListener('focusout', e => { if (!e.currentTarget.contains(e.relatedTarget)) abrirProy(false); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#cmb-proy')) abrirProy(false); });

  // El encabezado se separa con una sombra solo cuando hay contenido debajo
  $('#main').addEventListener('scroll', e => $('#cm-topbar').classList.toggle('is-fija', e.target.scrollTop > 16), { passive: true });
  /* --- Navegación por secciones: lleva a cada una y marca en cuál se está --- */
  const pag = $('#main'), nav = $('#cm-nav'), saltos = [...nav.querySelectorAll('a')];
  // De los títulos de sección se salta a la sección; de los de tarjeta, a la tarjeta
  const destino = a => { const t = $(a.getAttribute('href')); return t.closest('.card') || t.closest('.cm-sec'); };
  const tapa = () => pag.getBoundingClientRect().top + (FILTROS.some(k => st[k]) ? 40 : 0); // más la fila de filtros aplicados
  let saltando = 0;
  function marcar(a) {
    if (a.hasAttribute('aria-current')) return;
    saltos.forEach(x => x.toggleAttribute('aria-current', false));
    a.setAttribute('aria-current', 'true');
    nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' }); // en pantallas chicas la barra se desliza sola
  }
  function ubicar() {
    if (saltando) return;
    if (pag.scrollTop > 0 && pag.scrollTop + pag.clientHeight >= pag.scrollHeight - 4) return marcar(saltos[saltos.length - 1]);
    const linea = tapa() + pag.clientHeight * .25;
    marcar(saltos.filter(a => destino(a).getBoundingClientRect().top <= linea).pop() || saltos[0]);
  }
  nav.addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    marcar(a);
    clearTimeout(saltando); saltando = setTimeout(() => { saltando = 0; }, 900);
    const suave = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    pag.scrollTo({ top: a === saltos[0] ? 0 : pag.scrollTop + destino(a).getBoundingClientRect().top - tapa() - 16, behavior: suave ? 'smooth' : 'auto' });
    const t = $(a.getAttribute('href')); t.tabIndex = -1; t.focus({ preventScroll: true });
  });
  pag.addEventListener('scroll', ubicar, { passive: true });
  // Si no cabe junto al título, pasa a su propia fila
  new ResizeObserver(([o]) => $('#cm-topbar').classList.toggle('is-doble', o.contentRect.width < 1050)).observe($('#cm-topbar'));

  $('#cm-limpiar').addEventListener('click', () => {
    ['proyecto', 'region', 'zona', 'tipo'].forEach(k => { st[k] = ''; form.elements[k].value = ''; });
    reiniciar();
    render();
    enfocar('proyecto');
  });
  $$('input[name="gran"]').forEach(i => i.addEventListener('change', () => { st.gran = i.value; gEvolucion(calcular()); }));
  $$('input[name="granPlan"]').forEach(i => i.addEventListener('change', () => { st.granPlan = i.value; gPlan(calcular()); }));
  $$('input[name="verRes"]').forEach(i => i.addEventListener('change', () => { st.verRes = i.value; gResultados(calcular()); }));
  $$('input[name="dim"]').forEach(i => i.addEventListener('change', () => {
    st.dim = i.value; LISTAS.dim.q = ''; LISTAS.dim.pag = 1; $('#q-dim').value = '';
    gDimension(calcular());
  }));
  $$('input[name="porque"]').forEach(i => i.addEventListener('change', () => {
    st.porque = i.value; LISTAS.causas.q = ''; LISTAS.causas.pag = 1; $('#q-causas').value = '';
    gPorQue(calcular());
  }));
  // Buscador y paginador de cada lista
  Object.keys(LISTAS).forEach(id => {
    const L = LISTAS[id];
    $('#q-' + id).addEventListener('input', e => { L.q = e.target.value; L.pag = 1; pintarLista(id, ...L.args); });
    $('#pager-' + id).addEventListener('click', e => {
      const b = e.target.closest('button[data-pagina]');
      if (!b || b.disabled) return;
      const adelante = +b.dataset.pagina > L.pag;
      L.pag = +b.dataset.pagina;
      pintarLista(id, ...L.args);
      const btns = $$('#pager-' + id + ' button'), sig = btns[adelante ? 1 : 0];
      (sig && !sig.disabled ? sig : btns.find(x => !x.disabled) || $('#q-' + id)).focus();
    });
  });

  /* ------------------------------------------------------------------------
     11. Sidebar y rol (mismo comportamiento y memoria que la Agenda de red)
     ------------------------------------------------------------------------ */
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.innerHTML = `${icon('info')}<span>${esc(msg)}</span>`;
    $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3500);
  }
  function setSidebar(contraido) {
    document.body.classList.toggle('sb-collapsed', contraido);
    const b = $('#sidebar-toggle');
    b.setAttribute('aria-expanded', String(!contraido));
    b.setAttribute('aria-label', contraido ? 'Expandir menú' : 'Contraer menú');
    try { localStorage.setItem('nexo-sb', contraido ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
    Object.values(CH).forEach(ch => setTimeout(() => ch.reflow(), 220));
  }
  $('#sidebar-toggle').addEventListener('click', () => setSidebar(!document.body.classList.contains('sb-collapsed')));
  document.addEventListener('click', e => {
    const soon = e.target.closest('[data-soon]');
    if (!soon) return;
    e.preventDefault();
    toast('Esta sección no forma parte de este prototipo.');
  });
  const rol = $('#rol');
  rol.addEventListener('change', () => { try { localStorage.setItem('agenda-rol', rol.value); } catch (e) { /* */ } });
  let contraido = true;
  try {
    contraido = localStorage.getItem('nexo-sb') !== '0';
    if (localStorage.getItem('agenda-rol') === 'jefatura') rol.value = 'jefatura';
  } catch (e) { /* sin almacenamiento */ }
  setSidebar(contraido);

  render();
  // Para inspección en el prototipo y para el simulador de estados (js/simulador.js)
  window.__cuadro = {
    AG, ACCS, HAB, H, calcular, st, hoyHabil, abrirDetalle,
    reales: REALES && REALES.fecha,
    regenerar(params, ultima) {
      const P = Object.assign({}, BASE, params), antes = REAL;
      preparar(P); porProy = null;
      if (REAL !== antes) { opciones(); FILTROS.forEach(k => { st[k] = ''; form.elements[k].value = ''; }); }
      ULTIMA = ultima || ULTIMA_REAL;
      reiniciar();
      render();
    }
  };
})();
