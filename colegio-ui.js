/* ============================================================================
   COLEGIO-UI 1.3.1 — Biblioteca compartida de los widgets de Grist
   ----------------------------------------------------------------------------
   Uso básico:
     const ui = ColegioUI.iniciar({
       clave: "notasUno",              // prefijo para recordar preferencias
       contenedor: "#app",             // contenido del widget
       zoom: { anchoBase: 1000 },      // false para no mostrar el zoom
       gris: true,                     // casilla «Escala de grises»
       tema: true,                     // botón ☀/☾ (tema claro u oscuro)
       impresion: { tamano: "letter", orientacion: "portrait", margen: "12mm" },
       filtros: [ ... ],               // ver README
       acciones: [ ... ],              // botones adicionales
       imprimir: true                  // botón «Imprimir»
     });

   Este archivo no contiene datos ni direcciones del Colegio: cada widget
   entrega su propia configuración (por ejemplo, la carpeta de fotos).
   ============================================================================ */
(function (global) {
  "use strict";

  const VERSION = "1.3.1";

  /* ==========================================================================
     UTILIDADES
     ========================================================================== */
  const util = {};

  /** Escapa texto para insertarlo en HTML. */
  util.esc = t => String(t ?? "").replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /** Comparador alfabético en español, con números naturales (1.º < 2.º < 10.º). */
  util.coll = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
  util.comparar = (a, b) => util.coll.compare(String(a ?? ""), String(b ?? ""));

  /** Convierte cualquier valor de Grist en texto (listas incluidas). */
  util.texto = v => Array.isArray(v)
    ? v.filter(x => x !== "L").join(", ")
    : (v === null || v === undefined ? "" : String(v).trim());

  /** Indica si un valor de Grist está vacío. */
  util.vacio = v => v === null || v === undefined || v === "" ||
    (Array.isArray(v) && v.length <= 1);

  /** Número para ordenar; los valores vacíos van al final. */
  util.numOrden = v => {
    const n = Number(v);
    return (v !== null && v !== "" && isFinite(n)) ? n : Infinity;
  };

  /** Obtiene el id de una referencia: número, ["R", tabla, id], {rowId} o "Tabla[id]". */
  util.idRef = v => {
    if (v === null || v === undefined || v === "") return 0;
    if (typeof v === "number") return v > 0 ? v : 0;
    if (Array.isArray(v)) return (v[0] === "R" || v[0] === "r") ? Number(v[2]) || 0 : 0;
    if (typeof v === "object") return Number(v.rowId ?? v.id) || 0;
    const m = String(v).match(/\[(\d+)\]\s*$/) || String(v).match(/^\s*(\d+)\s*$/);
    return m ? Number(m[1]) : 0;
  };

  /**
   * Indica si una referencia está vacía. Vacías: null, "", 0, "0", "Tabla[0]",
   * ["R", tabla, 0], { rowId: 0 } y listas de referencias sin elementos (["L"]).
   * Un texto que no es un id (por ejemplo, la columna a mostrar «Educación Artística»)
   * cuenta como referencia con valor.
   */
  util.sinRef = v => {
    if (v === null || v === undefined) return true;
    if (Array.isArray(v)) return v[0] === "L" ? v.length <= 1 : util.idRef(v) === 0;
    if (typeof v === "string") {
      const t = v.trim();
      if (t === "") return true;
      if (/^\d+$/.test(t) || /\[\d+\]$/.test(t)) return util.idRef(t) === 0;
      return false;
    }
    return util.idRef(v) === 0;
  };

  /** Convierte datos por columnas (fetchTable) en una lista de filas. */
  util.filas = datos => {
    const claves = Object.keys(datos || {});
    if (!claves.length) return [];
    const total = datos[claves[0]].length;
    const filas = new Array(total);
    for (let i = 0; i < total; i++) {
      const fila = {};
      claves.forEach(k => { fila[k] = datos[k][i]; });
      filas[i] = fila;
    }
    return filas;
  };

  /** Lee una tabla completa como lista de filas (requiere acceso completo). */
  util.leerTabla = async nombre => util.filas(await global.grist.docApi.fetchTable(nombre));

  /** Fecha en formato local: segundos, milisegundos, texto ISO o Date. */
  util.fecha = (valor, opciones) => {
    if (valor === null || valor === undefined || valor === "") return "–";
    let ms = valor;
    if (typeof valor === "string") ms = new Date(valor).getTime();
    else if (typeof valor === "number") ms = valor < 1e12 ? valor * 1000 : valor;
    else if (valor instanceof Date) ms = valor.getTime();
    if (isNaN(ms)) return "–";
    return new Date(ms).toLocaleDateString("es-PY", Object.assign(
      { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }, opciones || {}));
  };

  /**
   * Fecha de hoy en la hora local del equipo (no en UTC).
   * util.hoy() → "19/11/2026"; util.hoy({ day: "numeric", month: "long", year: "numeric" }) → "19 de noviembre de 2026"
   */
  util.hoy = opciones => new Date().toLocaleDateString("es-PY", opciones || undefined);

  /** Número con separador de miles (cédulas: 7.719.076). */
  util.cedula = v => (v === null || v === undefined || v === "" || isNaN(Number(v)))
    ? "–" : Number(v).toLocaleString("de-DE");

  /** Número con decimales fijos en formato local (3,5). */
  util.numero = (v, decimales = 1) => (v === null || v === undefined || v === "" || isNaN(Number(v)))
    ? "–" : Number(v).toLocaleString("es-PY", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

  /** Imagen de reemplazo cuando no hay foto. */
  util.FOTO_VACIA = "data:image/svg+xml;utf8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100">' +
    '<rect width="80" height="100" fill="#f3f6f9"/>' +
    '<circle cx="40" cy="38" r="16" fill="#d7dee6"/>' +
    '<path d="M12 96c2-20 14-30 28-30s26 10 28 30z" fill="#d7dee6"/></svg>');

  /**
   * Dirección de la foto en una carpeta compartida de Nextcloud.
   * fuente = { base: "https://nextcloud.ejemplo", token: "…", extension: "jpg", ancho: 200, alto: 250 }
   */
  util.foto = (fuente, nombre) => {
    if (!fuente || !fuente.base || !fuente.token || util.vacio(nombre)) return util.FOTO_VACIA;
    const ext = fuente.extension || "jpg";
    const ancho = fuente.ancho || 200, alto = fuente.alto || 250;
    return `${String(fuente.base).replace(/\/+$/, "")}/apps/files_sharing/publicpreview/` +
      `${encodeURIComponent(fuente.token)}?file=/${encodeURIComponent(String(nombre).trim())}.${ext}` +
      `&x=${ancho}&y=${alto}&a=true`;
  };

  /** Etiqueta <img> con reemplazo automático si la foto no carga. */
  util.htmlFoto = (fuente, nombre, tamano = "mediana", alt = "Foto") =>
    `<img class="cu-foto cu-foto--${tamano}" src="${util.esc(util.foto(fuente, nombre))}" ` +
    `alt="${util.esc(alt)}" loading="lazy" onerror="this.onerror=null;this.src=ColegioUI.util.FOTO_VACIA">`;

  /** Valor de nota: vacío en gris, valores resaltados con una insignia. */
  util.celdaNota = (v, resaltar = n => Number(n) === 1, tipo = "alerta") => {
    if (util.vacio(v)) return `<span class="cu-vacio">–</span>`;
    const t = util.esc(util.texto(v));
    return resaltar(v) ? `<span class="cu-insignia cu-insignia--${tipo}">${t}</span>` : t;
  };

  /** Plural simple: plural(3, "estudiante") → "3 estudiantes". */
  util.plural = (n, singular, plural) => `${n} ${n === 1 ? singular : (plural || singular + "s")}`;

  /** Retrasa una función hasta que el usuario deja de escribir. */
  util.retrasar = (fn, ms = 200) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  };

  /* ==========================================================================
     PREFERENCIAS (localStorage, con tolerancia a errores)
     ========================================================================== */
  function leerPref(clave, porDefecto) {
    try {
      const v = localStorage.getItem(clave);
      return v === null ? porDefecto : JSON.parse(v);
    } catch (e) { return porDefecto; }
  }
  function guardarPref(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* sin almacenamiento */ }
  }

  /* ==========================================================================
     CREACIÓN DE ELEMENTOS
     ========================================================================== */
  function crear(etiqueta, clase, html) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (html !== undefined) el.innerHTML = html;
    return el;
  }

  function boton(texto, clase, titulo) {
    const b = crear("button", "cu-boton" + (clase ? " " + clase : ""));
    b.type = "button";
    b.textContent = texto;
    if (titulo) b.title = titulo;
    return b;
  }

  function campo(etiqueta) {
    const c = crear("div", "cu-campo");
    if (etiqueta) c.appendChild(crear("span", "cu-etiqueta", util.esc(etiqueta)));
    return c;
  }

  /** Normaliza opciones: ["A", "B"] o [{ valor, texto }]. */
  const normalizar = lista => (lista || []).map(o =>
    (o !== null && typeof o === "object") ? { valor: String(o.valor), texto: o.texto ?? o.valor }
                                          : { valor: String(o), texto: o });

  /* ==========================================================================
     FILTROS
     Cada filtro devuelve un control con:
       .valor              valor actual (lectura y escritura)
       .opciones(lista)    reemplaza las opciones (select y segmentado)
       .mostrar(sí/no)     muestra u oculta el filtro
       .elemento           nodo HTML del filtro
     ========================================================================== */
  function crearFiltro(def, prefijo) {
    const claveMem = def.recordar ? `${prefijo}.filtro.${def.id}` : null;
    const inicial = claveMem ? leerPref(claveMem, def.valor) : def.valor;
    const avisar = v => {
      if (claveMem) guardarPref(claveMem, v);
      if (typeof def.alCambiar === "function") def.alCambiar(v);
    };

    let control;
    switch (def.tipo) {

      case "select": {
        const c = campo(def.etiqueta);
        const sel = crear("select", "cu-select");
        sel.setAttribute("aria-label", def.etiqueta || def.id);
        c.appendChild(sel);
        let actual = inicial ?? "";
        const dibujarOpciones = (lista, todos) => {
          const ops = normalizar(lista);
          const textoTodos = todos !== undefined ? todos : def.todos;
          sel.innerHTML = (textoTodos ? `<option value="">${util.esc(textoTodos)}</option>` : "") +
            ops.map(o => `<option value="${util.esc(o.valor)}">${util.esc(o.texto)}</option>`).join("");
          sel.value = ops.some(o => o.valor === String(actual)) ? String(actual) : (textoTodos ? "" : (ops[0]?.valor ?? ""));
          actual = sel.value;
          return actual;
        };
        dibujarOpciones(def.opciones);
        sel.addEventListener("change", () => { actual = sel.value; avisar(actual); });
        control = {
          elemento: c,
          get valor() { return sel.value; },
          set valor(v) { actual = v ?? ""; sel.value = actual; },
          opciones: dibujarOpciones
        };
        break;
      }

      case "busqueda": {
        const c = campo(def.etiqueta);
        const inp = crear("input", "cu-busqueda");
        inp.type = "search";
        inp.placeholder = def.marcador || "Escriba para buscar";
        inp.setAttribute("aria-label", def.etiqueta || "Buscar");
        inp.value = inicial || "";
        c.appendChild(inp);
        inp.addEventListener("input", util.retrasar(() => avisar(inp.value.trim()), def.espera ?? 200));
        control = {
          elemento: c,
          get valor() { return inp.value.trim(); },
          set valor(v) { inp.value = v ?? ""; }
        };
        break;
      }

      case "check": {
        const lbl = crear("label", "cu-check");
        const inp = crear("input");
        inp.type = "checkbox";
        inp.checked = !!inicial;
        lbl.appendChild(inp);
        lbl.appendChild(document.createTextNode(" " + (def.etiqueta || "")));
        inp.addEventListener("change", () => avisar(inp.checked));
        control = {
          elemento: lbl,
          get valor() { return inp.checked; },
          set valor(v) { inp.checked = !!v; }
        };
        break;
      }

      case "segmentado": {
        const c = campo(def.etiqueta);
        const grupo = crear("div", "cu-segmentado");
        grupo.setAttribute("role", "group");
        grupo.setAttribute("aria-label", def.etiqueta || def.id);
        c.appendChild(grupo);
        let actual = inicial;
        let ocultas = new Set();
        let ops = [];
        const marcar = () => {
          const visibles = [...grupo.children].filter(b => !b.hidden);
          [...grupo.children].forEach(b => {
            const activo = b.dataset.valor === String(actual);
            b.classList.toggle("cu-boton--activo", activo);
            b.setAttribute("aria-pressed", activo ? "true" : "false");
            b.classList.toggle("cu-primero", b === visibles[0]);
            b.classList.toggle("cu-ultimo", b === visibles[visibles.length - 1]);
          });
        };
        const dibujarOpciones = lista => {
          ops = normalizar(lista);
          grupo.innerHTML = "";
          ops.forEach(o => {
            const b = boton(o.texto);
            b.dataset.valor = o.valor;
            b.hidden = ocultas.has(o.valor);
            b.addEventListener("click", () => { actual = o.valor; marcar(); avisar(actual); });
            grupo.appendChild(b);
          });
          if (!ops.some(o => o.valor === String(actual) && !ocultas.has(o.valor))) {
            actual = ops.find(o => !ocultas.has(o.valor))?.valor;
          }
          marcar();
        };
        dibujarOpciones(def.opciones);
        control = {
          elemento: c,
          get valor() { return actual; },
          set valor(v) { actual = String(v); marcar(); },
          opciones: dibujarOpciones,
          /** Oculta o muestra una opción (por ejemplo, «Docente» si no hay columna). */
          ocultarOpcion(valor, ocultar = true, { avisar: conAviso = true } = {}) {
            ocultar ? ocultas.add(String(valor)) : ocultas.delete(String(valor));
            const b = grupo.querySelector(`[data-valor="${CSS.escape(String(valor))}"]`);
            if (b) b.hidden = ocultar;
            const cambia = ocultar && String(actual) === String(valor);
            if (cambia) actual = ops.find(o => !ocultas.has(o.valor))?.valor;
            marcar();
            // Si se ocultó la opción activa, se guarda el nuevo valor y se avisa al widget
            if (cambia) {
              if (claveMem) guardarPref(claveMem, actual);
              if (conAviso && typeof def.alCambiar === "function") def.alCambiar(actual);
            }
          }
        };
        break;
      }

      case "personalizado": {
        const c = campo(def.etiqueta);
        if (typeof def.elemento === "string") c.insertAdjacentHTML("beforeend", def.elemento);
        else if (def.elemento instanceof Node) c.appendChild(def.elemento);
        control = { elemento: c, valor: undefined };
        break;
      }

      default:
        console.warn(`ColegioUI: tipo de filtro desconocido «${def.tipo}».`);
        return null;
    }

    // El valor asignado desde el código también se recuerda (recordar: true)
    const desc = Object.getOwnPropertyDescriptor(control, "valor");
    if (desc && desc.set) {
      Object.defineProperty(control, "valor", {
        enumerable: true, configurable: true,
        get: desc.get,
        set(v) { desc.set.call(control, v); if (claveMem) guardarPref(claveMem, desc.get.call(control)); }
      });
    }

    /** Cambia el valor desde el código, lo guarda y, salvo { avisar: false }, llama a alCambiar. */
    control.fijar = (v, { avisar: conAviso = true } = {}) => {
      control.valor = v;
      if (conAviso && typeof def.alCambiar === "function") def.alCambiar(control.valor);
      return control.valor;
    };

    control.mostrar = (visible = true) => { control.elemento.hidden = !visible; };
    if (def.oculto) control.mostrar(false);
    return control;
  }

  /* ==========================================================================
     ZOOM DE PANTALLA
     - Automático por defecto: adapta el contenido al ancho del panel
     - A− / A+ para ajuste manual; «Ajustar» vuelve al modo automático
     - Se recuerda la última elección; la impresión siempre usa 100 %
     ========================================================================== */
  function crearZoom(cfg, prefijo) {
    const opc = Object.assign({ anchoBase: 1000, auto: true, min: 0.3, max: 2, minAuto: 0.5, maxAuto: 1.5, paso: 0.1 }, cfg);
    const clave = `${prefijo}.zoom`;
    let estado = leerPref(clave, { auto: opc.auto, valor: 1 });
    if (!estado || typeof estado.valor !== "number") estado = { auto: opc.auto, valor: 1 };

    const grupo = crear("div", "cu-zoom-grupo");
    grupo.setAttribute("role", "group");
    grupo.setAttribute("aria-label", "Zoom de pantalla");
    const menos = boton("A−", "", "Reducir");
    const salida = crear("output", "", "100 %");
    const mas = boton("A+", "", "Ampliar");
    const ajustar = boton("Ajustar", "", "Ajustar al ancho del panel");
    grupo.append(menos, salida, mas, ajustar);

    const redondear = v => Math.round(v * 20) / 20;
    const limitar = (v, a, b) => Math.min(b, Math.max(a, v));

    function aplicar() {
      if (estado.auto) {
        const ancho = typeof opc.anchoBase === "function" ? opc.anchoBase() : opc.anchoBase;
        // Si hay un panel lateral visible, el contenido solo dispone del espacio restante
        const panel = document.querySelector(".cu-panel");
        const resta = panel && panel.offsetParent && window.getComputedStyle(panel).position === "sticky"
          ? panel.getBoundingClientRect().width : 0;
        estado.valor = redondear(limitar((window.innerWidth - resta - 10) / ancho, opc.minAuto, opc.maxAuto));
      }
      document.documentElement.style.setProperty("--cu-zoom", estado.valor);
      salida.textContent = Math.round(estado.valor * 100) + " %";
      ajustar.classList.toggle("cu-boton--activo", estado.auto);
      ajustar.setAttribute("aria-pressed", estado.auto ? "true" : "false");
      guardarPref(clave, estado);
    }
    function cambiar(paso) {
      estado.auto = false;
      estado.valor = redondear(limitar(estado.valor + paso, opc.min, opc.max));
      aplicar();
    }

    menos.addEventListener("click", () => cambiar(-opc.paso));
    mas.addEventListener("click", () => cambiar(opc.paso));
    ajustar.addEventListener("click", () => { estado.auto = true; aplicar(); });
    window.addEventListener("resize", () => { if (estado.auto) aplicar(); });
    aplicar();

    return {
      elemento: grupo,
      aplicar,
      get valor() { return estado.valor; },
      set valor(v) { estado.auto = false; estado.valor = redondear(limitar(Number(v) || 1, opc.min, opc.max)); aplicar(); },
      automatico() { estado.auto = true; aplicar(); }
    };
  }

  /* ==========================================================================
     TAMAÑO DE PÁGINA PARA IMPRIMIR (carta por defecto)
     ========================================================================== */
  function definirPagina(impresion) {
    const opc = Object.assign({ tamano: "letter", orientacion: "portrait", margen: "12mm 12mm 14mm" }, impresion);
    let estilo = document.getElementById("cu-estilo-pagina");
    if (!estilo) {
      estilo = document.createElement("style");
      estilo.id = "cu-estilo-pagina";
      document.head.appendChild(estilo);
    }
    estilo.textContent = `@page { size: ${opc.tamano} ${opc.orientacion}; margin: ${opc.margen}; }`;
  }

  /* ==========================================================================
     PANTALLA DE CARGA Y MENSAJES
     ========================================================================== */
  /** Muestra una pantalla de carga; devuelve una función que la cierra. */
  function cargando(titulo = "Cargando…", detalle = "") {
    const capa = crear("div", "cu-cargando",
      `<b>${util.esc(titulo)}</b>${detalle ? `<span>${util.esc(detalle)}</span>` : ""}`);
    capa.setAttribute("role", "status");
    document.body.appendChild(capa);
    return () => capa.remove();
  }

  /** Escribe un mensaje en un elemento; texto vacío lo oculta. */
  function mensaje(elemento, texto, tipo) {
    const el = typeof elemento === "string" ? document.querySelector(elemento) : elemento;
    if (!el) return;
    el.classList.add("cu-mensaje");
    el.classList.toggle("cu-mensaje--alerta", tipo === "alerta");
    el.textContent = texto || "";
    el.hidden = !texto;
  }


  /* ==========================================================================
     PANEL DE BÚSQUEDA (lista lateral con buscador y letras A–Z)
     Sirve para estudiantes, tutores o cualquier lista de registros.

       const panel = ColegioUI.panelBusqueda({
         contenedor: "#panel",
         nombre: r => r.Nombre,               // texto principal, orden y letra
         detalle: r => r.Curso,               // segunda línea (opcional)
         foto: r => util.foto(FOTOS, r.MoodleID),   // miniatura (opcional)
         buscarEn: r => [r.Nombre, r.Cedula, r.Curso],
         alSeleccionar: registro => dibujarFicha(registro)
       });
       grist.onRecords(recs => panel.datos(recs));
       grist.onRecord(rec => rec && panel.seleccionar(rec.id, { moverCursor: false }));
     ========================================================================== */

  /** Texto en minúsculas, sin acentos y sin puntos entre dígitos (7.719.076 → 7719076). */
  util.normalizar = t => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/(\d)\.(?=\d)/g, "$1").trim();

  /**
   * Nombre corto de un curso: «Séptimos», «7°A» o «7° Grado» → «7° grado»;
   * «Primeros», «1°CB» o «1er. Curso» → «1° curso». Sin número reconocible, devuelve el texto tal cual.
   * Si el nombre no dice «grado» ni «curso», del 7 en adelante es grado y del 1 al 6, curso.
   */
  const ORDINALES = { primer: 1, segund: 2, tercer: 3, cuart: 4, quint: 5, sext: 6, septim: 7, octav: 8, noven: 9 };
  util.cursoCorto = nombre => {
    const t = util.texto(nombre);
    const norm = util.normalizar(t);
    const m = t.match(/^\s*(\d+)/);
    let n = m ? Number(m[1]) : 0;
    if (!n) {
      const clave = Object.keys(ORDINALES).find(k => norm.startsWith(k));
      if (!clave) return t;
      n = ORDINALES[clave];
    }
    const tipo = /grado/.test(norm) ? "grado" : /curso/.test(norm) ? "curso" : (n >= 7 ? "grado" : "curso");
    return `${n}° ${tipo}`;
  };

  function panelBusqueda(opciones = {}) {
    const opc = Object.assign({
      contenedor: "#panel",
      titulo: "",
      nombre: r => util.texto(r.Nombre),
      detalle: null,
      foto: null,
      buscarEn: null,
      letras: true,
      marcador: "Buscar",
      unidad: ["registro", "registros"],
      vacio: "Sin resultados.",
      moverCursor: true,
      anchoTelefono: 700,
      textoBoton: "☰ Lista",
      barra: null,
      flechas: false,          // true: ↑ y ↓ eligen el registro anterior o siguiente
      grupo: null,             // r => texto del grupo (por ejemplo, el curso): agrupa la lista
      ordenGrupo: null,        // r => valor para ordenar los grupos (opcional)
      claseFila: null,         // r => clase CSS extra de la fila (por ejemplo, "cu-inactivo")
      alSeleccionar: null
    }, opciones);

    const raiz = typeof opc.contenedor === "string" ? document.querySelector(opc.contenedor) : opc.contenedor;
    if (!raiz) { console.warn(`ColegioUI: no se encontró el panel «${opc.contenedor}».`); return null; }
    raiz.classList.add("cu-panel", "cu-no-imprimir");
    raiz.setAttribute("aria-label", opc.titulo || "Lista");
    raiz.innerHTML =
      (opc.titulo ? `<h2 class="cu-panel-titulo">${util.esc(opc.titulo)}</h2>` : "") +
      `<input type="search" class="cu-busqueda cu-panel-buscar" placeholder="${util.esc(opc.marcador)}" aria-label="${util.esc(opc.marcador)}">` +
      (opc.letras ? `<nav class="cu-panel-letras" aria-label="Filtrar por inicial"></nav>` : "") +
      `<p class="cu-panel-info" aria-live="polite"></p>` +
      `<ul class="cu-panel-lista"></ul>`;
    document.body.classList.add("cu-con-panel-activo");

    const inp = raiz.querySelector(".cu-panel-buscar");
    const nav = raiz.querySelector(".cu-panel-letras");
    const info = raiz.querySelector(".cu-panel-info");
    const ul = raiz.querySelector(".cu-panel-lista");

    let registros = [];
    let letra = "";
    let seleccionado = 0;

    const nombreDe = r => util.texto(opc.nombre(r));
    const detalleDe = r => opc.detalle ? util.texto(opc.detalle(r)) : "";
    const textoBusqueda = r => util.normalizar(
      (opc.buscarEn ? [].concat(opc.buscarEn(r)) : [nombreDe(r), detalleDe(r)]).map(util.texto).join(" "));

    // --- Modo teléfono: la lista ocupa la pantalla hasta elegir un registro ---
    const esTelefono = () => window.innerWidth < opc.anchoTelefono;
    const verLista = (si) => document.body.classList.toggle("cu-ver-lista", !!si && esTelefono());
    const botonLista = boton(opc.textoBoton, "cu-panel-abrir", "Volver a la lista");
    botonLista.addEventListener("click", () => { verLista(true); inp.focus(); });
    const destino = opc.barra && opc.barra.zonaFiltros;
    if (destino) destino.insertBefore(botonLista, destino.firstChild);
    else raiz.parentNode.insertBefore(botonLista, raiz.nextSibling);

    function dibujarLetras() {
      if (!nav) return;
      const presentes = new Set(registros.map(r => r.__letra));
      const todas = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
      nav.innerHTML = [`<button type="button" data-letra="" title="Todas">•</button>`]
        .concat(todas.map(l => `<button type="button" data-letra="${l}"${presentes.has(l) ? "" : " disabled"}>${l}</button>`))
        .join("");
      nav.querySelectorAll("button").forEach(b => {
        const activa = b.dataset.letra === letra;
        b.classList.toggle("cu-activa", activa);
        b.setAttribute("aria-pressed", activa ? "true" : "false");
      });
    }

    function visibles() {
      const terminos = util.normalizar(inp.value).split(/\s+/).filter(Boolean);
      return registros.filter(r => terminos.length
        ? terminos.every(t => r.__busqueda.includes(t))
        : (!letra || r.__letra === letra));
    }

    function dibujarLista() {
      const lista = visibles();
      const [uno, varios] = opc.unidad;
      info.textContent = inp.value.trim()
        ? util.plural(lista.length, "resultado")
        : util.plural(lista.length, uno, varios) + (letra ? ` · letra ${letra}` : "");
      if (!lista.length) { ul.innerHTML = `<li class="cu-panel-vacio">${util.esc(opc.vacio)}</li>`; return; }
      let grupoAnterior = null;
      ul.innerHTML = lista.map(r => {
        const det = detalleDe(r);
        const foto = opc.foto ? `<img class="cu-panel-foto" src="${util.esc(opc.foto(r) || util.FOTO_VACIA)}" alt="" loading="lazy" onerror="this.onerror=null;this.src=ColegioUI.util.FOTO_VACIA">` : "";
        // Encabezado de grupo cuando cambia (por ejemplo, el curso)
        let cab = "";
        if (opc.grupo && r.__grupo !== grupoAnterior) {
          cab = `<li class="cu-panel-grupo" role="presentation">${util.esc(r.__grupo || "Sin grupo")}</li>`;
          grupoAnterior = r.__grupo;
        }
        const clases = [r.id === seleccionado ? "cu-activo" : "", opc.claseFila ? util.texto(opc.claseFila(r)) : ""]
          .filter(Boolean).join(" ");
        return cab + `<li><button type="button" data-id="${r.id}"${clases ? ` class="${util.esc(clases)}"` : ""}` +
          `${r.id === seleccionado ? ' aria-current="true"' : ""}>` +
          `${foto}<span class="cu-panel-textos"><span class="cu-panel-nombre">${util.esc(nombreDe(r))}</span>` +
          `${det ? `<span class="cu-panel-detalle">${util.esc(det)}</span>` : ""}</span></button></li>`;
      }).join("");
    }

    function marcar() {
      ul.querySelectorAll("button[data-id]").forEach(b => {
        const activo = Number(b.dataset.id) === seleccionado;
        b.classList.toggle("cu-activo", activo);
        activo ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current");
        if (activo) b.scrollIntoView({ block: "nearest" });
      });
    }

    /** Selecciona un registro por id. Opciones: avisar (llama a alSeleccionar), moverCursor (mueve el cursor de Grist). */
    function seleccionar(id, { avisar = true, moverCursor = opc.moverCursor } = {}) {
      id = Number(id) || 0;
      const r = registros.find(x => x.id === id);
      if (!r) return null;
      const cambia = id !== seleccionado;
      seleccionado = id;
      marcar();
      verLista(false);
      if (moverCursor && cambia && global.grist && global.grist.setCursorPos) {
        try { global.grist.setCursorPos({ rowId: id }); } catch (e) { /* sin cursor */ }
      }
      if (avisar && typeof opc.alSeleccionar === "function") opc.alSeleccionar(r);
      return r;
    }

    /** Carga los registros (por ejemplo, desde grist.onRecords). Conserva la selección si sigue existiendo. */
    function datos(lista) {
      registros = (lista || []).map(r => Object.assign({}, r, {
        __letra: util.normalizar(nombreDe(r)).charAt(0).toUpperCase(),
        __busqueda: textoBusqueda(r),
        __grupo: opc.grupo ? util.texto(opc.grupo(r)) : "",
        __ordenGrupo: opc.ordenGrupo ? opc.ordenGrupo(r) : null
      })).sort((a, b) => {
        if (opc.grupo) {
          const ga = a.__ordenGrupo ?? a.__grupo, gb = b.__ordenGrupo ?? b.__grupo;
          const c = (typeof ga === "number" && typeof gb === "number") ? ga - gb : util.comparar(ga, gb);
          if (c) return c;
        }
        return util.comparar(nombreDe(a), nombreDe(b));
      });
      if (letra && !registros.some(r => r.__letra === letra)) letra = "";
      dibujarLetras();
      dibujarLista();
      const actual = registros.find(r => r.id === seleccionado);
      if (actual) { if (typeof opc.alSeleccionar === "function") opc.alSeleccionar(actual); }
      else { seleccionado = 0; verLista(true); }
    }

    if (nav) nav.addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if (!b || b.disabled) return;
      letra = b.dataset.letra;
      inp.value = "";
      dibujarLetras();
      dibujarLista();
    });
    ul.addEventListener("click", ev => {
      const b = ev.target.closest("button[data-id]");
      if (b) seleccionar(b.dataset.id);
    });
    inp.addEventListener("input", util.retrasar(dibujarLista, 120));
    inp.addEventListener("keydown", ev => {
      if (ev.key === "Enter") {
        dibujarLista();
        const primero = ul.querySelector("button[data-id]");
        if (primero) seleccionar(primero.dataset.id);
      } else if (ev.key === "Escape") {
        inp.value = "";
        dibujarLista();
      }
    });
    window.addEventListener("resize", () => { if (!esTelefono()) document.body.classList.remove("cu-ver-lista"); });

    // Flechas ↑ y ↓: registro anterior o siguiente de la lista visible (opción flechas: true)
    if (opc.flechas) document.addEventListener("keydown", ev => {
      if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const t = ev.target;
      const enBuscador = t === inp;
      // En otros campos de texto o listas, las flechas conservan su función normal
      if (!enBuscador && t.closest && t.closest("textarea, select, input:not([type=search])")) return;
      const botones = [...ul.querySelectorAll("button[data-id]")];
      if (!botones.length) return;
      ev.preventDefault();
      const actual = botones.findIndex(b => Number(b.dataset.id) === seleccionado);
      const paso = ev.key === "ArrowDown" ? 1 : -1;
      const destino = actual < 0 ? (paso > 0 ? 0 : botones.length - 1)
                                 : Math.min(botones.length - 1, Math.max(0, actual + paso));
      if (destino === actual) return;
      const id = Number(botones[destino].dataset.id);
      seleccionar(id);
      if (!enBuscador) {
        const b = ul.querySelector(`button[data-id="${id}"]`);
        if (b) b.focus({ preventScroll: true });
      }
    });

    // Altura de la barra superior, para que el panel quede fijo debajo de ella
    const barraSup = document.querySelector(".cu-barra");
    if (barraSup && global.ResizeObserver) {
      new ResizeObserver(() => document.documentElement.style.setProperty("--cu-alto-barra", barraSup.offsetHeight + "px"))
        .observe(barraSup);
    }

    dibujarLetras();
    dibujarLista();
    if (opc.barra && opc.barra.zoom) opc.barra.zoom.aplicar();   // recalcula el zoom sin el ancho del panel

    return {
      elemento: raiz,
      datos,
      seleccionar,
      get seleccionado() { return seleccionado; },
      get registro() { return registros.find(r => r.id === seleccionado) || null; },
      get registros() { return registros.slice(); },
      /** Vacía el buscador y la letra. */
      limpiar() { inp.value = ""; letra = ""; dibujarLetras(); dibujarLista(); },
      /** En el teléfono, muestra la lista (true) o el contenido (false). */
      verLista
    };
  }

  /* ==========================================================================
     VERIFICACIÓN DE VERSIÓN
     ColegioUI.requiere("1.1") comprueba que la versión cargada sea 1.x y al
     menos 1.1. Si no lo es, muestra un aviso en pantalla y detiene el widget.
     ========================================================================== */
  function requiere(minima) {
    const [maj, min = 0] = String(minima).split(".").map(Number);
    const [vMaj, vMin] = VERSION.split(".").map(Number);
    if (vMaj === maj && vMin >= min) return true;
    const texto = `Este widget necesita colegio-ui ${maj}.${min} o posterior (versión ${maj}.x), ` +
      `pero se cargó la versión ${VERSION}. Revise la dirección de la biblioteca en el HTML.`;
    const aviso = crear("p", "cu-mensaje cu-mensaje--alerta");
    aviso.style.margin = "12px";
    aviso.textContent = texto;
    document.body.insertBefore(aviso, document.body.firstChild);
    throw new Error("ColegioUI: " + texto);
  }

  /* ==========================================================================
     TEMA CLARO U OSCURO (botón ☀/☾)
     - La elección es de cada usuario y vale para todos los widgets con tema
       (se guarda con una clave común, no con la clave del widget).
     - Sin elección guardada, sigue la preferencia del sistema.
     - Pone data-tema="oscuro" o "claro" en <html>; la impresión siempre es clara.
     ========================================================================== */
  const CLAVE_TEMA = "colegio-ui.tema";
  const temaSistema = () => (global.matchMedia && global.matchMedia("(prefers-color-scheme: dark)").matches) ? "oscuro" : "claro";
  const temaGuardado = () => { const v = leerPref(CLAVE_TEMA, null); return v === "oscuro" || v === "claro" ? v : null; };

  function crearTema(cfg) {
    const opc = typeof cfg === "object" ? cfg : {};
    const b = boton("", "cu-tema");
    b.setAttribute("aria-pressed", "false");
    let actual = null;

    function aplicar(valor, avisar = true) {
      actual = valor === "oscuro" ? "oscuro" : "claro";
      document.documentElement.dataset.tema = actual;
      const oscuro = actual === "oscuro";
      b.textContent = oscuro ? "☀" : "☾";
      b.title = oscuro ? "Cambiar al tema claro" : "Cambiar al tema oscuro";
      b.setAttribute("aria-label", b.title);
      b.setAttribute("aria-pressed", oscuro ? "true" : "false");
      if (avisar && typeof opc.alCambiar === "function") opc.alCambiar(actual);
    }

    b.addEventListener("click", () => {
      const nuevo = actual === "oscuro" ? "claro" : "oscuro";
      guardarPref(CLAVE_TEMA, nuevo);
      aplicar(nuevo);
    });
    // Otro widget abierto cambió el tema (mismo origen): se aplica aquí también
    global.addEventListener("storage", ev => {
      if (ev.key === CLAVE_TEMA) aplicar(temaGuardado() || temaSistema());
    });
    // Sin elección guardada, acompaña los cambios del sistema
    if (global.matchMedia) {
      const mq = global.matchMedia("(prefers-color-scheme: dark)");
      const seguir = () => { if (!temaGuardado()) aplicar(temaSistema()); };
      mq.addEventListener ? mq.addEventListener("change", seguir) : mq.addListener && mq.addListener(seguir);
    }
    aplicar(temaGuardado() || temaSistema(), false);

    return {
      elemento: b,
      get valor() { return actual; },
      /** Cambia el tema desde el código y lo guarda: "claro" u "oscuro". */
      fijar(valor) { guardarPref(CLAVE_TEMA, valor); aplicar(valor); }
    };
  }

  /* ==========================================================================
     INICIO
     ========================================================================== */
  function iniciar(config = {}) {
    const cfg = Object.assign({
      clave: "widget",
      contenedor: "#app",
      zoom: {},
      zoomEnContenedor: true,
      gris: false,
      impresion: {},
      filtros: [],
      acciones: [],
      imprimir: true,
      tema: false
    }, config);

    document.body.classList.add("cu");
    if (cfg.acento) document.documentElement.style.setProperty("--cu-acento", cfg.acento);

    const contenedor = typeof cfg.contenedor === "string"
      ? document.querySelector(cfg.contenedor) : cfg.contenedor;
    if (contenedor) {
      contenedor.classList.add("cu-contenido");
      if (cfg.zoom !== false && cfg.zoomEnContenedor) contenedor.classList.add("cu-zoom");
    } else {
      console.warn(`ColegioUI: no se encontró el contenedor «${cfg.contenedor}».`);
    }

    definirPagina(cfg.impresion);

    // --- Barra superior ---------------------------------------------------
    const barra = crear("header", "cu-barra");
    const zonaFiltros = crear("div", "cu-filtros");
    const zonaHerr = crear("div", "cu-herramientas");
    barra.append(zonaFiltros, zonaHerr);

    const filtros = {};
    (cfg.filtros || []).forEach(def => {
      const f = crearFiltro(def, cfg.clave);
      if (!f) return;
      filtros[def.id] = f;
      zonaFiltros.appendChild(f.elemento);
    });

    let zoom = null;
    if (cfg.zoom !== false) {
      zoom = crearZoom(cfg.zoom, cfg.clave);
      zonaHerr.appendChild(zoom.elemento);
    }

    let gris = null;
    if (cfg.gris) {
      const opc = typeof cfg.gris === "object" ? cfg.gris : {};
      const lbl = crear("label", "cu-check");
      const inp = crear("input");
      inp.type = "checkbox";
      lbl.append(inp, document.createTextNode(" " + (opc.etiqueta || "Escala de grises")));
      inp.addEventListener("change", () => {
        document.documentElement.classList.toggle("cu-gris", inp.checked);
        if (typeof opc.alCambiar === "function") opc.alCambiar(inp.checked);
      });
      zonaHerr.appendChild(lbl);
      gris = {
        elemento: lbl,
        get valor() { return inp.checked; },
        set valor(v) { inp.checked = !!v; inp.dispatchEvent(new Event("change")); }
      };
    }

    // Tema: se aplica dentro de iniciar(), antes de que el widget dibuje su contenido
    let tema = null;
    if (cfg.tema) {
      tema = crearTema(cfg.tema);
      zonaHerr.appendChild(tema.elemento);
    }

    const acciones = {};
    (cfg.acciones || []).forEach(a => {
      const b = boton(a.texto, a.primario ? "cu-boton--primario" : "", a.titulo);
      if (typeof a.alHacerClic === "function") b.addEventListener("click", a.alHacerClic);
      if (a.id) acciones[a.id] = b;
      zonaHerr.appendChild(b);
    });

    let botonImprimir = null;
    if (cfg.imprimir) {
      const opc = typeof cfg.imprimir === "object" ? cfg.imprimir : {};
      botonImprimir = boton(opc.texto || "Imprimir", "cu-boton--primario");
      botonImprimir.addEventListener("click", () => {
        if (typeof opc.alHacerClic === "function") opc.alHacerClic();
        else global.print();
      });
      zonaHerr.appendChild(botonImprimir);
    }

    if (!zonaFiltros.children.length && !zonaHerr.children.length) barra.hidden = true;
    document.body.insertBefore(barra, document.body.firstChild);

    return {
      version: VERSION,
      barra,
      zonaFiltros,          // para insertar filtros especiales del widget
      zonaHerramientas: zonaHerr,
      filtros,
      acciones,
      zoom,
      gris,
      tema,
      botonImprimir,
      contenedor,
      /** Cambia el tamaño de página: { tamano, orientacion, margen }. */
      pagina: definirPagina,
      /** Muestra u oculta la barra completa. */
      mostrarBarra(visible = true) { barra.hidden = !visible; }
    };
  }

  /* ==========================================================================
     EXPORTACIÓN
     ========================================================================== */
  global.ColegioUI = { version: VERSION, iniciar, requiere, panelBusqueda, util, cargando, mensaje, preferencia: { leer: leerPref, guardar: guardarPref } };
})(window);
