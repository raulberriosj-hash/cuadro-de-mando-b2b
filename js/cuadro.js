/* ==========================================================================
   CUADRO DE MANDO · Agenda de red
   Genera un histórico simulado de solicitudes con los mismos proyectos,
   accesos, zonas, clusters y feriados de la maqueta (js/data.js) y calcula
   cada indicador a partir de él, así que los filtros recalculan todo.

   Definiciones usadas (para revisarlas con negocio):
   · Compromiso de volumen: todas las agendas ejecutadas, sobre el volumen
     comprometido por proyecto y día hábil.
   · Agenda específica: lo mismo, sin contar las agendas adicionales (creadas
     y ejecutadas el mismo día).
   · Ambos tienen un tope de 100 %.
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
  const HOY = D.hoyISO;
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
  const N_PROYECTOS = 60;
  const ESCALA = 3; // volumen diario de la cartera completa, frente al de los 9 proyectos de la maqueta
  const rp = mulberry32(4741272);
  const PROYECTOS = D.PROYECTOS.slice();
  const ACC = D.ACCESOS.slice();
  const ATRASO_PROY = { P3: 0.16, P8: 0.2, P5: 0.08, P9: 0.06 }; // proyectos con más atraso (distancia, permisos)
  {
    const tipos = [['HAB', .55], ['UPGRADE', .2], ['TRASLADO', .15], ['BAJA', .1]];
    const RUBROS = ['COMERCIAL', 'SERVICIOS', 'TRANSPORTES', 'AGRICOLA', 'INMOBILIARIA', 'COLEGIO', 'CLINICA', 'HOTELES', 'LOGISTICA'];
    const NOMBRES = ['LOS ALERCES', 'RIO CLARO', 'VALLE HONDO', 'PUNTA NORTE', 'EL ROBLE', 'LAGO SUR', 'ALTO MAIPO', 'LAS PALMAS', 'BOSQUE NUEVO'];
    let num = 4797000;
    for (let i = PROYECTOS.length + 1; i <= N_PROYECTOS; i++) {
      num += 600 + Math.floor(rp() * 9000);
      let r = rp(), tipo = 'HAB';
      for (const [t, w] of tipos) { if (r < w) { tipo = t; break; } r -= w; }
      const id = 'P' + i;
      const n = i - D.PROYECTOS.length - 1; // cliente ficticio, sin repetir la combinación
      PROYECTOS.push({ id, codigo: `CHI-00${num}-${Math.floor(rp() * 10)}`, tipo, razonSocial: `${RUBROS[n % RUBROS.length]} ${NOMBRES[(n + Math.floor(n / RUBROS.length)) % NOMBRES.length]}` });
      for (let k = 1 + Math.floor(rp() * 3); k > 0; k--) {
        const base = D.ACCESOS[Math.floor(rp() * D.ACCESOS.length)];
        ACC.push({ id: `${id}-A${k}`, proyectoId: id, region: base.region, zona: base.zona, codigo: String(215100 + ACC.length), comuna: base.comuna });
      }
      if (rp() < .3) ATRASO_PROY[id] = +(rp() * .18).toFixed(2);
    }
  }
  const PROY = Object.fromEntries(PROYECTOS.map(p => [p.id, p]));
  const DIAS_SLA = { C1: 2, C2: 4 };
  // Zonas con más atraso: dan variación realista
  const ATRASO_ZONA = { 'ZONA 5': 0.08, 'ZONA 8': 0.1, 'ZONA 12': 0.12 };
  const CAUSAS = [
    ['Cliente no disponible en sitio', 0.24],
    ['Sin permiso de acceso al recinto', 0.17],
    ['Cuadrilla sin disponibilidad', 0.15],
    ['Falta de materiales o equipos', 0.12],
    ['Factibilidad técnica negativa', 0.1],
    ['Dirección o contacto erróneo', 0.09],
    ['Reagendado a solicitud del cliente', 0.08],
    ['Condiciones climáticas', 0.05]
  ];
  const ERRORES_CARGA = [
    'Zona: utilizar ZONA 1, ZONA 2, etc.',
    'Teléfono: obligatorio. Usa 9 dígitos o +56 y 9 dígitos.',
    'Código de acceso no existe en Tigo.',
    'Correo de contacto con formato inválido.',
    'Fecha agendada cae en feriado.',
    'El acceso ya tiene una agenda vigente.'
  ];
  const tipoLabel = { HAB: 'Habilitación', UPGRADE: 'Upgrade', TRASLADO: 'Traslado', BAJA: 'Baja' };

  // Parámetros del histórico. Con estos valores por defecto se obtienen los datos de siempre;
  // el simulador de estados (js/simulador.js) los cambia para ver el tablero en otros escenarios.
  const INI = H - 175; // ~8 meses hábiles de historia
  const BASE = {
    vol: 1,            // multiplicador de solicitudes por día
    mAtraso: 1,        // multiplicador del atraso propio de proyectos y zonas
    atraso: 0,         // atraso extra parejo
    deriva: 0,         // atraso extra que crece hacia hoy (empeora la tendencia)
    cancel: .028, susp: .038, reag: .059,   // probabilidad de cada desenlace
    syncErr: .032, syncErrHoy: .08, syncPend: .45, // sincronización con Tigo
    adic: .03,         // agendas adicionales del día (creadas y ejecutadas el mismo día), sobre el volumen diario
    relleno: 0,        // parte de lo que falta para el compromiso diario que se cubre con adicionales
    vacio: false       // sin solicitudes en todo el histórico
  };
  // Volumen comprometido por proyecto y día hábil: proporcional a sus accesos y al volumen
  // habitual de solicitudes de ese día (crece junto con la operación)
  const VOL_K = .96; // calibrado para que un período normal ronde el 96 % de agenda específica
  const AG = [];
  let nId = 1200;
  const accPorProy = {};
  ACC.forEach(ac => { accPorProy[ac.proyectoId] = (accPorProy[ac.proyectoId] || 0) + 1; });
  const volDia = d => (11.5 + 4 * (d - INI) / (H - INI)) * ESCALA;
  const compDia = (pid, d) => volDia(d) * VOL_K * accPorProy[pid] / ACC.length;
  function generar(P) {
  AG.length = 0; nId = 1200; rnd = mulberry32(20261215);
  if (P.vacio) return;
  const cCancel = P.cancel, cSusp = cCancel + P.susp, cReag = cSusp + P.reag;
  for (let i = INI; i <= H; i++) {
    const tend = (i - INI) / (H - INI);
    const n = Math.round((9 + tend * 4 + rnd() * 5) * ESCALA * P.vol);
    for (let k = 0; k < n; k++) {
      const ac = pick(ACC), pr = PROY[ac.proyectoId];
      const a = {
        id: ++nId, proyectoId: pr.id, acceso: ac.codigo, comuna: ac.comuna, region: ac.region, zona: ac.zona, tipo: pr.tipo,
        cluster: rnd() < 0.6 ? 'C1' : 'C2',
        sol: i, ag: null, fecha: null, comp: null, ejec: null,
        estado: 'por agendar', reag: false, adicional: false, causa: null,
        sync: null, syncMin: Math.floor(rnd() * 600), error: null
      };
      AG.push(a);
      const tAg = wpick([[0, .2], [1, .38], [2, .24], [3, .12], [4, .06]]);
      a.ag = i + tAg;
      if (a.ag > H || (a.ag === H && rnd() < .35)) { a.ag = null; continue; } // aún sin agendar
      a.fecha = a.ag + wpick([[1, .2], [2, .3], [3, .25], [4, .15], [5, .1]]);
      a.comp = a.fecha + DIAS_SLA[a.cluster];

      // Sincronización con Tigo
      if (a.ag === H) a.sync = rnd() < P.syncPend ? 'pendiente' : rnd() < P.syncErrHoy ? 'error' : 'ok';
      else a.sync = rnd() < P.syncErr ? 'error' : 'ok';
      if (a.sync === 'error') a.error = pick(ERRORES_CARGA);

      const r = rnd();
      if (r < cCancel) { a.estado = 'cancelada'; a.causa = wpick(CAUSAS); continue; }
      if (r < cSusp && a.fecha <= H) { a.estado = 'suspendida'; a.causa = wpick(CAUSAS); continue; }
      let ej = a.fecha;
      if (r < cReag) { // pospuesta y reagendada
        a.reag = true; a.causa = wpick(CAUSAS);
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
      if (a.estado === 'ejecutada' && a.ejec > a.comp && !a.causa) a.causa = wpick(CAUSAS);
      if (a.estado === 'confirmada' && a.comp < H && !a.causa) a.causa = wpick(CAUSAS);
    }
  }

  // Agendas adicionales: se crean y se ejecutan el mismo día, fuera de lo planificado
  const ejecPorDia = {};
  AG.forEach(a => { if (a.estado === 'ejecutada') ejecPorDia[a.ejec] = (ejecPorDia[a.ejec] || 0) + 1; });
  const adicional = (d, ac) => {
    const pr = PROY[ac.proyectoId], cluster = rnd() < 0.6 ? 'C1' : 'C2';
    AG.push({
      id: ++nId, proyectoId: pr.id, acceso: ac.codigo, comuna: ac.comuna, region: ac.region, zona: ac.zona, tipo: pr.tipo,
      cluster, sol: d, ag: d, fecha: d, comp: d + DIAS_SLA[cluster], ejec: d,
      estado: 'ejecutada', reag: false, adicional: true, causa: null,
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
  generar(BASE);

  /* ------------------------------------------------------------------------
     3. Estado de la pantalla y filtros
     ------------------------------------------------------------------------ */
  const st = { periodo: 30, proyecto: '', region: '', zona: '', tipo: '', gran: 'semana', granPlan: 'semana', dim: 'proyecto' };

  const pasaDim = a => (!st.proyecto || a.proyectoId === st.proyecto) && (!st.region || a.region === st.region)
    && (!st.zona || a.zona === st.zona) && (!st.tipo || a.tipo === st.tipo);
  const accPasa = ac => (!st.proyecto || ac.proyectoId === st.proyecto) && (!st.region || ac.region === st.region)
    && (!st.zona || ac.zona === st.zona) && (!st.tipo || PROY[ac.proyectoId].tipo === st.tipo);

  // Rango en días hábiles de los últimos N días corridos, hasta hoy
  const rango = dias => [ordDe(restarDias(HOY, dias - 1)), H];
  // Los N días corridos justo antes del período elegido, para comparar
  const rangoAnterior = dias => [ordDe(restarDias(HOY, 2 * dias - 1)), ordDe(restarDias(HOY, dias - 1)) - 1];
  const en = (x, r) => x != null && x >= r[0] && x <= r[1];

  /* ------------------------------------------------------------------------
     4. Indicadores
     ------------------------------------------------------------------------ */
  // Volumen comprometido de un proyecto en el rango (solo los accesos que pasan los filtros); null si no tiene
  function compVolDe(pid, r) {
    const accs = ACC.filter(ac => ac.proyectoId === pid), parte = accs.filter(accPasa).length / accs.length;
    if (!parte) return null;
    let v = 0;
    for (let d = r[0]; d <= Math.min(r[1], H - 1); d++) v += compDia(pid, d) * parte;
    return v;
  }
  function compromiso(lista, r) {
    const enFecha = lista.filter(a => en(a.fecha, r) && a.fecha < H && a.estado !== 'cancelada');
    const ejecutadas = lista.filter(a => a.estado === 'ejecutada' && en(a.ejec, r));
    const compVol = PROYECTOS.reduce((t, p) => t + (compVolDe(p.id, r) || 0), 0);
    const sla = cl => {
      const base = lista.filter(a => a.cluster === cl && en(a.comp, r) && a.comp < H && a.estado !== 'cancelada');
      return pct(base.filter(a => a.estado === 'ejecutada' && a.ejec <= a.comp).length, base.length);
    };
    const conComp = conCompromisoEn(lista, r);
    return {
      aTiempo: pct(conComp.filter(ejecutadaATiempo).length, conComp.length),
      volumen: lista.length ? hasta100(pct(ejecutadas.length, compVol)) : null,
      especifica: lista.length ? hasta100(pct(ejecutadas.filter(a => !a.adicional).length, compVol)) : null,
      sla2: sla('C1'), sla4: sla('C2'),
      adiciones: ejecutadas.filter(a => a.adicional).length,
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
      previo: Object.assign(compromiso(lista, rAnt), {
        solicitudes: lista.filter(a => en(a.sol, rAnt)).length, syncErr: errAnt,
        syncExito: pct(antes.filter(a => a.sync === 'ok').length, antes.length)
      }),
      lista, r, solicitudes,
      actual: compromiso(lista, r),
      vencidas: lista.filter(a => abiertas(a) && a.comp < H).length,
      proximas: lista.filter(a => abiertas(a) && (a.comp === H || a.comp === H + 1)).length,
      gestion: {
        total: solicitudes.length, porAgendar: cuenta('por agendar'), confirmadas: cuenta('confirmada') + cuenta('en ejecucion'),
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
  // Los 7 estados en que está hoy cada solicitud (suman el total)
  const ETAPAS = [
    ['porAgendar', 'Por agendar', '--st-por-agendar'],
    ['confirmadas', 'Confirmadas', '--st-confirmada'],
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

  // 1. Control de automatización con Tigo
  function renderAuto(c) {
    const s = c.sync;
    const celda = (l, v, cls, clave, ctx) => `<div class="cm-auto__celda${cls ? ' cm-auto__celda--' + cls : ''}${clave ? ' cm-con-ver' : ''}"><dt>${l}</dt><dd>${v}<span class="cm-auto__ctx">${ctx || ''}</span>${clave ? ver(clave, l) : ''}</dd></div>`;
    const p = c.previo;
    $('#auto').innerHTML = `
      <dl class="cm-auto__datos">
        ${celda('Éxito de la automatización', fmtP(pct(s.ok, s.ok + s.err)), '', 'sync-exito', cambio(pct(s.ok, s.ok + s.err), p.syncExito, 1, 'pts'))}
        ${celda('Sincronizadas', fmtN(s.ok), s.ok ? 'ok' : '', 'sync-ok', s.ok + s.err ? `de ${fmtN(s.ok + s.err)} procesadas` : 'Sin cargas en el período')}
        ${celda('Pendientes de sincronización', fmtN(s.pend), s.pend ? 'warn' : '', 'sync-pend', s.pend ? 'Al día de hoy' : 'Todo al día')}
        ${celda('Con errores de carga', fmtN(s.err), s.err ? 'err' : '', 'sync-err', s.err || p.syncErr ? cambio(s.err, p.syncErr, -1) : 'Sin errores')}
        ${celda('Última actualización', `${HOY.slice(8, 10)}/${HOY.slice(5, 7)}/${HOY.slice(0, 4)} <span class="cm-auto__hora">${ULTIMA}</span>`, 'fecha', '', 'Integración con Tigo')}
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
        <p class="cm-gestion__pct cm-con-ver"><b${c.actual.agendado == null ? ' class="is-nulo"' : ''}>${fmtP(c.actual.agendado)}</b> Cumplimiento<span class="sr-only"> de lo agendado</span>${ver('agendado', 'Cumplimiento de lo agendado')}</p>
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
          <li><button type="button" class="cm-dato cm-dato--adic" data-detalle="adiciones" aria-haspopup="dialog">${icon('plus-circle')}<b>${fmtN(a.adiciones)}</b>${plural(a.adiciones, 'Adición ejecutada', 'Adiciones ejecutadas')}</button></li>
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
  const NOMBRE_CH = { 'ch-estados': 'Distribución por estado', 'ch-plan': 'Estado de agendas', 'ch-evol': 'Evolución del cumplimiento', 'ch-dim': 'Cumplimiento por grupo', 'ch-causas': 'Causas de incumplimiento' };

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
    const tope = $('#' + id).clientWidth * 0.55, largo = Math.max(0, ...cats.map(anchoTexto)) * 1.08 + 16;
    const izq = Math.ceil(Math.min(tope, largo));
    grafico(id, Object.assign({
      chart: { type: 'bar', marginRight: 52, marginLeft: izq },
      legend: { enabled: false },
      xAxis: { categories: cats, min: 0, max: cats.length - 1, lineColor: 'transparent', labels: { style: Object.assign({ color: C.t2, fontSize: '12px', whiteSpace: 'nowrap' }, largo > tope ? { width: (izq - 12) + 'px', textOverflow: 'ellipsis' } : {}) } },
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
    const cs = cortes(st.gran);
    $('#sub-evol').textContent = { dia: 'Últimos 30 días', semana: 'Últimas 12 semanas', mes: 'Últimos 6 meses' }[st.gran] + ' · no cambia con el filtro de días';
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
      chart: { type: 'line', marginRight: 52, events: { click: e => elegir(Math.round(e.xAxis[0].value)) } },
      plotOptions: { series: { cursor: 'pointer', point: { events: { click: function () { elegir(this.index); } } } } },
      legend: { enabled: true, align: 'left', verticalAlign: 'top', margin: 8, itemDistance: 24, itemStyle: { color: C.t2, fontSize: '12px', fontWeight: '400' } },
      xAxis: { categories: cs.map(k => k.cat), labels: { step: st.gran === 'dia' ? 3 : 1 }, crosshair: { color: C.grid, width: 1 } },
      yAxis: { min: ejeMin, max: 100, tickInterval: 100 - ejeMin <= 30 ? 5 : 10, labels: { format: '{value}%' } },
      tooltip: { shared: true, formatter: function () { return tt(this.points[0].point.nombre, this.points.map(p => fila(p.color, p.series.name, fmtP(p.y))).join('')); } },
      series: [
        { type: 'area', name: 'Volumen de compromiso', color: C.plan, data: serie('volumen'), threshold: null, dataLabels: ultimo(),
          fillColor: { linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 }, stops: [[0, 'rgba(0,191,214,.2)'], [1, 'rgba(0,191,214,0)']] } },
        { name: 'Agenda específica', color: C.s1, data: serie('especifica'), dataLabels: ultimo() }
      ]
    });
  }

  const PLAN = [
    { nombre: 'Planificadas', color: C.plan, es: (a, r) => !a.adicional && en(a.fecha, r) && a.estado !== 'cancelada', desc: 'Agendas con visita fijada en este período, sin contar las canceladas.' },
    { nombre: 'Ejecutadas', color: C.ejec, es: (a, r) => !a.adicional && a.estado === 'ejecutada' && en(a.ejec, r), desc: 'Agendas planificadas que se ejecutaron en este período.' },
    { nombre: 'Adicionadas', color: C.adic, es: (a, r) => a.adicional && a.estado === 'ejecutada' && en(a.ejec, r), desc: 'Agendas creadas y ejecutadas el mismo día.' }
  ];
  function gPlan(c) {
    const cs = cortesPeriodo(c.r, st.granPlan);
    $('#sub-plan').textContent = `Últimos ${st.periodo} días`;
    if (!cs.some(k => c.lista.some(a => PLAN.some(p => p.es(a, k.r))))) return sinDatos('ch-plan', 'Sin agendas en el período');
    const serie = i => ({
      name: PLAN[i].nombre, color: PLAN[i].color, data: cs.map(k => ({ y: c.lista.filter(a => PLAN[i].es(a, k.r)).length, nombre: k.nombre })),
      point: { events: { click: function () { abrirDetalle('plan:' + i, cs[this.index]); } } }
    });
    grafico('ch-plan', {
      chart: { type: 'column' },
      legend: { align: 'center', verticalAlign: 'bottom', margin: 12, itemDistance: 24, itemStyle: { color: C.t2, fontSize: '12px', fontWeight: '400' } },
      xAxis: { categories: cs.map(k => k.cat), labels: { step: cs.length > 16 ? Math.ceil(cs.length / 12) : 1 } },
      yAxis: { allowDecimals: false },
      tooltip: { shared: true, formatter: function () { return tt(this.points[0].point.nombre, this.points.map(p => fila(p.color, p.series.name, fmtN(p.y))).join('')); } },
      plotOptions: { column: { cursor: 'pointer', groupPadding: cs.length > 10 ? 0.12 : 0.22 } },
      series: [serie(0), serie(1), serie(2)]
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
  function pintarLista(id, todos, fmt, serie, ejeMax, unidad) {
    const L = LISTAS[id];
    L.args = [todos, fmt, serie, ejeMax, unidad];
    const q = sinTilde(L.q.trim());
    const hallados = q ? todos.filter(d => sinTilde(d.name).includes(q)) : todos;
    const paginas = Math.max(1, Math.ceil(hallados.length / POR_PAGINA));
    L.pag = Math.min(Math.max(1, L.pag), paginas);
    const desde = (L.pag - 1) * POR_PAGINA, pagina = hallados.slice(desde, desde + POR_PAGINA);

    $('#pie-' + id).textContent = hallados.length
      ? `${desde + 1}–${desde + pagina.length} de ${hallados.length} ${plural(hallados.length, unidad[0], unidad[1])}`
      : '';
    const nav = $('#pager-' + id);
    nav.hidden = paginas <= 1;
    nav.innerHTML = nav.hidden ? '' : `<button type="button" class="btn btn--secondary btn--sm" data-pagina="${L.pag - 1}"${L.pag === 1 ? ' disabled' : ''}>${icon('chevron-left')}Anterior</button>
      <button type="button" class="btn btn--secondary btn--sm" data-pagina="${L.pag + 1}"${L.pag === paginas ? ' disabled' : ''}>Siguiente${icon('chevron-right')}</button>`;

    if (!pagina.length) {
      if (CH['ch-' + id]) { CH['ch-' + id].destroy(); delete CH['ch-' + id]; }
      $('#ch-' + id).innerHTML = `<p class="cm-vacio">${todos.length ? `Sin resultados para “${esc(L.q.trim())}”` : 'Sin datos en el período'}</p>`;
      return;
    }
    const cats = pagina.map(d => d.name);
    while (cats.length < Math.min(POR_PAGINA, todos.length)) cats.push('');
    const data = pagina.map(d => Object.assign({}, d));
    barras('ch-' + id, data, cats, fmt, { yAxis: { visible: false, min: 0, max: ejeMax }, series: [{ name: serie, data }] }, name => abrirDetalle((id === 'dim' ? 'dimension:' : 'causa:') + name));
  }

  const conCausaEn = (lista, r) => lista.filter(a => a.causa && en(a.fecha != null ? Math.min(a.fecha, H) : a.sol, r));
  function gCausas(c) {
    const cuenta = {};
    conCausaEn(c.lista, c.r).forEach(a => { cuenta[a.causa] = (cuenta[a.causa] || 0) + 1; });
    const todos = Object.entries(cuenta).sort((x, y) => y[1] - x[1])
      .map(([name, y], i) => ({ name, y, color: i === 0 ? C.alerta : C.s1 })); // la principal, destacada
    pintarLista('causas', todos, fmtN, 'Agendas', Math.max(1, ...todos.map(d => d.y)) * 1.1, ['causa', 'causas']);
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
    // De menor a mayor: lo que más preocupa queda arriba; los tres más bajos, destacados
    const todos = Object.entries(grupos).map(([name, g]) => ({ name, y: +(g.ok / g.n * 100).toFixed(1) })).sort((x, y) => x.y - y.y)
      .map((x, i, arr) => Object.assign(x, { color: i < Math.min(3, arr.length - 1) ? C.alerta : C.s2 }));
    $('#sub-dim').innerHTML = todos.length > 1 ? `De menor a mayor<span class="cm-clave"><span class="cm-punto" style="background:${C.alerta}"></span>${plural(Math.min(3, todos.length - 1), 'El más bajo', `Los ${Math.min(3, todos.length - 1)} más bajos`)}</span>` : '';
    pintarLista('dim', todos, v => fmtP(v), 'Cumplimiento', 112, d.unidad);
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
    visita: ['Fecha de visita', a => fechaH(a.fecha)],
    compromiso: ['Compromiso', a => fechaH(a.comp)],
    ejecucion: ['Ejecución', a => fechaH(a.ejec)],
    dias: ['Días', (a, d) => conDias(d.dias(a)), 'num'],
    vencidaHace: ['Vencida hace', a => conDias(H - a.comp), 'num'],
    vence: ['Vence', a => a.comp === H ? 'Hoy' : fechaH(a.comp)],
    origen: ['Origen', a => a.adicional ? 'Adición' : 'Planificada'],
    causa: ['Causa', a => a.causa || '—', 'texto'],
    error: ['Error de carga', a => a.error || '—', 'texto'],
    zona: ['Zona', a => a.zona],
    resultado: ['Resultado', (a, d) => `<span class="cm-res cm-res--${d.ok(a) ? 'ok' : 'err'}">${icon(d.ok(a) ? 'circle-check' : 'circle-x')}${d.resultado[d.ok(a) ? 0 : 1]}</span>`, 'html'],
    estado: ['Estado', a => `<span class="ar-agenda-state ar-agenda-state--${ESTADO_AG[a.estado][1]}">${ESTADO_AG[a.estado][0]}</span>`, 'html']
  };
  const ejecutadaEn = r => a => a.estado === 'ejecutada' && en(a.ejec, r);
  const alDia = () => `Al ${fmtF(HOY)}`;

  function definirDetalle(clave, corte) {
    const c = calcular(), r = c.r, l = c.lista, sep = clave.indexOf(':');
    const k = sep < 0 ? clave : clave.slice(0, sep), x = sep < 0 ? '' : clave.slice(sep + 1);
    const cargadas = l.filter(a => en(a.ag, r) && (a.sync === 'ok' || a.sync === 'error'));
    const enFecha = l.filter(a => en(a.fecha, r) && a.fecha < H && a.estado !== 'cancelada');
    const cumplen = ['Cumple', 'No cumple'];
    switch (k) {
      case 'sync-exito': return { titulo: 'Éxito de la automatización', valor: fmtP(pct(c.sync.ok, c.sync.ok + c.sync.err)), desc: 'Agendas que se cargaron sin errores en Tigo, sobre el total procesado.',
        tipo: 'razon', lista: cargadas, ok: a => a.sync === 'ok', resultado: ['Sincronizada', 'Con error'], cab: ['Sincronizadas', 'Procesadas', 'Éxito'], cols: ['agendada', 'error', 'resultado'] };
      case 'sync-ok': return { titulo: 'Agendas sincronizadas', valor: fmtN(c.sync.ok), desc: 'Agendas cargadas correctamente en Tigo.', tipo: 'conteo', lista: cargadas.filter(a => a.sync === 'ok'), cols: ['agendada', 'visita', 'estado'] };
      case 'sync-pend': return { titulo: 'Pendientes de sincronización', valor: fmtN(c.sync.pend), desc: 'Agendas que todavía no se cargan en Tigo.', periodo: alDia(), tipo: 'conteo', lista: l.filter(a => a.sync === 'pendiente'), cols: ['agendada', 'visita', 'estado'] };
      case 'sync-err': return { titulo: 'Agendas con errores de carga', valor: fmtN(c.sync.err), desc: 'Agendas que Tigo rechazó y hay que corregir.', tipo: 'conteo', lista: cargadas.filter(a => a.sync === 'error'), cols: ['agendada', 'error', 'estado'] };
      case 'solicitudes': return { titulo: 'Solicitudes de agenda', valor: fmtN(c.gestion.total), desc: 'Solicitudes recibidas en el período, en el estado en que están hoy.', tipo: 'conteo', lista: c.solicitudes, cols: ['solicitud', 'visita', 'estado'] };
      case 'agendado': return { titulo: 'Cumplimiento de lo agendado', valor: fmtP(c.actual.agendado), desc: 'Agendas ejecutadas, sobre las que ya tuvieron su fecha de visita.',
        tipo: 'razon', lista: enFecha, ok: a => a.estado === 'ejecutada', resultado: ['Ejecutada', 'Sin ejecutar'], cab: ['Ejecutadas', 'Agendadas', 'Cumplimiento'], cols: ['visita', 'ejecucion', 'estado'] };
      case 'estado': {
        const nombre = ETAPAS.find(e => e[0] === x)[1];
        const de = { porAgendar: ['por agendar'], confirmadas: ['confirmada', 'en ejecucion'], ejecutadas: ['ejecutada'], reagendadas: ['reagendada'], pospuestas: ['pospuesta'], suspendidas: ['suspendida'], canceladas: ['cancelada'] }[x];
        const extra = { porAgendar: ['solicitud', 'zona'], confirmadas: ['visita', 'compromiso'], ejecutadas: ['visita', 'ejecucion'] }[x] || ['visita', 'causa'];
        return { titulo: 'Agendas ' + nombre.toLowerCase(), valor: fmtN(c.gestion[x]), desc: 'Solicitudes del período que hoy están en este estado.', tipo: 'conteo', lista: c.solicitudes.filter(a => de.includes(a.estado)), cols: [...extra, 'estado'] };
      }
      case 'dias-agendar': return { titulo: 'Días desde solicitud a agendamiento', valor: promDias(c.tiempos.solAg), desc: 'Promedio de días hábiles entre la solicitud y el agendamiento.', tipo: 'promedio', lista: l.filter(a => en(a.ag, r)), dias: a => a.ag - a.sol, cols: ['solicitud', 'agendada', 'dias'] };
      case 'dias-ejecutar': return { titulo: 'Días desde agendamiento a ejecución', valor: promDias(c.tiempos.agEj), desc: 'Promedio de días hábiles entre el agendamiento y la ejecución.', tipo: 'promedio', lista: l.filter(ejecutadaEn(r)), dias: a => a.ejec - a.ag, cols: ['agendada', 'ejecucion', 'dias'] };
      case 'atraso': return { titulo: 'Días de atraso', valor: promDias(c.tiempos.atraso), desc: 'Promedio de días hábiles de atraso de las agendas ejecutadas después de su fecha de compromiso.', tipo: 'promedio', lista: l.filter(a => ejecutadaEn(r)(a) && a.ejec > a.comp), dias: a => a.ejec - a.comp, cols: ['compromiso', 'ejecucion', 'dias', 'causa'] };
      case 'volumen': return { titulo: 'Volumen de compromiso', valor: fmtP(c.actual.volumen), desc: 'Todas las agendas ejecutadas, incluidas las adiciones, sobre el volumen comprometido.', tipo: 'meta', r, lista: l.filter(ejecutadaEn(r)), cols: ['visita', 'ejecucion', 'origen'] };
      case 'especifica': return { titulo: 'Agenda específica', valor: fmtP(c.actual.especifica), desc: 'Agendas ejecutadas sin contar las adiciones, sobre el volumen comprometido.', tipo: 'meta', r, lista: l.filter(a => ejecutadaEn(r)(a) && !a.adicional), cols: ['visita', 'ejecucion', 'estado'] };
      case 'adiciones': return { titulo: 'Adiciones ejecutadas', valor: fmtN(c.actual.adiciones), desc: 'Agendas creadas y ejecutadas el mismo día.', tipo: 'conteo', lista: l.filter(a => ejecutadaEn(r)(a) && a.adicional), cols: ['ejecucion', 'zona', 'estado'] };
      case 'sla': return { titulo: `SLA de ${x} días hábiles`, valor: fmtP(x === '2' ? c.actual.sla2 : c.actual.sla4), desc: `Agendas con plazo de ${x} días hábiles ejecutadas a más tardar en su fecha de compromiso.`,
        tipo: 'razon', lista: conCompromisoEn(l, r).filter(a => DIAS_SLA[a.cluster] === +x), ok: ejecutadaATiempo, resultado: cumplen, cab: ['Cumplen', 'Con compromiso', 'Cumplimiento'], cols: ['compromiso', 'ejecucion', 'resultado'] };
      case 'vencidas': return { titulo: 'Agendas vencidas', valor: fmtN(c.vencidas), desc: 'Agendas sin ejecutar cuya fecha de compromiso ya pasó.', periodo: alDia(), tipo: 'conteo', lista: l.filter(a => abiertas(a) && a.comp < H), orden: (a, b) => a.comp - b.comp, cols: ['compromiso', 'vencidaHace', 'causa', 'estado'] };
      case 'proximas': return { titulo: 'Agendas próximas a vencer', valor: fmtN(c.proximas), desc: 'Agendas sin ejecutar con compromiso para hoy o el siguiente día hábil.', periodo: alDia(), tipo: 'conteo', lista: l.filter(a => abiertas(a) && (a.comp === H || a.comp === H + 1)), orden: (a, b) => a.comp - b.comp, cols: ['visita', 'vence', 'estado'] };
      case 'plan': {
        const p = PLAN[+x], lista = l.filter(a => p.es(a, corte.r));
        return { titulo: 'Agendas ' + p.nombre.toLowerCase(), valor: fmtN(lista.length), desc: p.desc, periodo: corte.nombre, tipo: 'conteo', lista, cols: ['visita', 'ejecucion', 'estado'] };
      }
      case 'corte': {
        const v = compromiso(l, corte.r);
        const valor = `${fmtP(v.volumen)} <small>volumen de compromiso</small> ${fmtP(v.especifica)} <small>agenda específica</small>`;
        return { titulo: 'Cumplimiento de agenda', valor, desc: '', periodo: corte.nombre, tipo: 'meta', r: corte.r, conEspecifica: true, lista: l.filter(ejecutadaEn(corte.r)), cols: ['visita', 'ejecucion', 'origen'] };
      }
      case 'dimension': {
        const lista = conCompromisoEn(l, r).filter(a => DIM[st.dim].etiq(a) === x);
        return { titulo: st.dim === 'proyecto' ? 'Cumplimiento del proyecto' : 'Cumplimiento en ' + x, valor: fmtP(pct(lista.filter(ejecutadaATiempo).length, lista.length)), desc: 'Agendas ejecutadas a más tardar en su fecha de compromiso.',
          tipo: 'razon', lista, ok: ejecutadaATiempo, resultado: cumplen, cab: ['Cumplen', 'Con compromiso', 'Cumplimiento'], cols: ['compromiso', 'ejecucion', 'causa', 'resultado'] };
      }
      case 'causa': {
        const lista = conCausaEn(l, r).filter(a => a.causa === x);
        return { titulo: x, valor: fmtN(lista.length), desc: 'Agendas con esta causa de incumplimiento.', tipo: 'conteo', lista, cols: ['visita', 'compromiso', 'estado'] };
      }
    }
    return null;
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
      return { p, as, orden: [-as.length, 0], celdas: [fmtN(as.length), fmtP(pct(as.length, d.lista.length))] };
    });
    return filas.sort((x, y) => x.orden[0] - y.orden[0] || x.orden[1] - y.orden[1] || x.p.codigo.localeCompare(y.p.codigo));
  }
  // Orden por columna del modal (clic en el encabezado). Las fechas y los días ordenan por su valor, no por el texto
  const CLAVE_ORDEN = { solicitud: a => a.sol, agendada: a => a.ag, visita: a => a.fecha, compromiso: a => a.comp, vence: a => a.comp, ejecucion: a => a.ejec, dias: (a, d) => d.dias(a), vencidaHace: a => H - a.comp, resultado: (a, d) => d.ok(a) ? 1 : 0, estado: a => ESTADO_AG[a.estado][0] };
  const aNumero = t => t === '—' ? null : parseFloat(t.replace(/\./g, '').replace(',', '.'));
  const comparar = (x, y) => x == null || y == null ? (x == null) - (y == null) : typeof x === 'string' ? x.localeCompare(y, 'es', { numeric: true }) : x - y;
  function ordenar(lista, valor) {
    if (!V.col) return lista;
    const dir = V.asc ? 1 : -1; // los vacíos quedan siempre al final
    return lista.map(x => [valor(x), x]).sort(([a], [b]) => a == null || b == null ? comparar(a, b) : comparar(a, b) * dir).map(p => p[1]);
  }
  const cabProyecto = d => d.tipo === 'razon' ? d.cab : d.tipo === 'promedio' ? ['Agendas', 'Días promedio']
    : d.tipo === 'meta' ? (d.conEspecifica ? ['Comprometidas', 'Ejecutadas', 'Volumen', 'Específica'] : ['Comprometidas', 'Ejecutadas', 'Cumplimiento']) : ['Agendas', '% del total'];

  const dlg = $('#dlg-detalle');
  const V = { d: null, filas: [], base: 0, vista: 'proyectos', unico: false, vuelta: null, proy: '', q: '', pag: 1, col: '', asc: true };
  const celdaProyecto = p => `<span class="cell-2"><span class="cell-id">${esc(p.codigo)}</span><span class="meta">${esc(p.razonSocial)}</span></span>`;

  // corte: { r, nombre } cuando se abre desde un día, semana o mes de un gráfico
  function abrirDetalle(clave, corte) {
    const d = definirDetalle(clave, corte);
    if (!d) return;
    const orden = d.orden || ((a, b) => (d.ok ? d.ok(a) - d.ok(b) : 0) || (d.dias ? d.dias(b) - d.dias(a) : 0) || b.sol - a.sol || b.id - a.id);
    d.lista = d.lista.slice().sort(orden);
    // Solo los proyectos que explican el indicador: en los conteos, los que tienen esas agendas;
    // en los porcentajes, los que están bajo el 100%. Los promedios se forman con todos.
    const todas = porProyecto(d), pct100 = d.tipo === 'razon' || d.tipo === 'meta';
    V.unico = todas.length === 1; // un solo proyecto: el resumen sobra, se muestran sus agendas
    Object.assign(V, { d, base: todas.length, filas: pct100 && !V.unico ? todas.filter(f => f.baja) : todas, proy: V.unico ? todas[0].p.id : '', q: '', pag: 1, col: '', asc: true, vuelta: null });
    V.vista = V.unico ? 'agendas' : 'proyectos';
    const filtros = [st.proyecto && PROY[st.proyecto].codigo, st.region, st.zona, st.tipo && (tipoLabel[st.tipo] || st.tipo)].filter(Boolean);
    $('#det-titulo').textContent = d.titulo;
    $('#det-ctx').textContent = [d.periodo || `Últimos ${st.periodo} días`, ...filtros].join(' · ');
    $('#det-valor').innerHTML = d.valor;
    $('#det-desc').textContent = d.desc;
    $('#det-q').value = '';
    pintarDetalle();
    if (!dlg.open) dlg.showModal();
  }

  function pintarDetalle() {
    const { d, vista } = V, proyectos = vista === 'proyectos', q = sinTilde(V.q.trim());
    const halla = (...t) => !q || sinTilde(t.join(' ')).includes(q);
    $('#det-q').placeholder = proyectos ? 'Buscar por código o cliente' : 'Buscar por agenda, acceso o comuna';
    $('#det-volver').hidden = proyectos || V.unico;
    $('#det-unico').hidden = proyectos;
    $('#det-unico').innerHTML = proyectos ? '' : celdaProyecto(PROY[V.proy]);

    const valorProy = f => V.col === 'codigo' ? f.p.codigo : V.col === 'tipo' ? (tipoLabel[f.p.tipo] || f.p.tipo) : aNumero(f.celdas[+V.col]);
    const valorAg = a => V.col === 'id' ? a.id : V.col === 'acceso' ? a.acceso : (CLAVE_ORDEN[V.col] || COLS[V.col][1])(a, d);
    const todos = proyectos ? ordenar(V.filas.filter(f => halla(f.p.codigo, f.p.razonSocial)), valorProy)
      : ordenar(d.lista.filter(a => a.proyectoId === V.proy && halla(a.id, a.acceso, a.comuna, a.zona, a.causa || '')), valorAg);
    const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
    V.pag = Math.min(Math.max(1, V.pag), paginas);
    const desde = (V.pag - 1) * POR_PAGINA, pagina = todos.slice(desde, desde + POR_PAGINA);

    const tho = (t, col, cls) => {
      const activa = V.col === String(col);
      return `<th scope="col"${cls ? ` class="${cls}"` : ''}${activa ? ` aria-sort="${V.asc ? 'ascending' : 'descending'}"` : ''}><button type="button" class="cm-orden${activa ? ' is-activa' : ''}" data-col="${col}">${t}${icon(activa && V.asc ? 'chevron-up' : 'chevron-down')}</button></th>`;
    };
    let cab, cuerpo;
    if (proyectos) {
      cab = tho('Proyecto', 'codigo', 'cm-det__proy') + tho('Tipo de trabajo', 'tipo') + cabProyecto(d).map((t, i) => tho(t, i, 'is-num')).join('');
      cuerpo = pagina.map(f => {
        const hay = f.as.length > 0;
        const nums = f.celdas.map((v, i) => `<td class="is-num${i === f.celdas.length - 1 ? ' is-clave' : ''}">${v}</td>`).join('');
        const cod = hay ? `<span class="cell-2"><button type="button" class="cm-det__link cell-id" aria-label="Ver las agendas de ${esc(f.p.codigo)}">${esc(f.p.codigo)}</button><span class="meta">${esc(f.p.razonSocial)}</span></span>` : celdaProyecto(f.p);
        return `<tr${hay ? ` class="row" data-proy="${f.p.id}"` : ''}><td>${cod}</td><td>${esc(tipoLabel[f.p.tipo] || f.p.tipo)}</td>${nums}</tr>`;
      });
    } else {
      const cols = d.cols.map(k => COLS[k]);
      const celda = (a, [, f, c]) => {
        const v = f(a, d);
        if (c === 'html') return `<td>${v}</td>`;
        return c === 'texto' ? `<td class="cm-det__causa">${esc(v)}</td>` : `<td${c === 'num' ? ' class="is-num"' : ''}>${esc(v)}</td>`;
      };
      cab = tho('Agenda', 'id', 'cm-det__id') + tho('Acceso', 'acceso')
        + cols.map(([t, , c], i) => tho(t, d.cols[i], c === 'num' ? 'is-num' : c === 'texto' ? 'cm-det__texto' : c === 'html' ? 'cm-det__estado' : '')).join('');
      cuerpo = pagina.map(a => `<tr><td class="cell-id">${a.id}</td><td><span class="cell-2"><span>@${esc(a.acceso)}</span><span class="meta">${esc(a.comuna)}</span></span></td>${cols.map(k => celda(a, k)).join('')}</tr>`);
    }
    $('#det-tabla').innerHTML = pagina.length
      ? `<table class="table cm-det__tabla"><caption class="sr-only">${esc(d.titulo)}: ${proyectos ? 'proyectos' : 'agendas'}</caption><thead><tr>${cab}</tr></thead><tbody>${cuerpo.join('')}</tbody></table>`
      : `<p class="cm-vacio">${q ? `Sin resultados para “${esc(V.q.trim())}”` : proyectos && V.base ? 'Todos los proyectos están al 100%' : 'No hay agendas en este indicador'}</p>`;
    $('#det-tabla').scrollTop = 0;
    $('#det-pie').textContent = todos.length
      ? `${fmtN(desde + 1)}–${fmtN(desde + pagina.length)} de ${fmtN(todos.length)} ${proyectos ? plural(todos.length, 'proyecto', 'proyectos') : plural(todos.length, 'agenda', 'agendas')}` : '';
    $('#det-ant').disabled = V.pag === 1; $('#det-sig').disabled = V.pag === paginas;
    $('#det-pager').hidden = paginas === 1;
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
    const fila = e.target.closest('tr[data-proy]');
    if (!fila) return;
    V.vuelta = { q: V.q, pag: V.pag, col: V.col, asc: V.asc }; // para volver a la lista tal como estaba
    Object.assign(V, { vista: 'agendas', proy: fila.dataset.proy, q: '', pag: 1, col: '', asc: true });
    $('#det-q').value = '';
    pintarDetalle();
    $('#det-volver').focus();
  });
  $('#det-volver').addEventListener('click', () => {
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
     9. Filtros y render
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
  llenar('#f-proyecto', PROYECTOS.map(p => [p.id, p.codigo]));
  llenar('#f-region', [...new Set(ACC.map(a => a.region))].sort((a, b) => ROMANOS[a.split(' ')[0]] - ROMANOS[b.split(' ')[0]]).map(r => [r, r]));
  llenar('#f-zona', [...new Set(ACC.map(a => a.zona))].sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5))).map(z => [z, z]));
  llenar('#f-tipo', [...new Set(PROYECTOS.map(p => p.tipo))].map(t => [t, tipoLabel[t] || t]));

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

  function render() {
    const c = calcular();
    $('#cm-limpiar').hidden = ![st.proyecto, st.region, st.zona, st.tipo].some(Boolean);
    FILTROS.forEach(k => {
      $('#f-' + k).closest('.cm-chip').classList.toggle('is-activo', !!st[k]);
      $(`[data-quitar="${k}"]`).hidden = !st[k];
    });
    $('#cm-rango').innerHTML = `${icon('calendar-range')}${fmtF(restarDias(HOY, st.periodo - 1))} al ${fmtF(HOY)}`;
    $('#cm-anuncio').textContent = `${fmtN(c.gestion.total)} solicitudes en los últimos ${st.periodo} días`;
    renderAviso(c);
    renderAuto(c); renderGestion(c); renderTiempos(c); renderHero(c);
    gEvolucion(c); gPlan(c); gCausas(c); gDimension(c);
  }

  const form = $('#cm-filtros');
  form.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'periodo') st.periodo = +t.value;
    else if (['proyecto', 'region', 'zona', 'tipo'].includes(t.name)) st[t.name] = t.value;
    else return;
    LISTAS.dim.pag = LISTAS.causas.pag = 1;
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
    LISTAS.dim.pag = LISTAS.causas.pag = 1;
    render();
    form.elements[k].focus();
  });
  // La barra de filtros queda fija; la sombra aparece solo cuando hay contenido debajo
  $('#main').addEventListener('scroll', e => form.classList.toggle('is-fija', e.target.scrollTop > 16), { passive: true });
  $('#cm-limpiar').addEventListener('click', () => {
    ['proyecto', 'region', 'zona', 'tipo'].forEach(k => { st[k] = ''; form.elements[k].value = ''; });
    LISTAS.dim.pag = LISTAS.causas.pag = 1;
    render();
    form.elements.proyecto.focus();
  });
  $$('input[name="gran"]').forEach(i => i.addEventListener('change', () => { st.gran = i.value; gEvolucion(calcular()); }));
  $$('input[name="granPlan"]').forEach(i => i.addEventListener('change', () => { st.granPlan = i.value; gPlan(calcular()); }));
  $$('input[name="dim"]').forEach(i => i.addEventListener('change', () => {
    st.dim = i.value; LISTAS.dim.q = ''; LISTAS.dim.pag = 1; $('#q-dim').value = '';
    gDimension(calcular());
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
     10. Sidebar y rol (mismo comportamiento y memoria que la Agenda de red)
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
    AG, HAB, H, calcular, st, hoyHabil, abrirDetalle,
    regenerar(params, ultima) {
      generar(Object.assign({}, BASE, params));
      ULTIMA = ultima || ULTIMA_REAL;
      LISTAS.dim.pag = LISTAS.causas.pag = 1;
      render();
    }
  };
})();
