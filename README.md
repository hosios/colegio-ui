# colegio-ui

Biblioteca compartida de estilos y funciones para los widgets personalizados de Grist del Colegio. Ofrece una barra superior común (filtros, zoom, escala de grises, tema claro u oscuro, acciones e impresión), la paleta azul marino y los componentes de tablas, grupos, insignias, mensajes y fotos.

Este repositorio es público. No incluya datos de estudiantes, tokens ni direcciones internas: cada widget entrega esa configuración por su cuenta.

## Incluir la biblioteca en un widget

```html
<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/hosios/colegio-ui@1/colegio-ui.css">
<script src="https://cdn.jsdelivr.net/gh/hosios/colegio-ui@1/colegio-ui.js"></script>
```

Con `@1`, el widget recibe automáticamente todas las versiones 1.x. Una versión 2.0.0 solo se aplica cuando el widget cambia a `@2`.

### Verificar que la biblioteca cargó

Coloque estas líneas al comienzo del JavaScript del widget. Indique en `requiere` la versión mínima que usa el widget:

```js
if (!window.ColegioUI) {
  document.body.insertAdjacentHTML("afterbegin",
    '<p style="margin:12px;padding:10px 14px;border:1px solid #b3261e;color:#b3261e;background:#fbe9e7">' +
    'No se pudo cargar la biblioteca colegio-ui.js. Revise la dirección del script en el HTML.</p>');
  throw new Error("colegio-ui.js no se cargó");
}
ColegioUI.requiere("1.3");   // versión 1.x, al menos 1.3
```

`requiere` muestra un aviso en pantalla y detiene el widget si la versión cargada no es compatible.

## Iniciar la barra superior

```js
const ui = ColegioUI.iniciar({
  clave: "notasUno",          // prefijo único para recordar preferencias
  contenedor: "#app",         // elemento con el contenido del widget
  acento: "#214478",          // opcional; azul marino por defecto
  zoom: { anchoBase: 1000 },  // ancho de diseño en px; false para ocultar el zoom
  zoomEnContenedor: true,     // false si el widget aplica .cu-zoom a sus propios elementos
  gris: true,                 // casilla «Escala de grises»; o { etiqueta: "Borrador", alCambiar(activo) {} }
  tema: true,                 // botón ☀/☾ (tema claro u oscuro); o { alCambiar(tema) {} }
  impresion: { tamano: "letter", orientacion: "portrait", margen: "12mm 12mm 14mm" },
  filtros: [ /* ver abajo */ ],
  acciones: [ { id: "curso", texto: "Imprimir curso", alHacerClic: imprimirCurso } ],
  imprimir: true              // o { texto: "Imprimir", alHacerClic: fn }, o false
});
```

`iniciar` devuelve un objeto con `filtros`, `acciones`, `zoom`, `gris`, `tema`, `botonImprimir`, `zonaFiltros` (para insertar controles especiales), `pagina(opciones)` y `mostrarBarra(visible)`.

### Zoom

El zoom es automático por defecto: adapta el contenido al ancho del panel según `anchoBase`. A− y A+ lo ajustan a mano y «Ajustar» vuelve al modo automático. La impresión siempre usa 100 %. Opciones: `anchoBase` (número o función), `auto`, `min`, `max`, `minAuto`, `maxAuto`, `paso`.

### Escala de grises

La casilla agrega la clase `cu-gris` al elemento `<html>`. El contenedor se muestra e imprime en grises, y el CSS del widget puede reaccionar a esa clase (por ejemplo, `.cu-gris .firma { display: block; }`).

### Tema claro u oscuro

Con `tema: true`, la barra muestra un botón ☾ (pasar al tema oscuro) o ☀ (volver al claro).

- La elección es de cada usuario y vale para **todos los widgets que tienen tema**: se guarda con una clave común (`colegio-ui.tema`), no con la `clave` del widget. Si hay otro widget abierto en la misma página, cambia también.
- Sin una elección guardada, el widget sigue el tema del sistema operativo o del navegador.
- La biblioteca pone `data-tema="oscuro"` o `data-tema="claro"` en `<html>`. Los componentes `cu-` usan las variables de color, así que cambian solos. Los colores propios del widget se ajustan con ese selector:

```css
html[data-tema="oscuro"] .tarjeta { background: #1b2635; }
```

- La impresión siempre sale en el tema claro.
- `ui.tema.valor` devuelve `"claro"` u `"oscuro"`, y `ui.tema.fijar("oscuro")` lo cambia desde el código. `alCambiar(tema)` avisa cada cambio.
- Los widgets sin `tema: true` siguen siempre en el tema claro. Active la opción solo en los widgets cuyo CSS propio ya tenga la versión oscura.

## Filtros

Todos los filtros aceptan `id`, `etiqueta`, `valor` (inicial), `recordar` (guarda la última elección), `oculto` y `alCambiar(valor)`.

