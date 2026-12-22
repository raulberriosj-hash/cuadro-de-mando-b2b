# Cuadro de mando B2B · Agenda de red

Prototipo del cuadro de mando de la Agenda de red (NEXO B2B, Inelcom Chile), con el sistema de diseño Inelcom y gráficos en Highcharts.

## Cómo verlo

Abre `cuadro-de-mando.html` en el navegador. Necesita conexión a internet para cargar Highcharts (jsDelivr) y la tipografía Inter (Google Fonts).

## Qué muestra

1. **Control de automatización:** éxito de la sincronización con Tigo, sincronizadas, pendientes, errores de carga y última actualización.
2. **Gestión de agendas:** solicitudes por estado, tiempo de gestión (solicitud → agendamiento → ejecución) y planificadas, ejecutadas y adicionadas.
3. **Cumplimiento:** volumen de compromiso, agenda específica y adiciones ejecutadas; SLA de 2 y 4 días hábiles con agendas vencidas y próximas a vencer; y evolución diaria, semanal o mensual del volumen y la agenda específica. Los porcentajes de cumplimiento tienen un tope de 100 %.
4. **Dónde y por qué se incumple:** cumplimiento por proyecto (por código CHI-), región, zona o tipo de trabajo, y causas de incumplimiento. Ambas listas tienen buscador y paginación de 10 elementos.

Los filtros de período, proyecto, región, zona y tipo de trabajo recalculan el tablero; la evolución del cumplimiento mantiene su propio rango de fechas. Los indicadores principales muestran el cambio frente al período anterior.

Al presionar un indicador se abre un detalle con sus proyectos y, al elegir uno, sus agendas. En los indicadores de porcentaje solo aparecen los proyectos que están bajo el 100 %.

La meta de SLA de 95 % es un supuesto del prototipo (`META_SLA` en `js/cuadro.js`), por confirmar con negocio.

## Datos

Todos los datos son simulados: se generan con una semilla fija en `js/cuadro.js` a partir de los catálogos de `js/data.js`, con fechas relativas a hoy. A los 9 proyectos de la maqueta se suman proyectos ficticios con el mismo formato de código, hasta completar 60.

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
