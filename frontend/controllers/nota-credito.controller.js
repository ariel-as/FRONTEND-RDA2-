import { notasCreditoModel, ventasModel, comprasModel, inventarioModel, gimnasioModel, lista as extraerLista } from '../models/fase2.model.js';
import { formatearPrecio } from '../models/carrito.model.js';
import { escapar } from '../views/componentes.view.js';
import { txt, fecha } from '../views/lista-api.view.js';
import { abrirDialogo } from './dialogo.controller.js';
import { imprimirComprobante } from './factura.controller.js';

// Devoluciones con nota de crédito (A1): vista e impresión de la nota, devolución de cliente y devolución a proveedor.
export const ESTADOS_NOTA = { E: 'Emitida', U: 'Usada', X: 'Anulada' };
export const TIPOS_NOTA = { C: 'Cliente', P: 'Proveedor' };
export const DESTINOS = { R: 'Vuelve al stock', D: 'Dañado, no vuelve' };
const datos = (r) => r?.data ?? r;
const num = (v) => Number(v ?? 0) || 0;

export const origenNota = (n) => [n.ventaId && `Venta ${n.ventaId}`, n.facturaId && `Factura ${n.facturaId}`, n.ordenCompraId && `Orden de compra ${n.ordenCompraId}`].filter(Boolean).join(' · ');
export const terceroNota = (n) => (n.tipo === 'P' ? (n.proveedor || n.proveedorId) : (n.cliente || n.clienteId)) || '';

export function notaHtml(n, g = {}) {
  const detalle = Array.isArray(n.detalle) ? n.detalle : [];
  const fila = (etiqueta, valor, fuerte = false) => `<tr><th scope="row">${etiqueta}</th><td${fuerte ? ' class="fw-bold"' : ''}>${formatearPrecio(num(valor))}</td></tr>`;
  const proveedor = n.tipo === 'P';
  return `<article class="pf-factura" data-nota-vista>
    <header class="pf-factura-cabecera"><p class="fw-bold mb-0">${txt(g.nombre || 'Planeta Fitness')}</p><p class="small mb-0">RUC ${txt(g.ruc || g.id)}${g.direccion ? ` · ${txt(g.direccion)}` : ''}</p></header>
    <p class="mb-1"><strong>Nota de crédito N.º ${txt(n.numComprobante || n.id)}</strong> · ${txt(n.estadoNombre || ESTADOS_NOTA[n.estado] || n.estado)} · ${fecha(n.fecha)}</p>
    <p class="small mb-2">${proveedor ? 'Crédito a favor del gimnasio' : 'Saldo a favor del cliente'} · Ambiente de pruebas (simulado)</p>
    <p class="mb-1">${proveedor ? 'Proveedor' : 'Cliente'}: ${txt(terceroNota(n))}${proveedor ? (n.proveedorId ? ` · ${txt(n.proveedorId)}` : '') : (n.clienteId ? ` · ${txt(n.clienteId)}` : '')}</p>
    ${origenNota(n) ? `<p class="small mb-1">Origen: ${escapar(origenNota(n))}</p>` : ''}
    <p class="small mb-2">Motivo: ${txt(n.motivo)}</p>
    ${n.estado === 'X' ? `<p class="small mb-2">Anulada${n.fechaAnula ? ` el ${fecha(n.fechaAnula)}` : ''}: ${txt(n.motivoAnula)}</p>` : ''}
    <table class="table table-sm pf-factura-tabla"><caption class="visually-hidden">Detalle de la nota de crédito</caption>
      <thead><tr><th scope="col">Producto</th><th scope="col" class="pf-num">Cantidad</th><th scope="col" class="pf-num">${proveedor ? 'Costo unitario' : 'Precio unitario'}</th>${proveedor ? '<th scope="col">Lote</th>' : '<th scope="col">Destino</th>'}<th scope="col" class="pf-num">Subtotal</th></tr></thead>
      <tbody>${detalle.length ? detalle.map((d) => `<tr><td>${txt(d.producto || d.productoId)}</td><td class="pf-num">${escapar(d.cantidad)}</td><td class="pf-num">${formatearPrecio(num(proveedor ? d.costoUnit : d.precioUnit))}</td><td>${proveedor ? txt(d.loteProductoId) : txt(DESTINOS[d.destino] || d.destino)}</td><td class="pf-num">${formatearPrecio(num(d.subtotal))}</td></tr>`).join('') : '<tr><td colspan="5">Sin detalle.</td></tr>'}</tbody>
    </table>
    <table class="table table-sm pf-factura-totales"><caption class="visually-hidden">Totales</caption><tbody>
      ${fila('Subtotal', n.subtotal)}${fila('IVA', n.valorIva)}${fila('Total', n.total, true)}${fila('Saldo', n.saldo, true)}
    </tbody></table>
  </article>`;
}

