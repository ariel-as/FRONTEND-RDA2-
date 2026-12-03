import './admin.controller.js';
import { comprasModel, lista as extraer } from '../models/fase2.model.js';
import { adminModel } from '../models/admin.model.js';
import { txt, dinero, fecha, estado, tablaHtml } from '../views/lista-api.view.js';
import { confirmarAccion, abrirDialogo } from './dialogo.controller.js';
import { escapar } from '../views/componentes.view.js';
import { formatearPrecio } from '../models/carrito.model.js';
import { mostrarMensaje, mostrarError } from './validacion.controller.js';
import { crearCombobox } from './combobox.controller.js';
import { iniciarPantalla } from './admin-generico.controller.js';
import { puede } from '../models/permisos.model.js';
import { crearLista, formulario, verDetalle, enlazarBoton } from './lista-api.controller.js';
import { devolverAProveedor } from './nota-credito.controller.js';

const ESTADOS = { P: 'Pendiente', A: 'Autorizada', M: 'Recibida parcialmente', R: 'Recibida completa', X: 'Anulada' };
const AYUDA_RECEPCION = 'Una línea por producto: código, cantidad, costo unitario, caducidad (AAAA-MM-DD, si aplica). Ejemplo: PF0001, 5, 12.50, 2027-06-30';

// Convierte las líneas escritas en el área de texto; devuelve un mensaje si alguna no es válida.
function leerLineas(texto, conCaducidad) {
  const items = [];
  for (const [n, linea] of String(texto).split('\n').map((l) => l.trim()).filter(Boolean).entries()) {
    const [productoId, cantidad, costoUnit, fechaCaducidad] = linea.split(',').map((x) => x.trim());
    if (!productoId || !(Number(cantidad) > 0) || !(Number(costoUnit) >= 0) || (fechaCaducidad && !/^\d{4}-\d{2}-\d{2}$/.test(fechaCaducidad))) return { error: `Revisa la línea ${n + 1}: ${linea}` };
    items.push({ productoId, cantidad: Number(cantidad), costoUnit: Number(costoUnit), ...(conCaducidad && fechaCaducidad ? { fechaCaducidad } : {}) });
  }
  return items.length ? { items } : { error: 'Escribe al menos una línea.' };
}

const tabla = crearLista({
  raiz: '#pantalla-compras', filtros: '#filtros-pantalla-compras', caption: 'Órdenes de compra',
  cargar: (p) => comprasModel.listar(p),
  columnas: [['N.º', (o) => txt(o.id)], ['Proveedor', (o) => txt(o.proveedor?.nombre || o.proveedor || o.proveedorId)], ['Fecha', (o) => fecha(o.fecha)], ['Entrega', (o) => fecha(o.fechaEntrega)], ['Líneas', (o) => txt(o.lineas)], ['Monto', (o) => dinero(o.monto)], ['Estado', (o) => estado(ESTADOS, o.estado)]],
  acciones: (o) => [
    { texto: 'Detalle', permiso: 'compras', etiqueta: `Detalle de la orden ${o.id}`, ejecutar: () => verDetalle(`Orden de compra ${o.id}`, () => comprasModel.detalle(o.id)) },
    o.estado === 'P' && { texto: 'Autorizar', permiso: 'compras:gestionar', tono: 'btn-primary', etiqueta: `Autorizar la orden ${o.id}`, ejecutar: async () => (await confirmarAccion({ titulo: `Autorizar la orden ${o.id}`, mensaje: 'Solo un ADM puede autorizar. Después se podrá recibir la mercadería.', textoConfirmar: 'Autorizar', tono: 'primario', alConfirmar: () => comprasModel.autorizar(o.id) }) ? 'Orden autorizada.' : null) },
    ['A', 'M'].includes(o.estado) && { texto: 'Recibir', permiso: 'compras:gestionar', etiqueta: `Recibir mercadería de la orden ${o.id}`, ejecutar: () => formulario({
      titulo: `Recibir mercadería de la orden ${o.id}`, textoConfirmar: 'Registrar recepción', mensaje: 'Puedes recibir todo o solo una parte.',
      campos: [{ nombre: 'lineas', etiqueta: 'Líneas recibidas', tipo: 'textarea', requerido: true, ayuda: AYUDA_RECEPCION }, { nombre: 'observacion', etiqueta: 'Observación', tipo: 'textarea', maxlength: 200 }],
      validarExtra: (_, v) => { const fallo = leerLineas(v.lineas, true).error; return fallo ? { campo: 'lineas', mensaje: fallo } : null; },
      alConfirmar: (v) => comprasModel.recibir(o.id, { items: leerLineas(v.lineas, true).items, ...(v.observacion ? { observacion: v.observacion.trim() } : {}) }), exito: 'Recepción registrada.' }) },
    ['M', 'R'].includes(o.estado) && { texto: 'Devolver al proveedor', permiso: 'compras:gestionar', secundaria: true, etiqueta: `Devolver al proveedor mercadería de la orden ${o.id}`, ejecutar: () => devolverAProveedor(o.id) },
    ['P', 'A'].includes(o.estado) && { texto: 'Anular', permiso: 'compras:gestionar', tono: 'btn-outline-danger', etiqueta: `Anular la orden ${o.id}`, ejecutar: async () => (await confirmarAccion({ titulo: `Anular la orden ${o.id}`, mensaje: 'Esta acción no se puede deshacer.', textoConfirmar: 'Anular orden', alConfirmar: () => comprasModel.anular(o.id) }) ? 'Orden anulada.' : null) }
  ]
});

