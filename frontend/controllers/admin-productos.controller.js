import { adminModel } from '../models/admin.model.js';
import { mostrarMensaje } from './validacion.controller.js';
import { confirmarAccion } from './dialogo.controller.js';
import { escapar, imagenProductoHtml, urlImagenValida, rutaArchivo } from '../views/componentes.view.js';
import { imagenProducto, rutaImagen } from '../models/presentacion.model.js';
import { stockTexto, caducidadProductoHtml, esFefo } from '../views/lista-api.view.js';
import { paginacionAdmin } from '../views/admin.view.js';
import { comprasModel } from '../models/fase2.model.js';

const s = (x)=>document.querySelector(x);
const money = (n)=> `$${Number(n||0).toFixed(2)}`;
let pagina = 1;
let totalPages = 1;
let orden = 'caducidad';
let productosListados = [];
const respaldoProducto = (id) => rutaImagen(imagenProducto(id));
// Producto nuevo desde el catálogo del proveedor (A3): el mismo formulario, sin precio de venta y con el costo pactado.
const PROVEEDOR_NUEVO = new URLSearchParams(location.search).get('nuevoDeProveedor') || '';
const FUERA_DE_CATALOGO = ['precio', 'stock', 'motivoAjuste', 'fechaCaducidad', 'publicarWeb', 'estado'];
function aplicarModoCatalogo(activo){
  const f=s('#formulario-producto'); if(!f) return;
  FUERA_DE_CATALOGO.forEach((nombre) => { const el=f.querySelector(`[name="${nombre}"]`); if(!el) return; el.disabled=activo; const col=el.closest('[class*="col-"]'); if(col && !col.hasAttribute('data-campo-caducidad')) col.hidden=activo; });
  if(activo) f.dataset.modo='catalogo';
  actualizarCaducidad();
  f.querySelectorAll('[data-campo-catalogo]').forEach((col) => { col.hidden=!activo; col.querySelectorAll('input').forEach((el) => { el.disabled=!activo; }); });
  const costo=f.querySelector('#costoUnit'); const etiqueta=f.querySelector('label[for="costoUnit"]');
  if(costo){ costo.required=activo; costo.min=activo?'0':''; }
  if(etiqueta) etiqueta.textContent = activo ? 'Costo pactado (sin IVA) *' : 'Costo unitario';
  // El servidor exige stockMin al crear desde el catálogo: en este modo es obligatorio.
  const minimo=f.querySelector('#stockMin'); const etiquetaMinimo=f.querySelector('label[for="stockMin"]');
  if(minimo) minimo.required=activo;
  if(etiquetaMinimo) etiquetaMinimo.textContent = activo ? 'Stock mínimo *' : 'Stock mínimo';
  const aviso=s('[data-aviso-catalogo]');
  if(aviso){ aviso.hidden=!activo; aviso.innerHTML = activo ? `Se crea con stock 0, sin publicar en la web y con precio de venta igual al costo pactado (temporal). <a href="compras.html?catalogo=${encodeURIComponent(PROVEEDOR_NUEVO)}">Volver al catálogo del proveedor</a>` : ''; }
  if(activo){ f.dataset.modo='catalogo'; s('#titulo-form').textContent=`Producto nuevo del proveedor ${PROVEEDOR_NUEVO}`; }
}

export async function iniciarProductosAdmin(){
  if (document.body.dataset.pagina !== 'productos-admin') return;
  await Promise.all([cargarCategorias(), cargarUnidades()]);
  await listar();
  s('#formulario-producto')?.addEventListener('submit', onSubmit);
  s('[data-nuevo-producto]')?.addEventListener('click', ()=> resetForm());
  s('[data-tabla-productos]')?.addEventListener('click', onTablaClick);
  enlazarImagen();
  s('[data-paginacion-productos]')?.addEventListener('click', (e)=>{
    const boton = e.target.closest('[data-page]');
    if (!boton || boton.disabled) return;
    pagina = Number(boton.dataset.page) || 1;
    listar();
  });
  s('#filtro-estado')?.addEventListener('change', ()=>{ pagina = 1; listar(); });
  s('#filtro-orden')?.addEventListener('change', ()=>{ pagina = 1; orden = s('#filtro-orden')?.value || 'caducidad'; listar(); });
  s('#controlaCaducidad')?.addEventListener('change', actualizarCaducidad);
  if (PROVEEDOR_NUEVO) { aplicarModoCatalogo(true); s('#nombre')?.focus(); }
}