| Tipo | Opciones propias | Métodos |
|---|---|---|
| `select` | `opciones` (lista de textos o `{ valor, texto }`), `todos` (texto de la opción vacía) | `opciones(lista, todos)` |
| `busqueda` | `marcador`, `espera` (ms) | |
| `check` | | |
| `segmentado` | `opciones` | `opciones(lista)`, `ocultarOpcion(valor, ocultar)` |
| `personalizado` | `elemento` (nodo o HTML) | |

Cada filtro expone `valor` (lectura y escritura), `fijar(valor, { avisar })`, `mostrar(visible)` y `elemento`.

- Asignar `valor` cambia el filtro sin llamar a `alCambiar`. Si el filtro tiene `recordar: true`, también guarda la preferencia.
- `fijar(valor)` cambia el filtro, guarda la preferencia y llama a `alCambiar`. Con `{ avisar: false }`, no llama a `alCambiar`.
- `ocultarOpcion(valor, ocultar, { avisar })` del filtro segmentado: si oculta la opción activa, pasa a la primera opción visible, la guarda y llama a `alCambiar` (salvo `{ avisar: false }`).

```js
ui.filtros.curso.opciones(["6.º grado", "7.º grado"]);
ui.filtros.vista.ocultarOpcion("docente", !mapeo.Docente);
ui.filtros.vista.fijar("materia");          // por ejemplo, al hacer clic en un encabezado
ui.filtros.sinPadres.mostrar(!!mapeo.TipoCarga);
```

## Panel de búsqueda

`ColegioUI.panelBusqueda()` crea una lista lateral con buscador, letras A–Z y miniaturas. Sirve para estudiantes, tutores o cualquier lista de registros.

- El buscador ignora acentos y mayúsculas, acepta cédulas con o sin puntos y combina palabras («penner 8»). Enter abre el primer resultado y Escape vacía la búsqueda.
- Las letras sin registros aparecen deshabilitadas; «•» muestra todos.
- En el teléfono (menos de 700 px), la lista ocupa la pantalla hasta elegir un registro, y el botón «☰ Lista» vuelve a ella.
- El panel nunca se imprime, y el zoom automático descuenta su ancho.

HTML del widget:

```html
<div class="cu-con-panel">
  <aside id="panel"></aside>
  <main id="app" class="cu-pagina"> … contenido … </main>
</div>
```

JavaScript:

```js
const panel = ColegioUI.panelBusqueda({
  contenedor: "#panel",
  barra: ui,                                   // objeto de iniciar(): el botón «☰ Lista» va a la barra
  titulo: "Estudiantes",
  marcador: "Nombre, cédula o curso",
  unidad: ["estudiante", "estudiantes"],
  nombre: r => r.Nombre,                       // texto principal, orden alfabético e inicial
  detalle: r => r.Curso,                       // segunda línea (opcional)
  foto: r => ColegioUI.util.foto(FOTOS, r.MoodleID),   // miniatura (opcional)
  buscarEn: r => [r.Nombre, r.Llamado, r.Cedula, r.Curso, r.Email],
  alSeleccionar: registro => dibujarFicha(registro)
});

grist.onRecords(registros => panel.datos(registros));
grist.onRecord(r => r && panel.seleccionar(r.id, { moverCursor: false }));
```

Opciones de la versión 1.3:

- `flechas: true`: las flechas ↑ y ↓ eligen el registro anterior o siguiente de la lista visible, también desde el buscador. En otros campos de texto o listas, las flechas conservan su función normal.
- `grupo: r => r.Curso`: agrupa la lista bajo encabezados (por ejemplo, por curso). `ordenGrupo: r => r.OrdenCurso` ordena los grupos; sin esa opción, se ordenan alfabéticamente.
- `claseFila: r => r.Activo ? "" : "cu-inactivo"`: agrega una clase a la fila. `cu-inactivo` ya viene con estilo (nombre y foto atenuados).

Otras opciones: `letras` (false para ocultarlas), `vacio` (texto sin resultados), `moverCursor` (true por defecto: mueve el cursor de Grist al elegir), `anchoTelefono` y `textoBoton`.

El panel devuelve `datos(lista)`, `seleccionar(id, { avisar, moverCursor })`, `seleccionado` (id), `registro`, `registros`, `limpiar()` y `verLista(sí/no)`. Al recibir datos nuevos, `datos()` conserva la selección y vuelve a llamar a `alSeleccionar` con el registro actualizado.

Para que otro widget de la página siga la selección («Seleccionar por»), declare `allowSelectBy: true` en `grist.ready`.

## Utilidades (`ColegioUI.util`)