// Catálogo del proveedor (A2): productos que vende, con costo pactado, código del proveedor y cantidad mínima.
const ESTADOS_CATALOGO = { A: 'Activo', I: 'Inactivo' };
const catalogoActivo = (items) => items.filter((x) => x.estado === 'A');
let productosActivos = null;
async function cargarProductosActivos() {
  if (!productosActivos) {
    try { productosActivos = extraer(await adminModel.productos({ estado: 'A', limit: 100 })); } catch { productosActivos = []; }
  }
  return productosActivos;
}
const camposCatalogo = (it = {}) => [
  { nombre: 'costoUnit', etiqueta: 'Costo pactado (sin IVA)', tipo: 'number', min: 0, paso: '0.0001', requerido: true, valor: it.costoUnit ?? '' },
  { nombre: 'codigoProveedor', etiqueta: 'Código del producto en la lista del proveedor (opcional)', maxlength: 30, valor: it.codigoProveedor ?? '', ayuda: 'Solo si el proveedor usa su propio código, ej. MON-473. Si no lo sabes, déjalo vacío.' },
  { nombre: 'cantidadMinima', etiqueta: 'Cantidad mínima por pedido (opcional)', tipo: 'number', paso: '1', min: 1, valor: it.cantidadMinima ?? '' }
];
const cuerpoCatalogo = (v, estadoItem) => ({ costoUnit: Number(v.costoUnit), ...(v.codigoProveedor?.trim() ? { codigoProveedor: v.codigoProveedor.trim() } : {}), ...(v.cantidadMinima ? { cantidadMinima: Number(v.cantidadMinima) } : {}), ...(estadoItem ? { estado: estadoItem } : {}) });