async function cargarCategorias(){
  try{ const cats = await adminModel.categorias(); const sel=s('#categoriaId'); if(sel) sel.innerHTML = `<option value="">Selecciona</option>` + (cats||[]).map(c=>`<option value="${escapar(c.id)}">${escapar(c.descripcion||c.nombre||c.id)}</option>`).join(''); }
  catch(error){ const sel=s('#categoriaId'); if(sel){ let aviso=document.getElementById('categoriaId-carga'); if(!aviso){ aviso=document.createElement('p'); aviso.id='categoriaId-carga'; aviso.className='form-text text-danger-emphasis mb-0'; aviso.setAttribute('role','alert'); sel.insertAdjacentElement('afterend', aviso); sel.setAttribute('aria-describedby', [sel.getAttribute('aria-describedby'), aviso.id].filter(Boolean).join(' ')); } aviso.textContent = `No se pudieron cargar las categorías: ${error?.mensaje || 'intenta de nuevo más tarde'}.`; } }
}

async function cargarUnidades(){
  const sel = s('#unidadMedidaId');
  if (!sel) return;
  try {
    const ops = await adminModel.tablaOpciones('unidad_medida');
    const lista = Array.isArray(ops) ? ops : (ops?.data || []);
    if (!lista.length) return;
    sel.innerHTML = lista.map((o) => {
      const valor = o.valor ?? o.value ?? o.id ?? '';
      const texto = o.texto ?? o.label ?? o.descripcion ?? o.nombre ?? valor;
      return `<option value="${escapar(valor)}">${escapar(texto)}</option>`;
    }).join('');
    if (![...sel.options].some((o) => o.value === 'UND')) sel.insertAdjacentHTML('afterbegin', '<option value="UND">Unidad</option>');
  } catch { /* Se conserva la unidad por defecto. */ }
}

function actualizarCaducidad(){
  const activa = Boolean(s('#controlaCaducidad')?.checked);
  const catalogo = s('#formulario-producto')?.dataset.modo === 'catalogo';
  document.querySelectorAll('[data-campo-caducidad]').forEach((nodo) => { nodo.hidden = !activa || (catalogo && Boolean(nodo.querySelector('#fechaCaducidad'))); });
}