// Vista de la nota con «Imprimir» (hoja limpia, como la factura).
export async function mostrarNota(notaOId, aviso = '') {
  const [n, g] = await Promise.all([
    typeof notaOId === 'object' && notaOId?.detalle ? notaOId : notasCreditoModel.detalle(notaOId?.id ?? notaOId).then(datos),
    gimnasioModel.leer().then(datos).catch(() => ({}))
  ]);
  const html = notaHtml(n, g || {});
  const titulo = `Nota de crédito ${n.numComprobante || n.id}`;
  await abrirDialogo({
    titulo, soloCerrar: true,
    contenido: `${aviso ? `<p class="fw-semibold" role="status">${escapar(aviso)}</p>` : ''}${html}<div class="d-flex justify-content-end mt-2"><button type="button" class="btn btn-primary" data-imprimir-nota>Imprimir</button></div>`,
    alPreparar: (form) => form.querySelector('[data-imprimir-nota]')?.addEventListener('click', () => imprimirComprobante(titulo, html))
  });
  return n;
}

// Unidades ya devueltas por producto en notas vigentes de esta venta.
async function devueltoDeVenta(venta) {
  const devuelto = {};
  if (!venta?.clienteId) return devuelto;
  // Si no se pueden leer las notas, se avisa en el diálogo (Object.defineProperty: no cuenta como producto).
  const avisar = (error) => { Object.defineProperty(devuelto, 'error', { value: error?.mensaje || 'No se pudieron cargar las devoluciones anteriores de esta venta.', enumerable: false, configurable: true }); };
  const notas = extraerLista(await notasCreditoModel.listar({ tipo: 'C', clienteId: venta.clienteId, limit: 100 }).catch((e) => { avisar(e); return []; }))
    .filter((n) => String(n.ventaId) === String(venta.id) && n.estado !== 'X');
  const detalles = await Promise.all(notas.map((n) => notasCreditoModel.detalle(n.id).then(datos).catch((e) => { avisar(e); return null; })));
  detalles.forEach((n) => (n?.detalle || []).forEach((d) => { devuelto[d.productoId] = (devuelto[d.productoId] || 0) + num(d.cantidad); }));
  return devuelto;
}