// Si el catálogo no carga, el mensaje del servidor queda en la sección Proveedores.
const avisarCatalogo = (error) => { const r = document.querySelector('#pantalla-proveedor [data-mensaje]'); if (!r) return; r.setAttribute('role', 'alert'); mostrarMensaje(r, error?.mensaje || 'No se pudieron cargar los productos que vende el proveedor.', 'error'); };
async function abrirCatalogo(proveedor) {
  let items = extraer(await comprasModel.catalogo(proveedor.id));
  const gestionar = puede('compras:gestionar');
  const tablaCatalogo = () => tablaHtml({
    caption: `Productos que vende ${proveedor.nombre || proveedor.id}`, filas: items, vacio: 'Este proveedor aún no tiene productos en su catálogo.',
    columnas: [['Producto', (x) => `${txt(x.nombre)}<div class="small text-body-secondary">${txt(x.codigo || x.productoId)}</div>`], ['Costo pactado', (x) => dinero(x.costoUnit)], ['Código del proveedor', (x) => txt(x.codigoProveedor)], ['Cantidad mínima', (x) => txt(x.cantidadMinima)], ['Stock', (x) => txt(x.stock)], ['Estado', (x) => estado(ESTADOS_CATALOGO, x.estado)]],
    acciones: gestionar ? (x) => `<button type="button" class="btn btn-sm btn-outline-primary me-1 mb-1" data-editar-catalogo="${escapar(x.productoId)}" aria-label="Editar ${escapar(x.nombre)}">Editar</button>${x.estado === 'A' ? `<button type="button" class="btn btn-sm btn-outline-danger mb-1" data-quitar-catalogo="${escapar(x.productoId)}" aria-label="Quitar ${escapar(x.nombre)} del catálogo">Quitar</button>` : ''}` : null
  });
  await abrirDialogo({
    titulo: `Productos que vende ${proveedor.nombre || proveedor.id}`, soloCerrar: true,
    contenido: `<p class="pf-mensaje" data-catalogo-mensaje role="status" aria-live="polite" hidden></p><div class="table-responsive" data-catalogo-tabla>${tablaCatalogo()}</div>
      ${gestionar ? `<div class="d-flex flex-wrap gap-2 mt-2"><button type="button" class="btn btn-outline-primary" data-agregar-catalogo>Agregar producto</button>${puede('inventario:gestionar') ? `<a class="btn btn-outline-secondary" href="productos.html?nuevoDeProveedor=${encodeURIComponent(proveedor.id)}">Crear producto nuevo</a>` : ''}</div>` : ''}`,
    alPreparar: (form) => {
      const zona = form.querySelector('[data-catalogo-tabla]');
      const aviso = form.querySelector('[data-catalogo-mensaje]');
      const refrescar = async (texto) => {
        items = extraer(await comprasModel.catalogo(proveedor.id));
        zona.innerHTML = tablaCatalogo();
        if (texto) mostrarMensaje(aviso, texto, 'exito');
        form.querySelector('[data-agregar-catalogo]')?.focus();
      };
      form.addEventListener('click', async (e) => {
        const editar = e.target.closest('[data-editar-catalogo]');
        const quitar = e.target.closest('[data-quitar-catalogo]');
        const agregar = e.target.closest('[data-agregar-catalogo]');
        if (editar) {
          const it = items.find((x) => String(x.productoId) === editar.dataset.editarCatalogo);
          const r = await formulario({ titulo: `Editar ${it.nombre} en el catálogo`, campos: [...camposCatalogo(it), { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', valor: it.estado, opciones: [{ valor: 'A', texto: 'Activo' }, { valor: 'I', texto: 'Inactivo' }] }],
            alConfirmar: (v) => comprasModel.guardarCatalogo(proveedor.id, it.productoId, cuerpoCatalogo(v, v.estado)), exito: 'Catálogo actualizado.' });
          if (r) await refrescar(r);
        }
        if (quitar) {
          const it = items.find((x) => String(x.productoId) === quitar.dataset.quitarCatalogo);
          const ok = await confirmarAccion({ titulo: `Quitar ${it.nombre} del catálogo`, mensaje: 'Queda inactivo: ya no se podrá pedir a este proveedor. No se borra.', textoConfirmar: 'Quitar', alConfirmar: () => comprasModel.quitarCatalogo(proveedor.id, it.productoId) });
          if (ok) await refrescar('Producto quitado del catálogo.');
        }
        if (agregar) {
          const todos = await cargarProductosActivos();
          const activos = new Set(catalogoActivo(items).map((x) => String(x.productoId)));
          let combo = null;
          const r = await formulario({
            titulo: `Agregar producto al catálogo de ${proveedor.nombre || proveedor.id}`, textoConfirmar: 'Agregar',
            contenido: '<div class="mb-3" data-combo-catalogo></div>', campos: camposCatalogo(),
            alPreparar: (f) => {
              const div = f.querySelector('[data-combo-catalogo]');
              f.querySelector('.pf-dialogo-campo')?.before(div);
              combo = crearCombobox(div, { etiqueta: 'Producto *', nombre: 'productoId', opciones: () => todos.filter((p) => !activos.has(String(p.id))).map((p) => ({ valor: p.id, texto: p.nombre, detalle: `${p.id} · stock ${p.stock ?? 0}` })) });
            },
            validarExtra: () => (combo?.valor() ? null : { campo: combo?.input, mensaje: 'Elige un producto de la lista.' }),
            alConfirmar: (v) => comprasModel.guardarCatalogo(proveedor.id, combo.valor(), cuerpoCatalogo(v, 'A')), exito: 'Producto agregado al catálogo.'
          });
          if (r) await refrescar(r);
        }
      });
    }
  });
}

// Nueva orden de compra: solo productos del catálogo activo del proveedor; se envía { productoId, cantidad }.
enlazarBoton('[data-nueva-compra]', 'compras:gestionar', async () => {
  let proveedores = [];
  try { proveedores = extraer(await adminModel.tablaOpciones('proveedor')); } catch { proveedores = []; }
  let catalogo = [];
  let lineas = [];
  let proveedorActual = '';
  let combo = null;
  let botonCrear = null;
  let formOrden = null;
  const minimo = (l) => Math.max(1, Number(l.cantidadMinima) || 1);
  const totalOrden = () => lineas.reduce((t, l) => t + Number(l.costoUnit) * (Number(l.cantidad) || 0), 0);
  function pintarLineas() {
    const zona = formOrden.querySelector('[data-orden-lineas]');
    zona.innerHTML = lineas.length ? `<div class="table-responsive"><table class="table table-sm align-middle"><caption class="visually-hidden">Líneas de la orden</caption>
      <thead><tr><th scope="col">Producto</th><th scope="col" class="pf-num">Costo pactado</th><th scope="col">Cantidad</th><th scope="col" class="pf-num">Subtotal</th><th scope="col"><span class="visually-hidden">Acciones</span></th></tr></thead>
      <tbody>${lineas.map((l, i) => `<tr><th scope="row">${txt(l.nombre)}<div class="small text-body-secondary">${txt(l.codigo || l.productoId)}</div></th><td class="pf-num">${dinero(l.costoUnit)}</td>
        <td><input class="form-control form-control-sm" type="number" step="1" min="${minimo(l)}" value="${escapar(l.cantidad)}" name="items[${i}].cantidad" id="orden-cantidad-${i}" data-linea="${i}" aria-label="Cantidad de ${escapar(l.nombre)}${l.cantidadMinima ? ` (mínimo ${escapar(l.cantidadMinima)})` : ''}" required></td>
        <td class="pf-num" data-subtotal="${i}">${formatearPrecio(Number(l.costoUnit) * l.cantidad)}</td>
        <td><button type="button" class="btn btn-sm btn-outline-danger" data-quitar-linea="${i}" aria-label="Quitar ${escapar(l.nombre)}">Quitar</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="text-body-secondary small mb-2">La orden está vacía. Usa «Agregar producto».</p>';
    formOrden.querySelector('[data-orden-total]').textContent = lineas.length ? `Total de referencia: ${formatearPrecio(totalOrden())} (el servidor recalcula con el costo del catálogo).` : '';
    if (botonCrear) botonCrear.disabled = !lineas.length;
  }
  async function cambiarProveedor(select) {
    const nuevo = select.value;
    if (nuevo === proveedorActual) return;
    if (lineas.length && !(await confirmarAccion({ titulo: 'Cambiar de proveedor', mensaje: 'Las líneas de la orden se quitarán porque cada proveedor tiene su catálogo.', textoConfirmar: 'Cambiar y vaciar', tono: 'primario' }))) { select.value = proveedorActual; return; }
    proveedorActual = nuevo;
    lineas = [];
    catalogo = [];
    const aviso = formOrden.querySelector('[data-orden-aviso]');
    const agregar = formOrden.querySelector('[data-orden-agregar]');
    aviso.innerHTML = '';
    agregar.hidden = true;
    formOrden.querySelector('[data-orden-combo]').hidden = true;
    if (nuevo) {
      try { catalogo = catalogoActivo(extraer(await comprasModel.catalogo(nuevo))); } catch { catalogo = []; }
      if (nuevo !== proveedorActual) return;
      if (catalogo.length) agregar.hidden = false;
      else aviso.innerHTML = `Este proveedor no tiene productos activos en su catálogo. Agrégalos en <a href="compras.html?catalogo=${encodeURIComponent(nuevo)}">Productos que vende</a>.`;
    }
    pintarLineas();
  }
  const m = await formulario({
    titulo: 'Nueva orden de compra', textoConfirmar: 'Crear orden',
    campos: [{ nombre: 'proveedorId', etiqueta: 'Proveedor', tipo: 'select', requerido: true, opciones: [{ valor: '', texto: 'Selecciona el proveedor' }, ...proveedores.map((x) => ({ valor: x.valor ?? x.id, texto: x.texto ?? x.descripcion ?? x.id }))] },
      { nombre: 'fechaEntrega', etiqueta: 'Fecha de entrega esperada', tipo: 'date' }],
    contenido: `<p class="small mb-2" data-orden-aviso role="status" aria-live="polite"></p>
      <button type="button" class="btn btn-outline-primary btn-sm mb-2" data-orden-agregar hidden>Agregar producto</button>
      <div class="mb-2" data-orden-combo hidden></div>
      <div data-orden-lineas></div>
      <p class="fw-semibold mb-0" data-orden-total></p>`,
    alPreparar: (form, dialogo) => {
      formOrden = form;
      botonCrear = dialogo.querySelector('[data-dialogo-confirmar]');
      const select = form.querySelector('[name="proveedorId"]');
      select.addEventListener('change', () => cambiarProveedor(select));
      const zonaCombo = form.querySelector('[data-orden-combo]');
      combo = crearCombobox(zonaCombo, {
        etiqueta: 'Producto del catálogo', nombre: 'productoCatalogo',
        opciones: () => catalogo.filter((c) => !lineas.some((l) => String(l.productoId) === String(c.productoId))).map((c) => ({ valor: c.productoId, texto: c.nombre, detalle: `${c.codigo || c.productoId} · ${formatearPrecio(c.costoUnit)} · stock ${c.stock ?? 0}` })),
        alElegir: (o) => {
          const c = catalogo.find((x) => String(x.productoId) === String(o.valor));
          if (!c) return;
          lineas.push({ ...c, cantidad: minimo(c) });
          combo.limpiar();
          zonaCombo.hidden = true;
          pintarLineas();
          form.querySelector(`#orden-cantidad-${lineas.length - 1}`)?.focus();
        }
      });
      form.querySelector('[data-orden-agregar]').addEventListener('click', () => { zonaCombo.hidden = false; combo.input.focus(); });
      form.addEventListener('input', (e) => {
        const i = e.target.dataset?.linea;
        if (i === undefined) return;
        lineas[Number(i)].cantidad = Number(e.target.value) || 0;
        form.querySelector(`[data-subtotal="${i}"]`).textContent = formatearPrecio(Number(lineas[Number(i)].costoUnit) * lineas[Number(i)].cantidad);
        form.querySelector('[data-orden-total]').textContent = `Total de referencia: ${formatearPrecio(totalOrden())} (el servidor recalcula con el costo del catálogo).`;
      });
      form.addEventListener('click', (e) => {
        const b = e.target.closest('[data-quitar-linea]');
        if (!b) return;
        lineas.splice(Number(b.dataset.quitarLinea), 1);
        pintarLineas();
        form.querySelector('[data-orden-agregar]')?.focus();
      });
      pintarLineas();
    },
    validarExtra: () => {
      if (!lineas.length) return 'Agrega al menos un producto a la orden.';
      const errores = lineas.map((l, i) => (!Number.isInteger(l.cantidad) || l.cantidad < minimo(l) ? { campo: `items[${i}].cantidad`, mensaje: l.cantidadMinima ? `La cantidad mínima de ${l.nombre} es ${l.cantidadMinima}.` : 'Escribe una cantidad entera mayor que cero.' } : null)).filter(Boolean);
      return errores.length ? errores : null;
    },
    alFallar: (fallo, form) => {
      // 409 «El producto X no está en el catálogo del proveedor»: el error va junto a esa línea.
      const i = lineas.findIndex((l) => String(fallo?.mensaje || '').includes(l.nombre));
      const campo = i >= 0 ? form.querySelector(`#orden-cantidad-${i}`) : null;
      if (campo && !(fallo?.detalles || []).length) { mostrarError(campo, fallo.mensaje); campo.focus(); }
    },
    alConfirmar: (v) => comprasModel.crear({ proveedorId: v.proveedorId, ...(v.fechaEntrega ? { fechaEntrega: v.fechaEntrega } : {}), items: lineas.map((l) => ({ productoId: String(l.productoId), cantidad: l.cantidad })) }),
    exito: 'Orden de compra creada. Un ADM debe autorizarla.'
  });
  if (m) tabla?.recargar();
  return m;
});

// Pestaña de proveedores con el panel genérico (tabla proveedor); se oculta si el rol no puede leerla.
// Cada fila suma la acción «Productos que vende».
let filasProveedor = [];
if (puede(['compras:gestionar', 'tablas:leer', 'compras'])) iniciarPantalla({ raiz: '#pantalla-proveedor', tabla: 'proveedor', titulo: 'Proveedores', permisoEscritura: 'compras:gestionar', mensajeExito: 'Registro guardado.', completarFilas: (filas) => { filasProveedor = filas; } });
else document.querySelector('#pantalla-proveedor')?.setAttribute('hidden', '');
const cuerpoProveedores = document.querySelector('#pantalla-proveedor [data-tabla-body]');
if (cuerpoProveedores && puede('compras')) {
  new MutationObserver(() => {
    [...cuerpoProveedores.rows].forEach((tr, i) => {
      const p = filasProveedor[i];
      if (!p || tr.querySelector('[data-catalogo-proveedor]')) return;
      tr.lastElementChild?.insertAdjacentHTML('beforeend', ` <button type="button" class="btn btn-sm btn-outline-primary" data-catalogo-proveedor="${escapar(p.id)}" aria-label="Productos que vende ${escapar(p.nombre || p.id)}">Productos que vende</button>`);
    });
  }).observe(cuerpoProveedores, { childList: true });
  cuerpoProveedores.addEventListener('click', (e) => {
    const b = e.target.closest('[data-catalogo-proveedor]');
    if (!b) return;
    const p = filasProveedor.find((x) => String(x.id) === b.dataset.catalogoProveedor);
    abrirCatalogo({ id: b.dataset.catalogoProveedor, nombre: p?.nombre }).catch(avisarCatalogo);
  });
}
const catalogoInicial = new URLSearchParams(location.search).get('catalogo');
if (catalogoInicial && puede('compras') && document.body.dataset.sinAcceso !== 'true') {
  adminModel.tablaOpciones('proveedor').then((r) => extraer(r).find((x) => String(x.valor ?? x.id) === catalogoInicial)).catch(() => null)
    .then((x) => abrirCatalogo({ id: catalogoInicial, nombre: x?.texto ?? x?.descripcion })).catch(avisarCatalogo);
}
