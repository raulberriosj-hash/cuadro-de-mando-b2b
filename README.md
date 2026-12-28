# Cuadro de mando B2B · Agenda de red

Prototipo del cuadro de mando de la Agenda de red (NEXO B2B, Inelcom Chile), con el sistema de diseño Inelcom y gráficos en Highcharts.

## Cómo verlo

Abre `cuadro-de-mando.html` en el navegador. Necesita conexión a internet para cargar Highcharts (jsDelivr) y la tipografía Inter (Google Fonts).

## Qué muestra

La barra superior lleva a cada sección y marca en cuál se está.

1. **Control de automatización:** éxito de la sincronización con el Centro de operaciones, sincronizadas, pendientes, errores de carga y última actualización.
2. **Arrastre de agendas:** accesos arrastrados al inicio de cada día y cuánto cambian de un día a otro, junto a las agendas nuevas, las de continuidad o retoma y las habilitaciones.
3. **Gestión de agendas:** solicitudes por estado, tiempo de gestión (solicitud → agendamiento → ejecución) y planificadas, ejecutadas y adicionadas.
4. **Cumplimiento:** volumen de compromiso, agenda específica y adiciones ejecutadas; SLA de 2 y 4 días hábiles con agendas vencidas y próximas a vencer; evolución diaria, semanal o mensual; cumplimiento por proyecto, región, zona o tipo de trabajo, y proyectos sin cumplir por responsabilidad y causa (las mismas de Nexo GIT). Los porcentajes tienen un tope de 100 %.
5. **Resultados de visitas:** visitas de cada día por rol o por resultado, y resumen de resultados.
6. **Clústeres y accesos:** agendas por clúster (C1 a C8, con alerta si hay agendas en C5 a C8), bandeja de arrastre y ranking de accesos con más visitas, con buscador y exportación.

Los filtros de período, proyecto, región, zona y tipo de trabajo recalculan el tablero; la evolución del cumplimiento mantiene su propio rango, que se elige en su selector. El filtro de proyecto tiene buscador por código o cliente y, al bajar, los filtros aplicados quedan a la vista bajo la barra. Los indicadores principales muestran el cambio frente al período anterior.

Los gráficos con la etiqueta **Nuevo** vienen de Planificación de agendas.

Al presionar un indicador se abre un detalle con sus proyectos y, al elegir uno, sus agendas. En los indicadores de porcentaje solo aparecen los proyectos que están bajo el 100 %. En los gráficos nuevos el detalle abre directo en las agendas, con buscador, filtro por tipo de trabajo y exportación.

Al presionar una agenda se ve su vida: estado, resultado RED y gestión B2B, el recorrido de visitas del acceso y los datos de la visita, el lugar y los responsables.

La meta de SLA de 95 % es un supuesto del prototipo (`META_SLA` en `js/cuadro.js`), por confirmar con negocio.

## Datos

Todos los datos son simulados: se generan con una semilla fija en `js/cuadro.js` a partir de los catálogos de `js/data.js`, con fechas relativas a hoy. A los 9 proyectos de la maqueta se suman proyectos ficticios con el mismo formato de código, hasta completar 277.

## Simulador de estados (temporal)

El botón **Simular estado** (abajo a la derecha) muestra el tablero en otros escenarios: operación óptima, en riesgo, crítico, integración con fallas, compromiso cubierto con adicionales, alta demanda y sin datos. También se puede abrir un escenario directo con `?escenario=critico` (u otro id).

Para quitarlo, borra `js/simulador.js` y su `<script>` en `cuadro-de-mando.html`.

## Estructura

```
cuadro-de-mando.html          Página
css/app.css                   Estilos base de la plataforma (sidebar, tarjetas, botones…)
css/cuadro.css                Estilos del cuadro de mando
inelcom-design-system/        Tokens del sistema de diseño Inelcom
js/data.js                    Catálogos simulados (proyectos, accesos, feriados)
js/cuadro.js                  Indicadores, gráficos, filtros y detalle por proyecto
js/simulador.js               Simulador de estados (temporal)
assets/img/                   Logo e íconos
```

Highcharts se carga desde su CDN; su uso comercial requiere licencia de Highsoft.
