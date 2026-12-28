/* ==========================================================================
   SIMULADOR DE ESTADOS · Cuadro de mando (TEMPORAL)
   Muestra el tablero en distintos escenarios regenerando el histórico simulado
   con otros parámetros. No toca datos reales.
   Para quitarlo: borrar este archivo y su <script> en cuadro-de-mando.html.
   También se puede abrir un escenario directo con ?escenario=critico (u otro id).
   ========================================================================== */
(function () {
  'use strict';
  const cm = window.__cuadro;
  if (!cm || !cm.regenerar) return;

  const ESCENARIOS = [
    { id: 'actual', nombre: 'Datos actuales', hint: 'El histórico simulado de siempre', p: {} },
    { id: 'optimo', nombre: 'Operación óptima', hint: 'Casi todo a tiempo y la integración al día',
      p: { mAtraso: .1, cancel: .008, susp: .01, reag: .015, syncErr: .002, syncErrHoy: .01, syncPend: .12, fuera: 0 } },
    { id: 'riesgo', nombre: 'En riesgo', hint: 'El cumplimiento viene bajando',
      p: { mAtraso: 1.4, atraso: .1, deriva: .14, reag: .115, syncErr: .05, syncPend: .55 } },
    { id: 'critico', nombre: 'Crítico', hint: 'Muchas vencidas, atrasos y errores de carga',
      p: { mAtraso: 2, atraso: .26, deriva: .3, cancel: .05, susp: .07, reag: .13, syncErr: .13, syncErrHoy: .3, syncPend: .75, fuera: .1 } },
    { id: 'integracion', nombre: 'Integración con fallas', hint: 'Operación normal, pero el Centro de operaciones no sincroniza bien',
      p: { syncErr: .16, syncErrHoy: .45, syncPend: .9 }, ultima: '07:40' },
    { id: 'adicionales', nombre: 'Compromiso cubierto con adicionales', hint: 'Lo que falta cada día se completa con agendas agregadas el mismo día',
      p: { vol: .75, relleno: 1 } },
    { id: 'demanda', nombre: 'Alta demanda', hint: 'El doble de solicitudes por día',
      p: { vol: 2.1, atraso: .04, reag: .1 } },
    { id: 'vacio', nombre: 'Sin datos', hint: 'Período sin solicitudes', p: { vacio: true } }
  ];

  // Con el archivo de datos reales, el tablero parte con ellos y el histórico simulado queda como un escenario más
  if (cm.reales) {
    ESCENARIOS[0] = { id: 'actual', nombre: 'Datos reales', hint: 'Agenda SSPP al ' + cm.reales.split('-').reverse().join('-'), p: { real: true } };
    ESCENARIOS.splice(1, 0, { id: 'simulado', nombre: 'Datos simulados', hint: 'Histórico ficticio, con todos los indicadores', p: {} });
  }

  /* --- Estilos del panel (con los tokens del design system) --- */
  const estilo = document.createElement('style');
  estilo.textContent = `
    .cm-page { padding-bottom: 88px; } /* el botón flotante no tapa el final de la página */
    .sim { position: fixed; right: var(--space-6); bottom: var(--space-6); z-index: 50; display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-2); font-family: var(--font-sans); }
    .sim__boton { display: inline-flex; align-items: center; gap: var(--space-2); height: 40px; padding: 0 var(--space-4); border: 1px solid var(--blue-support-700);
      border-radius: var(--radius-pill); background: var(--blue-support-900); color: var(--text-inverse); font: inherit; font-size: var(--font-size-xs);
      font-weight: var(--font-weight-semibold); box-shadow: var(--shadow); cursor: pointer; }
    .sim__boton:hover { background: var(--blue-support-700); }
    .sim__boton:focus-visible { outline: 3px solid var(--border-focus); outline-offset: 2px; }
    .sim__boton .ic { width: 16px; height: 16px; }
    .sim__boton b { padding: 2px var(--space-2); border-radius: var(--radius-pill); background: var(--warning-200); color: var(--warning-900); }
    .sim__panel { width: 300px; max-height: calc(100vh - 96px); overflow-y: auto; padding: var(--space-4); border: 1px solid var(--border-strong); border-radius: var(--radius-lg);
      background: var(--background-primary); box-shadow: 0 12px 32px rgb(6 27 55 / .18); }
    .sim__panel[hidden] { display: none; }
    .sim__cab { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-3); }
    .sim__titulo { font-size: var(--font-size-sm); font-weight: var(--font-weight-bold); color: var(--text-primary); }
    .sim__tag { padding: 2px var(--space-2); border-radius: var(--radius-pill); background: var(--warning-100); color: var(--warning-800);
      font-size: 11px; font-weight: var(--font-weight-semibold); }
    .sim__cerrar { display: grid; place-items: center; width: 28px; height: 28px; margin-left: auto; padding: 0; border: 0; border-radius: var(--radius-md);
      background: transparent; color: var(--icon-secondary); cursor: pointer; }
    .sim__cerrar:hover { background: var(--background-secondary); color: var(--text-primary); }
    .sim__cerrar .ic { width: 16px; height: 16px; }
    .sim fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
    .sim__op { position: relative; display: block; }
    .sim__op input { position: absolute; opacity: 0; pointer-events: none; }
    .sim__op span { display: flex; flex-direction: column; gap: 2px; padding: var(--space-2) var(--space-3) var(--space-2) var(--space-8);
      border-radius: var(--radius-md); font-size: var(--font-size-xs); color: var(--text-tertiary); cursor: pointer; position: relative; }
    .sim__op span::before { content: ''; position: absolute; left: var(--space-3); top: 11px; width: 12px; height: 12px; border-radius: 50%;
      border: 2px solid var(--border-strong); background: var(--background-primary); }
    .sim__op strong { font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); color: var(--text-primary); }
    .sim__op:hover span { background: var(--background-secondary); }
    .sim__op input:checked + span { background: var(--background-brand-subtle); }
    .sim__op input:checked + span::before { border: 4px solid var(--interactive-primary); }
    .sim__op input:focus-visible + span { outline: 3px solid var(--border-focus); outline-offset: -1px; }
    .sim__grupo { margin: 0 0 var(--space-1); padding-left: var(--space-3); font-size: 11px; font-weight: var(--font-weight-semibold);
      letter-spacing: .04em; text-transform: uppercase; color: var(--text-tertiary); }
    .sim__nota { margin: var(--space-3) 0 0; font-size: 11px; line-height: 1.4; color: var(--text-tertiary); }
  `;
  document.head.appendChild(estilo);

  /* --- Panel --- */
  const ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const raiz = document.createElement('div');
  raiz.className = 'sim';
  raiz.innerHTML = `
    <section class="sim__panel" id="sim-panel" aria-labelledby="sim-titulo" hidden>
      <div class="sim__cab">
        <h2 class="sim__titulo" id="sim-titulo">Simulador de estados</h2>
        <span class="sim__tag">Temporal</span>
        <button type="button" class="sim__cerrar" id="sim-cerrar" aria-label="Cerrar simulador">${ic('x')}</button>
      </div>
      <fieldset>
        <legend class="sim__grupo">Escenario</legend>
        ${ESCENARIOS.map(e => `<label class="sim__op"><input type="radio" name="sim-escenario" value="${e.id}"><span><strong>${e.nombre}</strong>${e.hint}</span></label>`).join('')}
      </fieldset>
      <p class="sim__nota">Solo cambia los datos simulados de esta pantalla; los filtros siguen funcionando.</p>
    </section>
    <button type="button" class="sim__boton" id="sim-boton" aria-expanded="false" aria-controls="sim-panel">${ic('activity')}<span id="sim-etiqueta">Simular estado</span></button>`;
  document.body.appendChild(raiz);

  const panel = raiz.querySelector('#sim-panel'), boton = raiz.querySelector('#sim-boton');
  const abrir = si => {
    panel.hidden = !si; boton.setAttribute('aria-expanded', String(si));
    if (si) (panel.querySelector('input:checked') || panel.querySelector('input')).focus();
  };

  function aplicar(id, actualizarUrl) {
    const e = ESCENARIOS.find(x => x.id === id) || ESCENARIOS[0];
    panel.querySelector(`input[name="sim-escenario"][value="${e.id}"]`).checked = true;
    cm.regenerar(e.p, e.ultima);
    raiz.querySelector('#sim-etiqueta').innerHTML = e.id !== 'actual' ? `Simulando <b>${e.nombre}</b>` : 'Simular estado';
    if (actualizarUrl) {
      const u = new URL(location.href);
      if (e.id === 'actual') u.searchParams.delete('escenario'); else u.searchParams.set('escenario', e.id);
      history.replaceState(null, '', u);
    }
  }

  boton.addEventListener('click', () => abrir(panel.hidden));
  raiz.querySelector('#sim-cerrar').addEventListener('click', () => { abrir(false); boton.focus(); });
  panel.addEventListener('change', ev => {
    if (ev.target.name === 'sim-escenario') aplicar(ev.target.value, true);
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !panel.hidden) { abrir(false); boton.focus(); } });

  const inicial = new URLSearchParams(location.search).get('escenario') || 'actual';
  if (inicial !== 'actual') aplicar(inicial, false);
  else panel.querySelector('input[value="actual"]').checked = true;
})();