export async function registrarDevolucionVenta(ventaId) {
  const venta = datos(await ventasModel.detalle(ventaId));
  const devuelto = await devueltoDeVenta(venta);
  const lineas = (venta?.lineas || []).map((l) => ({ ...l, devuelto: devuelto[l.productoId] || 0 })).map((l) => ({ ...l, disponible: Math.max(0, num(l.cantidad) - l.devuelto) }));
  if (!lineas.some((l) => l.disponible > 0)) {
    await abrirDialogo({ titulo: `Devolución de la venta ${ventaId}`, soloCerrar: true, mensaje: 'Todo lo vendido en esta venta ya fue devuelto.' });
    return null;
  }
  const filas = lineas.map((l, i) => `<tr><th scope="row">${txt(l.nombre || l.productoId)}</th><td class="pf-num">${escapar(l.cantidad)}</td><td class="pf-num">${escapar(l.devuelto)}</td>
    <td><input class="form-control form-control-sm pf-dialogo-control" type="number" step="1" min="0" max="${l.disponible}" value="0" name="cantidad-${i}" id="dev-cantidad-${i}" aria-label="Cantidad a devolver de ${escapar(l.nombre || l.productoId)} (máximo ${l.disponible})" ${l.disponible ? '' : 'disabled'}></td>
    <td><select class="form-select form-select-sm" name="destino-${i}" aria-label="Destino de ${escapar(l.nombre || l.productoId)}" ${l.disponible ? '' : 'disabled'}><option value="R">${DESTINOS.R}</option><option value="D">${DESTINOS.D}</option></select></td></tr>`).join('');
  const r = await abrirDialogo({
    titulo: `Registrar devolución de la venta ${ventaId}`, textoConfirmar: 'Emitir nota de crédito',
    mensaje: 'Se emite una nota de crédito con saldo a favor del cliente; no se devuelve dinero por la caja. Se usa el precio y el IVA cobrados en la venta.',
    campos: [{ nombre: 'motivo', etiqueta: 'Motivo', tipo: 'textarea', requerido: true, maxlength: 200 }],
    contenido: `${devuelto.error ? `<p class="alert alert-warning py-2" role="alert">${escapar(devuelto.error)} La columna «Ya devuelto» puede estar incompleta.</p>` : ''}<div class="table-responsive"><table class="table table-sm align-middle"><caption class="visually-hidden">Productos vendidos</caption><thead><tr><th scope="col">Producto</th><th scope="col" class="pf-num">Vendido</th><th scope="col" class="pf-num">Ya devuelto</th><th scope="col">A devolver</th><th scope="col">Destino</th></tr></thead><tbody>${filas}</tbody></table></div>`,
    validarExtra: (_, v) => {
      const errores = [];
      lineas.forEach((l, i) => {
        const c = Number(v[`cantidad-${i}`] || 0);
        if (!Number.isInteger(c) || c < 0) errores.push({ campo: `cantidad-${i}`, mensaje: 'Escribe una cantidad entera.' });
        else if (c > l.disponible) errores.push({ campo: `cantidad-${i}`, mensaje: `Máximo ${l.disponible}.` });
      });
      if (errores.length) return errores;
      if (!lineas.some((_, i) => Number(v[`cantidad-${i}`] || 0) > 0)) return { campo: 'cantidad-0', mensaje: 'Indica al menos un producto a devolver.' };
      if (String(v.motivo || '').trim().length < 3) return { campo: 'motivo', mensaje: 'Escribe el motivo (mínimo 3 caracteres).' };
      return null;
    },
    alConfirmar: (v) => notasCreditoModel.devolverVenta(ventaId, {
      motivo: v.motivo.trim(),
      items: lineas.map((l, i) => ({ productoId: String(l.productoId), cantidad: Number(v[`cantidad-${i}`] || 0), destino: v[`destino-${i}`] || 'R' })).filter((x) => x.cantidad > 0)
    })
  });
  if (!r) return null;
  const nota = datos(r.resultado);
  await mostrarNota(nota, `Nota de crédito ${nota.numComprobante || nota.id} emitida. Saldo a favor: ${formatearPrecio(num(nota.saldo))}.`);
  return `Nota de crédito ${nota.numComprobante || nota.id} emitida por ${formatearPrecio(num(nota.total))}.`;
}