async function listar(){
  const tbody = s('[data-tabla-productos] tbody') || s('[data-tabla-productos]');
  const filtro = s('#filtro-estado')?.value;
  const region = s('#mensaje-productos');
  if(tbody) tbody.setAttribute('aria-busy','true');
  try{
    const params = { page: pagina, limit: 20 };
    if (orden === 'caducidad') params.orden = 'caducidad';
    if (filtro && !['porCaducar', 'caducados'].includes(filtro)) params.estado = filtro;
    const res = await adminModel.productos(params);
    let lista = res?.data || res || [];
    const diasCaducidad = (p) => (p.diasParaCaducar === null || p.diasParaCaducar === undefined || p.diasParaCaducar === '' ? NaN : Number(p.diasParaCaducar));
    if (filtro === 'porCaducar') lista = lista.filter((p) => diasCaducidad(p) >= 0 && diasCaducidad(p) <= 30);
    if (filtro === 'caducados') lista = lista.filter((p) => diasCaducidad(p) < 0);
    if (orden === 'caducidad') lista = [...lista].sort((a, b) => String(a.proximaCaducidad || '9999').slice(0, 10).localeCompare(String(b.proximaCaducidad || '9999').slice(0, 10)) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
    else lista = [...lista].sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
    productosListados = lista;
    const paginacion = res?.pagination || {};
    totalPages = paginacion.totalPages || 1;
    pagina = paginacion.page || pagina;
    if(tbody) tbody.innerHTML = lista.length ? lista.map(p=>{
      return `<tr><th scope="row"><div class="d-flex align-items-center gap-2">${imagenProductoHtml({ nombre: p.nombre, imagenUrl: p.imagenUrl, respaldo: respaldoProducto(p.id), clase: 'pf-img-mini', ancho: 40, alto: 40 })}<div>${escapar(p.nombre)}<div class="small text-body-secondary">${escapar(p.id)}</div>${p.revisarPrecio === true ? '<span class="badge text-bg-warning">Revisar precio de venta</span>' : ''}</div></div></th><td>${escapar(p.categoria?.descripcion||p.categoria||p.categoriaId||'')}</td><td>${money(p.precio)}</td><td>${money(p.precioConIva ?? p.precio)}</td><td>${stockTexto(p)}</td><td>${caducidadProductoHtml(p)}</td><td>${esFefo(p) ? 'FEFO' : 'FIFO'}</td><td>${p.estado==='A'?'A la venta':p.estado==='P'?'Pendiente':'Inactivo'}</td><td>${p.publicarWeb==='S'||p.publicarWeb===true?'Sí':'No'}</td><td class="pf-celda-acciones"><button class="btn btn-outline-primary btn-sm" data-editar="${escapar(p.id)}" aria-label="Editar producto ${escapar(p.nombre)} (${escapar(p.id)})">Editar</button> <button class="btn btn-outline-danger btn-sm" data-desactivar="${escapar(p.id)}" aria-label="Desactivar producto ${escapar(p.nombre)} (${escapar(p.id)})" ${p.estado==='I'?'disabled':''}>Desactivar</button></td></tr>`;
    }).join('') : '<tr><td colspan="10" class="text-center text-body-secondary">No hay productos.</td></tr>';
    const cont = s('[data-paginacion-productos]');
    if (cont) cont.innerHTML = paginacionAdmin({ page: pagina, totalPages });
  }catch(e){ mostrarMensaje(region, e.mensaje||'No se pudieron cargar los productos.', 'error'); }
  finally{ if(tbody) tbody.setAttribute('aria-busy','false'); }
}

function resetForm(){
  const f=s('#formulario-producto'); if(!f) return;
  f.reset();
  delete f.dataset.idOriginal;
  delete f.dataset.stockOriginal;
  f.dataset.modo='crear';
  f.querySelector('#id').readOnly=false;
  const unidad = f.querySelector('#unidadMedidaId');
  if (unidad) unidad.value = 'UND';
  s('#titulo-form').textContent='Agregar producto';
  aplicarModoCatalogo(false);
  actualizarCaducidad();
  actualizarVistaImagen();
}

async function onTablaClick(e){
  const btnE = e.target.closest('[data-editar]'); const btnD = e.target.closest('[data-desactivar]');
  if(btnE){
    const id = btnE.dataset.editar;
    try{
      const res = await adminModel.producto(id);
      const p = res?.data || res;
      const f=s('#formulario-producto'); f.dataset.modo='editar'; f.dataset.idOriginal=id; f.dataset.stockOriginal=String(p?.stock ?? '');
      const listado = productosListados.find((x) => String(x.id) === String(id));
      f.querySelector('#imagenUrl').value = p?.imagenUrl ?? listado?.imagenUrl ?? '';
      for(const [k,v] of Object.entries(p||{})){ const el=f.querySelector(`[name="${k}"]`); if(!el) continue; if(el.type==='checkbox') el.checked = v==='S'||v===true; else el.value = v ?? ''; }
      f.querySelector('#id').readOnly=true; s('#titulo-form').textContent=`Editar ${p?.nombre||id}`;
      actualizarCaducidad();
      actualizarVistaImagen();
      f.scrollIntoView({behavior:'smooth'});
    }catch(err){ mostrarMensaje(s('#mensaje-productos'), err.mensaje||'No se pudo cargar el producto.', 'error'); }
  }
  if(btnD){
    const id = btnD.dataset.desactivar; if(!await confirmarAccion({ titulo: 'Desactivar producto', mensaje: `¿Desactivar el producto ${id}? Dejará de mostrarse en la tienda.`, textoConfirmar: 'Desactivar' })) return;
    try{ await adminModel.desactivarProducto(id); mostrarMensaje(s('#mensaje-productos'),'Producto desactivado.','exito'); await listar(); }
    catch(err){ mostrarMensaje(s('#mensaje-productos'), err.mensaje||'No se pudo desactivar.', 'error'); }
  }
}

function val(f,name){ const el=f.querySelector(`[name="${name}"]`); if(!el) return undefined; if(el.type==='checkbox') return el.checked ? 'S':'N'; return el.value===''?undefined:el.value; }

async function onSubmit(e){
  e.preventDefault(); const f=e.currentTarget; const region=s('#mensaje-productos');
  if (f.dataset.modo==='catalogo') {
    const datos = { id: val(f,'id'), nombre: val(f,'nombre'), categoriaId: val(f,'categoriaId'), unidadMedidaId: val(f,'unidadMedidaId')||'UND', contenido: val(f,'contenido'), talla: val(f,'talla'), descripcion: val(f,'descripcion'),
      stockMin: val(f,'stockMin')!==undefined?Number(val(f,'stockMin')):undefined, pagaIva: val(f,'pagaIva'), controlaCaducidad: val(f,'controlaCaducidad'), diasAlertaCad: val(f,'diasAlertaCad')?Number(val(f,'diasAlertaCad')):undefined,
      imagenUrl: urlImagenValida(f.querySelector('#imagenUrl')?.value || '') ?? undefined,
      costoUnit: val(f,'costoUnit')!==undefined?Number(val(f,'costoUnit')):undefined, codigoProveedor: val(f,'codigoProveedor'), cantidadMinima: val(f,'cantidadMinima')?Number(val(f,'cantidadMinima')):undefined };
    Object.keys(datos).forEach(k=> datos[k]===undefined && delete datos[k]);
    if (datos.costoUnit === undefined) { mostrarMensaje(region, 'Escribe el costo pactado con el proveedor.', 'error'); f.querySelector('#costoUnit')?.focus(); return; }
    if (datos.stockMin === undefined) { mostrarMensaje(region, 'Escribe el stock mínimo del producto.', 'error'); f.querySelector('#stockMin')?.focus(); return; }
    try {
      const creado = await comprasModel.productoNuevo(PROVEEDOR_NUEVO, datos);
      const p = creado?.data || creado;
      f.reset(); aplicarModoCatalogo(true); actualizarCaducidad(); actualizarVistaImagen();
      mostrarMensaje(region, `Producto ${p?.nombre || ''} creado con stock 0 y agregado al catálogo del proveedor. Revisa su precio de venta antes de publicarlo.`, 'exito');
      await listar();
    } catch(err) { mostrarMensaje(region, err.mensaje||'No se pudo crear el producto.', 'error'); }
    return;
  }
  const body = {
    id: val(f,'id'), nombre: val(f,'nombre'), categoriaId: val(f,'categoriaId'), unidadMedidaId: val(f,'unidadMedidaId')||'UND',
    contenido: val(f,'contenido'), talla: val(f,'talla'), precio: val(f,'precio')?Number(val(f,'precio')):undefined,
    pagaIva: val(f,'pagaIva'), stock: val(f,'stock')!==undefined?Number(val(f,'stock')):undefined,
    stockMin: val(f,'stockMin')!==undefined?Number(val(f,'stockMin')):undefined, costoUnit: val(f,'costoUnit')?Number(val(f,'costoUnit')):undefined,
    motivoAjuste: val(f,'motivoAjuste'), controlaCaducidad: val(f,'controlaCaducidad'), diasAlertaCad: val(f,'diasAlertaCad')?Number(val(f,'diasAlertaCad')):undefined,
    fechaCaducidad: val(f,'fechaCaducidad'), publicarWeb: val(f,'publicarWeb'), estado: val(f,'estado'), descripcion: val(f,'descripcion'),
    imagenUrl: urlImagenValida(f.querySelector('#imagenUrl')?.value || '') ?? (f.dataset.modo==='editar' ? null : undefined)
  };
  Object.keys(body).forEach(k=> body[k]===undefined && delete body[k]);
  const stockOriginal = f.dataset.stockOriginal;
  const stockAumenta = body.stock !== undefined && (stockOriginal === undefined || body.stock > Number(stockOriginal));
  if (body.controlaCaducidad === 'S' && stockAumenta && !body.fechaCaducidad) {
    mostrarMensaje(region, 'Escribe la fecha de caducidad del lote que entra.', 'error');
    return;
  }
  try{
    if (f.dataset.modo==='editar'){ await adminModel.editarProducto(f.dataset.idOriginal || body.id, body); mostrarMensaje(region,'Producto actualizado.','exito'); }
    else { await adminModel.crearProducto(body); mostrarMensaje(region,'Producto creado.','exito'); }
    resetForm(); await listar();
  }catch(err){ mostrarMensaje(region, err.mensaje||'No se pudo guardar el producto.', 'error'); }
}

if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', iniciarProductosAdmin); else iniciarProductosAdmin();

// Enlace de la imagen: vista previa al escribir, aviso si no carga y botón para quitarla.
function actualizarVistaImagen(){
  const f=s('#formulario-producto'); const vista=s('[data-vista-imagen]'); const aviso=s('[data-imagen-error]'); const campo=s('#imagenUrl');
  if(!f||!vista||!campo) return;
  const url = urlImagenValida(campo.value);
  const respaldo = rutaArchivo(respaldoProducto(f.querySelector('#id')?.value || ''));
  vista.alt = f.querySelector('#nombre')?.value || 'Vista previa de la imagen del producto';
  campo.removeAttribute('aria-invalid');
  aviso.hidden = true;
  vista.dataset.probando = url || '';
  vista.src = url || respaldo;
  s('[data-quitar-imagen]').disabled = !campo.value;
}
function enlazarImagen(){
  const vista=s('[data-vista-imagen]'); const campo=s('#imagenUrl'); if(!vista||!campo) return;
  campo.addEventListener('input', actualizarVistaImagen);
  s('#nombre')?.addEventListener('input', () => { vista.alt = s('#nombre').value || 'Vista previa de la imagen del producto'; });
  vista.addEventListener('error', () => {
    if (!vista.dataset.probando) return;
    vista.dataset.probando = '';
    s('[data-imagen-error]').hidden = false;
    campo.setAttribute('aria-invalid', 'true');
    vista.src = rutaArchivo(respaldoProducto(s('#id')?.value || ''));
  });
  s('[data-quitar-imagen]')?.addEventListener('click', () => { campo.value=''; actualizarVistaImagen(); campo.focus(); });
  actualizarVistaImagen();
}