| Función | Uso |
|---|---|
| `esc(texto)` | Escapa texto para HTML |
| `coll`, `comparar(a, b)` | Orden alfabético en español con números naturales |
| `texto(v)`, `vacio(v)`, `numOrden(v)` | Lectura de valores de Grist |
| `idRef(v)`, `sinRef(v)` | Id de una referencia en cualquier formato; `sinRef` indica si está vacía (0, nula, vacía o lista sin elementos). Un texto que no es un id, como la columna a mostrar, cuenta como referencia con valor |
| `filas(datos)`, `leerTabla(nombre)` | Datos por columnas → lista de filas |
| `fecha(v)`, `cedula(v)`, `numero(v, decimales)` | Formatos locales (`fecha` usa UTC: sirve para fechas guardadas, como nacimientos) |
| `hoy(opciones)` | Fecha de hoy en la hora local: «19/11/2026», o «19 de noviembre de 2026» con `{ day: "numeric", month: "long", year: "numeric" }` |
| `foto(fuente, nombre)`, `htmlFoto(fuente, nombre, tamaño, alt)`, `FOTO_VACIA` | Fotos de Nextcloud con reemplazo |
| `celdaNota(v, resaltar, tipo)` | Nota con insignia (por defecto, resalta el 1) |
| `plural(n, singular, plural)` | «3 estudiantes» |
| `retrasar(fn, ms)` | Espera a que el usuario deje de escribir |
| `normalizar(texto)` | Minúsculas, sin acentos y sin puntos entre dígitos, para comparar búsquedas |
| `cursoCorto(nombre)` | Nombre corto de un curso: «Séptimos», «7°A» o «7° Grado» → «7° grado»; «Primeros» o «1°CB» → «1° curso» |

`fuente` es `{ base, token, extension, ancho, alto }` y la define cada widget.

Otras funciones: `ColegioUI.cargando(titulo, detalle)` devuelve una función que cierra la pantalla de carga, y `ColegioUI.mensaje(elemento, texto, "alerta")` muestra u oculta un mensaje.

## Clases CSS

| Clase | Uso |
|---|---|
| `cu-pagina` | Márgenes estándar del contenido |
| `cu-titulo`, `cu-subtitulo` | Encabezado |
| `cu-resumen` (con `cu-alerta`) | Cifras destacadas |
| `cu-grupo` | Sección con título de borde izquierdo |
| `cu-tabla`, `cu-num`, `cu-nota`, `cu-centro`, `cu-fuerte`, `cu-inicio`, `cu-orden` | Tablas |
| `cu-insignia` (`--alerta`, `--exito`, `--acento`) | Valores destacados |
| `cu-vacio`, `cu-detalle` (`--alerta`) | Textos secundarios |
| `cu-mensaje` (`--alerta`) | Mensajes y avisos |
| `cu-foto` (`--chica`, `--mediana`, `--grande`) | Fotos |
| `cu-boton` (`--primario`, `--activo`), `cu-select`, `cu-check` | Controles fuera de la barra |
| `cu-con-panel`, `cu-panel` | Diseño con panel de búsqueda lateral |
| `cu-panel-grupo`, `cu-inactivo` | Encabezado de grupo y fila atenuada del panel |
| `cu-tema` | Botón ☀/☾ de la barra |
| `cu-zoom`, `cu-no-imprimir` | Zoom de pantalla y elementos que no se imprimen |

Variables principales: `--cu-tinta`, `--cu-suave`, `--cu-linea`, `--cu-banda`, `--cu-marino`, `--cu-marino-claro`, `--cu-acento`, `--cu-alerta`, `--cu-exito` y `--cu-fuente`.

## Historial

- **1.3.1**: corrige la publicación de la 1.3.0, en la que colegio-ui.css había quedado con el contenido del README. Sin cambios de funciones.
- **1.3.0**: tema claro u oscuro con el botón ☀/☾ (`tema: true`, elección común a todos los widgets e impresión siempre clara); en `panelBusqueda`, `flechas`, `grupo`, `ordenGrupo` y `claseFila`; `util.cursoCorto()`.
- **1.2.0**: `ColegioUI.panelBusqueda()` (lista lateral con buscador, letras A–Z y modo teléfono) y `util.normalizar()`.
- **1.1.1**: `sinRef` reconoce la columna a mostrar (texto) como referencia con valor y acepta listas de referencias.
- **1.1.0**: `fijar()` en los filtros; el setter `valor` guarda la preferencia; `ocultarOpcion` avisa el cambio; `util.hoy()`, `util.sinRef()` y `ColegioUI.requiere()`.
- **1.0.0**: versión inicial.

## Versiones

Use `v1.0.1` para correcciones, `v1.1.0` para funciones nuevas compatibles y `v2.0.0` para cambios que obligan a modificar widgets. Después de publicar una versión, jsDelivr puede tardar algunas horas en actualizar `@1`; para aplicarla de inmediato, abra la misma dirección con `purge.jsdelivr.net` en lugar de `cdn.jsdelivr.net`.