export async function devolverAProveedor(ordenId) {
  const orden = datos(await comprasModel.detalle(ordenId));
  const items = (orden?.items || []).filter((l) => num(l.recibido) > 0 && (l.lotes || []).length);
  // Disponible actual de cada lote de la orden.
  const disponibles = {};
  let errorLotes = '';
  await Promise.all(items.map(async (l) => {
    const lotes = extraerLista(await inventarioModel.lotes({ productoId: l.productoId, limit: 100 }).catch((e) => { errorLotes = e?.mensaje || 'No se pudo consultar el disponible de los lotes.'; return []; }));
    lotes.forEach((x) => { disponibles[x.id] = num(x.cantidadDisponible); });
  }));
  const opcionesLote = (productoId) => (items.find((l) => String(l.productoId) === String(productoId))?.lotes || [])
    .map((x) => ({ valor: x.id, texto: `Lote ${x.id} · disponible ${disponibles[x.id] ?? 0}${x.fechaCaducidad ? ` · caduca ${x.fechaCaducidad}` : ''}`, disponible: disponibles[x.id] ?? 0 }));
  if (!items.length) {
    await abrirDialogo({ titulo: `Devolver al proveedor (orden ${ordenId})`, soloCerrar: true, mensaje: 'Esta orden no tiene mercadería recibida para devolver.' });
    return null;
  }
  const r = await abrirDialogo({
    titulo: `Devolver al proveedor (orden ${ordenId})`, textoConfirmar: 'Registrar devolución',
    mensaje: 'Sale del stock al costo del lote y queda una nota de crédito a favor del gimnasio.',
    ...(errorLotes ? { contenido: `<p class="alert alert-warning py-2 mb-0" role="alert">${escapar(errorLotes)} El disponible de los lotes puede no ser exacto.</p>` } : {}),
    campos: [
      { nombre: 'productoId', etiqueta: 'Producto', tipo: 'select', requerido: true, opciones: [{ valor: '', texto: 'Selecciona un producto' }, ...items.map((l) => ({ valor: l.productoId, texto: `${l.producto || l.productoId} (recibido ${l.recibido})` }))] },
      { nombre: 'loteId', etiqueta: 'Lote', tipo: 'select', requerido: true, opciones: [{ valor: '', texto: 'Primero elige el producto' }] },
      { nombre: 'cantidad', etiqueta: 'Cantidad', tipo: 'number', paso: '1', min: 1, requerido: true },
      { nombre: 'numComprobanteProveedor', etiqueta: 'Número de nota del proveedor (opcional)', maxlength: 30 },
      { nombre: 'motivo', etiqueta: 'Motivo', tipo: 'textarea', requerido: true, maxlength: 200 }
    ],
    alPreparar: (form) => {
      const producto = form.querySelector('[name="productoId"]');
      const lote = form.querySelector('[name="loteId"]');
      producto.addEventListener('change', () => {
        const ops = opcionesLote(producto.value);
        lote.innerHTML = `<option value="">${ops.length ? 'Selecciona el lote' : 'Primero elige el producto'}</option>${ops.map((o) => `<option value="${escapar(o.valor)}">${escapar(o.texto)}</option>`).join('')}`;
      });
    },
    validarExtra: (_, v) => {
      const disponible = disponibles[v.loteId] ?? 0;
      if (Number(v.cantidad) > disponible) return { campo: 'cantidad', mensaje: `El lote tiene ${disponible} disponibles.` };
      if (String(v.motivo || '').trim().length < 3) return { campo: 'motivo', mensaje: 'Escribe el motivo (mínimo 3 caracteres).' };
      return null;
    },
    alConfirmar: (v) => notasCreditoModel.devolverCompra(ordenId, {
      motivo: v.motivo.trim(),
      ...(v.numComprobanteProveedor?.trim() ? { numComprobanteProveedor: v.numComprobanteProveedor.trim() } : {}),
      items: [{ productoId: String(v.productoId), loteId: Number(v.loteId), cantidad: Number(v.cantidad) }]
    })
  });
  if (!r) return null;
  const nota = datos(r.resultado);
  await mostrarNota(nota, `Devolución registrada. Crédito a favor del gimnasio: ${formatearPrecio(num(nota.saldo))}.`);
  return `Devolución al proveedor registrada (nota ${nota.numComprobante || nota.id}).`;
}
