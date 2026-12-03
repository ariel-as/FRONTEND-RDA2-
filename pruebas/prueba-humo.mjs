/**
 * Prueba de humo en navegador (Chromium con Playwright).
 *
 * Sirve frontend/ en un puerto local, simula la API (sin tocar el backend real)
 * y abre cada página con sesiones de ADM, REC, CON y cliente. Falla si:
 * - hay errores de JavaScript o módulos que no cargan;
 * - una página no tiene exactamente un h1 visible;
 * - una pantalla sin permiso hace peticiones a la API;
 * - fallan los recorridos clave: menú por rol, diálogo propio con Escape y
 *   retorno de foco, validación del comprobante en pedidos y checkout;
 * - fallan los recorridos de la fase 3, el diseño adaptable, los temas,
 *   las reglas de axe-core o las rutas sin parámetros inválidos.
 *
 * Ejecutar con: node pruebas/prueba-humo.mjs
 */
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const raizRepo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontend = join(raizRepo, 'frontend');
const BASE_API = (/API_URL_LOCAL\s*=\s*'([^']+)'/.exec(readFileSync(join(frontend, 'models/config.js'), 'utf8')) || [])[1];
const axeSource = readFileSync(join(raizRepo, 'node_modules/axe-core/axe.min.js'), 'utf8');
const PUERTO = 5600 + Math.floor(Math.random() * 300);
const SITIO = `http://127.0.0.1:${PUERTO}/`;

const USUARIOS = {
  ADM: { id: 1, login: 'adm@pf.ec', rol: 'admin', roles: ['ADM'] },
  REC: { id: 2, login: 'rec@pf.ec', rol: 'staff', roles: ['REC'], permisos: ['resumen:ver', 'gimnasio:leer', 'catalogos:leer', 'empleados:leer', 'asistencia:marcar', 'clientes:leer', 'clientes:editar', 'planes:leer', 'inscripciones:leer', 'inscripciones:gestionar', 'entradas:gestionar', 'aforo:ver', 'clases:leer', 'rutinas:leer', 'aliados:leer', 'aliados:cobrar', 'inventario:leer', 'pedidos:leer', 'pedidos:gestionar', 'ventas:leer', 'ventas:crear', 'facturas:leer', 'facturas:generar', 'caja:operar', 'caja:leer', 'mensajes:gestionar', 'reportes:clientes', 'reportes:entradas'] },
  ENT: { id: 5, empleadoId: 5, login: 'ent@pf.ec', rol: 'staff', roles: ['ENT'], permisos: ['*'], nombre: 'Elena', cedula: '1712345676', correo: 'ent@pf.ec' },
  REC_SIN_PERMISOS: { id: 3, login: 'rec2@pf.ec', rol: 'staff', roles: ['REC'] },
  CON: { id: 4, login: 'con@pf.ec', rol: 'staff', roles: ['CON'], permisos: ['resumen:ver', 'gimnasio:leer', 'catalogos:leer', 'empleados:leer', 'asistencia:reporte', 'clientes:leer', 'planes:leer', 'inscripciones:leer', 'aliados:leer', 'aliados:cobrar', 'inventario:leer', 'compras:leer', 'pedidos:leer', 'ventas:leer', 'facturas:leer', 'facturas:generar', 'facturas:sri', 'caja:leer', 'caja:cierre', 'reportes:clientes', 'reportes:entradas', 'reportes:todos', 'tablas:leer'] },
  CLI: { id: 9, login: 'cli@pf.ec', rol: 'user', roles: ['CLI'], nombre: 'Ana', cedula: '1710034065', correo: 'cli@pf.ec' }
};
const PEDIDOS = [
  { id: 11, estado: 'P', metodoPago: 'EF', total: 20, createdAt: '2026-11-20T10:00:00Z', usuario: { login: 'c@x' }, detalles: [] },
  { id: 12, estado: 'R', metodoPago: 'TR', refTransferencia: 'ABC123', total: 30, createdAt: '2026-11-20T10:00:00Z', usuario: { login: 'c@x' }, detalles: [] },
  { id: 13, estado: 'C', metodoPago: 'TR', total: 40, createdAt: '2026-11-20T10:00:00Z', usuario: { login: 'c@x' }, detalles: [] },
  { id: 14, estado: 'P', metodoPago: 'TR', total: 25, createdAt: '2026-11-20T10:00:00Z', usuario: { login: 'c@x' }, detalles: [] }
];
const LOTES_FASE3 = [
  { id: 'L-001', productoId: 'PF0001', producto: { nombre: 'Barra Proteica' }, categoriaId: 'C1', cantidad: 18, cantidadDisponible: 18, fechaIngreso: '2026-11-01', fechaCaducidad: '2026-12-20', diasParaCaducar: 25, metodoSalida: 'FEFO', estado: 'D' },
  { id: 'L-002', productoId: 'PF0002', producto: { nombre: 'Aceite de coco' }, categoriaId: 'C2', cantidad: 4, cantidadDisponible: 4, fechaIngreso: '2026-09-01', fechaCaducidad: '2026-11-10', diasParaCaducar: -15, metodoSalida: 'FEFO', estado: 'B' },
  { id: 'L-003', productoId: 'PF0003', producto: { nombre: 'Camiseta PF' }, categoriaId: 'C3', cantidad: 30, cantidadDisponible: 30, fechaIngreso: '2026-10-01', fechaCaducidad: '', diasParaCaducar: null, metodoSalida: 'FIFO', estado: 'A' }
];
const PRODUCTOS_FASE3 = [
  { id: 'PF0001', codigo: 'PF0001', nombre: 'Barra Proteica', categoriaId: 'C1', tipoInventario: 'FEFO', proximaCaducidad: '2026-12-20', diasParaCaducar: 25, stock: 18, stockMin: 8, estado: 'A' },
  { id: 'PF0002', codigo: 'PF0002', nombre: 'Aceite de coco', categoriaId: 'C2', tipoInventario: 'FEFO', proximaCaducidad: '2026-11-10', diasParaCaducar: -15, stock: 4, stockMin: 6, estado: 'A' },
  { id: 'PF0003', codigo: 'PF0003', nombre: 'Camiseta PF', categoriaId: 'C3', tipoInventario: 'FIFO', proximaCaducidad: '', diasParaCaducar: null, stock: 2, stockMin: 5, estado: 'A' }
];
const RUTINA_FASE3 = {
  cedula: '1712345675', nombre: 'Ana Pérez', correo: 'ana@pf.ec', nivel: 'Intermedio', nivelId: 'INT',
  planActivo: { id: 'M1', nombre: 'Plan 4 sesiones', incluyeRutina: true, fechaFin: '2026-12-31' },
  rutinaVigente: { id: 9001, objetivo: 'Tonificar', nivel: 'Intermedio', nivelId: 'INT', fechaInicio: '2026-11-25', fechaFin: '2026-12-23', entrenador: 'Entrenador', empleadoId: 5, detalle: { dias: [{ dia: 'Lunes', filas: [{ ejercicio: 'Sentadilla', series: '3', repeticiones: '12', descanso: '60 s', nota: '' }] }, { dia: 'Miércoles', filas: [{ ejercicio: 'Zancadas', series: '3', repeticiones: '10', descanso: '60 s', nota: '' }] }] } }
};
function plantillaFase3(nivel) {
  const e = (nombre, grupo, series, repeticiones, tiempo) => ({ nombre, grupo, series, repeticiones, tiempo, descanso: '90s', nota: '' });
  return { editable: true, dias: [
    { nombre: `Día 1 · Torso ${nivel}`, ejercicios: [e('Press banca', 'Pecho', 3, 12, null), e('Remo con barra', 'Espalda', 3, 10, null)] },
    { nombre: `Día 2 · Pierna ${nivel}`, ejercicios: [e('Sentadilla', 'Piernas', 4, 10, null), e('Plancha', 'Core', 3, null, 45)] }
  ] };
}
const RUTINA_CLIENTE_FASE3 = {
  id: 9001, objetivo: 'Tonificar', nivel: 'INT', fechaInicio: '2026-11-25', fechaFin: '2026-12-23', entrenador: { nombre: 'Entrenador' },
  dias: [{ dia: 'Lunes', detalle: 'Sentadilla · 3 series · 12 repeticiones' }, { dia: 'Miércoles', detalle: 'Zancadas · 3 series · 10 repeticiones' }]
};

function respuestaSimulada(url, usuario, metodo = 'GET') {
  const ruta = new URL(url).pathname.replace(/^.*\/api\/v1/, '');
  if (ruta === '/auth/me') return usuario;
  if (ruta === '/salud') return { status: 'ok' };
  if (ruta === '/admin/resumen') return { productosActivos: 3, bajoStock: 2, porCaducar: 1, caducados: 1, rutinas: 1 };
  if (ruta === '/admin/aforo') return { personasAdentro: 12, aforoMax: 40 };
  if (ruta === '/pedidos' || ruta === '/pedidos/mis-pedidos') return { data: PEDIDOS, pagination: { page: 1, totalPages: 1, total: 3 } };
  if (ruta === '/admin/inscripciones') return { data: [{ id: 77, plan: 'Plan mensual con acompañante', membresiaId: 'M2', titular: { nombre: 'Ana Pérez Salazar', clienteId: '1712345675' }, fechaInicio: '2026-11-26', fechaFin: '2026-12-26', ingresosTotal: null, canal: 'W', total: 45, estado: 'P' }], pagination: { page: 1, totalPages: 1, total: 1 } };
  if (ruta === '/inscripciones/mis-inscripciones') return [{ id: 5, plan: 'Plan para 2 personas', fechaInicio: '2026-11-01', fechaFin: '2026-12-01', estado: 'A', valor: 60 }];
  if (ruta === '/membresias') return [{ id: 'MI2', nombre: 'Plan para 2 personas', personas: 2, precio: 60, precioConIva: 60, porcentajeIva: 0, beneficios: [] }];
  if (ruta === '/admin/membresias') return { data: [{ id: 'MI2', nombre: 'Plan para 2 personas', personas: 2, precio: 60, precioConIva: 60, porcentajeIva: 0, beneficios: [], enLaWeb: 'Sí', estado: 'A' }, { id: 'PD', nombre: 'Pase diario', personas: 1, precio: 3, precioConIva: 3, porcentajeIva: 0, beneficios: ['Entrada diaria'], enLaWeb: 'No', estado: 'A' }], pagination: { page: 1, totalPages: 1, total: 2 } };
  if (ruta === '/admin/inventario/lotes') return { data: LOTES_FASE3, pagination: { page: 1, totalPages: 1, total: 3 } };
  if (ruta === '/admin/productos') return { data: PRODUCTOS_FASE3, pagination: { page: 1, totalPages: 1, total: 3 } };
  if (ruta === '/admin/inventario/alertas') return { porCaducar: [LOTES_FASE3[0]], caducadosConUnidades: [LOTES_FASE3[1]], sinStockYMinimo: [PRODUCTOS_FASE3[2]] };
  if (ruta === '/admin/entradas') return { data: [{ id: 40, cliente: 'Consumidor final', fecha: '2026-11-25T10:00:00Z', metodoPago: 'EF', total: 3 }], pagination: { page: 1, totalPages: 1, total: 1 } };
  if (metodo === 'POST' && ruta === '/admin/entradas/pase-diario') return { id: 41, fecha: '2026-11-25T10:05:00Z', metodoPago: 'EF', total: 3 };
  if (/^\/admin\/clientes\/\d+\/acceso$/.test(ruta)) return { nombre: 'Ana Pérez', cliente: { nombre: 'Ana Pérez' } };
  if (ruta === '/admin/rutinas') return { data: [{ id: 9001, cliente: 'Ana Pérez', nivel: 'INT', fechaInicio: '2026-11-25', fechaFin: '2026-12-23', estado: 'Vigente', empleadoId: 5, detalle: RUTINA_FASE3.rutinaVigente.detalle }], pagination: { page: 1, totalPages: 1, total: 1 } };
  if (ruta === '/admin/rutinas/cliente/1712345676') return { ...RUTINA_FASE3, rutinaVigente: null };
  if (ruta === '/admin/rutinas/9001') return RUTINA_FASE3.rutinaVigente;
  if (ruta.startsWith('/admin/rutinas/cliente/')) return RUTINA_FASE3;
  if (ruta === '/admin/rutinas/ejercicios') return { data: [{ id: 1, nombre: 'Sentadilla', grupoMuscular: 'Piernas' }, { id: 2, nombre: 'Press banca', grupoMuscular: 'Pecho' }], pagination: { page: 1, totalPages: 1, total: 2 } };
  if (ruta === '/admin/rutinas/plantillas') { const nivel = new URL(url).searchParams.get('nivelId') || 'INT'; return { data: [{ id: nivel, nivelId: nivel, objetivo: 'Salud general', detalle: plantillaFase3(nivel) }], pagination: { page: 1, totalPages: 1, total: 1 } }; }
  if (ruta === '/rutinas/mi-rutina') return RUTINA_CLIENTE_FASE3;
  // Correcciones generales (B1-B8).
  if (ruta === '/gimnasio') return { nombre: 'Planeta Fitness', direccion: 'Calle de Prueba 123, Quito', telefono: '0991112222', correo: 'hola@pf.ec', horarios: [{ dia: 'Lunes a viernes', horaApertura: '06:00', horaCierre: '21:00', abierto: 'S' }], servicios: [] };
  if (ruta.startsWith('/admin/inventario/kardex/')) return { producto: { stock: 5 }, data: [{ id: 1, fecha: '2026-12-01T10:00:00Z', tipo: 'DCL', descripcion: 'Devolución de cliente', sentido: 'I', loteProductoId: 31, cantidad: 2, costoUnit: 3, saldoCantidad: 7 }, { id: 2, fecha: '2026-12-01T11:00:00Z', tipo: 'DPR', descripcion: 'Devolución a proveedor', sentido: 'E', loteProductoId: 31, cantidad: 1, costoUnit: 3, saldoCantidad: 6 }], pagination: { page: 1, totalPages: 1, total: 2 } };
  if (ruta === '/admin/notas-credito') return { data: [{ id: 1, tipo: 'C', tipoNombre: 'Cliente', numComprobante: '001-001-000000001', fecha: '2026-12-02T20:00:00Z', ventaId: 15, clienteId: '1712345675', cliente: 'Ana Pérez', motivo: 'Talla', subtotal: 20, valorIva: 3, total: 23, saldo: 23, estado: 'E', estadoNombre: 'Emitida' }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } };
  if (ruta === '/admin/tablas/proveedor/opciones') return [{ valor: '1790000000001', texto: 'Distribuidora de prueba' }];
  if (ruta === '/admin/proveedores/1790000000001/productos') return [{ proveedorId: '1790000000001', productoId: 'PF0001', codigo: 'PF0001', nombre: 'Guantes', costoUnit: 3.25, codigoProveedor: 'ABC-1', cantidadMinima: 2, estado: 'A', stock: 30 }, { proveedorId: '1790000000001', productoId: 'PF0002', codigo: 'PF0002', nombre: 'Toalla', costoUnit: 1.5, codigoProveedor: null, cantidadMinima: null, estado: 'A', stock: 10 }];
  if (/\/meta$/.test(ruta)) return { columnas: [{ nombre: 'id', tipo: 'String', esId: true }, { nombre: 'nombre', tipo: 'String' }], idCampos: ['id'] };
  if (/\/opciones$/.test(ruta)) return [];
  if (ruta.startsWith('/admin/tablas')) return { data: [{ id: '1', nombre: 'Registro' }], pagination: { page: 1, totalPages: 1 } };
  if (ruta.startsWith('/admin/facturas')) return { data: [{ id: 1, numero: '001-001-000000001', cliente: 'Ana Pérez', total: 12, estado: 'P' }], pagination: { page: 1, totalPages: 1, total: 1 } };
  return { data: [] };
}

const paginas = (carpeta) => readdirSync(join(frontend, carpeta)).filter((a) => a.endsWith('.html')).map((a) => `${carpeta}/${a}`);
const servidor = spawn(process.execPath, [join(raizRepo, 'pruebas/servidor.mjs'), String(PUERTO)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const navegador = await chromium.launch();
let fallos = 0;

async function visitar(rol, pagina, comprobacion) {
  const contexto = await navegador.newContext();
  const page = await contexto.newPage();
  const llamadas = [];
  const cuerpos = [];
  const errores = [];
  const rutasMal = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errores.push(m.text()); });
  await contexto.route(`${BASE_API}/**`, async (route) => {
    const u = new URL(route.request().url());
    const ruta = u.pathname.replace(/^.*\/api\/v1/, '');
    const metodo = route.request().method();
    llamadas.push(`${metodo} ${ruta}${u.search}`);
    const enviado = route.request().postData();
    if (enviado) cuerpos.push({ metodo, ruta, cuerpo: JSON.parse(enviado) });
    if (metodo === 'PUT' && ruta === '/admin/rutinas/9001' && enviado?.includes('FORZAR400')) {
      await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ mensaje: 'Datos inválidos.', detalles: [{ campo: 'detalle.dias[1].ejercicios[0].tiempo', mensaje: 'El tiempo es un número entero de 1 a 3600 segundos.' }] }) });
      return;
    }
    if (ruta === '/admin/productos' && (u.searchParams.has('porCaducar') || u.searchParams.get('orden') === 'nombre')) rutasMal.push(`${ruta}: parámetros no aceptados`);
    if (ruta === '/admin/inventario/lotes' && [...u.searchParams].some(([nombre, valor]) => ['tipoInventario', 'caducidadDesde', 'caducidadHasta'].includes(nombre) || valor === '')) rutasMal.push(`${ruta}: parámetros no aceptados`);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(respuestaSimulada(u.href, USUARIOS[rol], metodo)) });
  });
  const usuario = USUARIOS[rol];
  await contexto.addInitScript((u) => {
    sessionStorage.setItem('pf_servidor_listo', 'true');
    if (u) { sessionStorage.setItem('usuario', JSON.stringify(u)); sessionStorage.setItem('pf_token', JSON.stringify('prueba.sin.firma')); }
  }, usuario || null);
  let detalle = '';
  try {
    await page.goto(SITIO + pagina, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const h1 = await page.evaluate(() => [...document.querySelectorAll('h1')].filter((h) => h.offsetParent !== null).length);
    if (h1 !== 1) detalle += ` h1 visibles: ${h1};`;
    if (comprobacion) {
      const r = await comprobacion(page, llamadas, cuerpos);
      if (r !== true) detalle += ` ${r}`;
    }
  } catch (error) {
    detalle += ` ${error.message.split('\n')[0]}`;
  }
  if (rutasMal.length) detalle += ` rutas: ${rutasMal.join(' | ')}`;
  if (errores.length) detalle += ` errores JS: ${errores.join(' | ')}`;
  const ok = !detalle;
  if (!ok) fallos += 1;
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${String(rol ?? 'sin sesión').padEnd(16)} ${pagina}${ok ? '' : ' ->' + detalle}`);
  await contexto.close();
}

async function revisarFase3(page, llamadas, esperados = []) {
  const problemas = [];
  for (const ancho of [1440, 375]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    for (const tema of ['claro', 'oscuro']) {
      await page.evaluate((valor) => {
        document.documentElement.setAttribute('data-tema', valor);
        document.documentElement.setAttribute('data-bs-theme', valor === 'claro' ? 'light' : 'dark');
      }, tema);
      await page.waitForTimeout(60);
      const desborde = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
      if (desborde > 2) problemas.push(`desborde ${ancho}px/${tema}: ${desborde}px`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const tablasCortadas = await page.evaluate(() => [...document.querySelectorAll('table')].filter((t) => {
    const contenedor = t.parentElement || t;
    return t.scrollWidth > contenedor.clientWidth + 2 && getComputedStyle(contenedor).overflowX === 'visible';
  }).length);
  if (tablasCortadas) problemas.push(`tablas cortadas: ${tablasCortadas}`);
  const texto = await page.evaluate(() => document.body.innerText);
  const faltan = esperados.filter((fragmento) => !texto.includes(fragmento));
  if (faltan.length) problemas.push(`texto ausente: ${faltan.join(', ')}`);
  if (llamadas.some((llamada) => /\s[45]\d\d$|\s5\d\d$/.test(llamada))) problemas.push('respuestas 4xx/5xx');
  await page.addScriptTag({ content: axeSource });
  const violaciones = await page.evaluate(async () => {
    const resultado = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return resultado.violations.map((v) => `${v.id}:${v.nodes.length}`);
  });
  if (violaciones.length) problemas.push(`axe: ${violaciones.join(', ')}`);
  return problemas.length ? problemas.join('; ') : true;
}

for (const pagina of paginas('admin').filter((p) => !p.endsWith('login.html'))) {
  for (const rol of ['ADM', 'REC', 'CON']) await visitar(rol, pagina);
}
await visitar(null, 'admin/login.html');
for (const pagina of [...paginas('cliente'), 'index.html']) await visitar('CLI', pagina);

await visitar('REC', 'admin/usuarios.html', async (page, llamadas) => {
  const bloqueada = await page.locator('section[data-sin-acceso]').count();
  return (bloqueada === 1 && llamadas.length === 0) || `pantalla sin permiso: bloqueada=${bloqueada}, llamadas=${llamadas.join(',')}`;
});
await visitar('REC_SIN_PERMISOS', 'admin/pedidos.html', async (page, llamadas) => (llamadas.length === 0 && await page.locator('section[data-sin-acceso]').count() === 1) || `sin permisos del servidor: ${llamadas.join(',')}`);
await visitar('REC', 'admin/index.html', async (page) => {
  const enlaces = await page.locator('[data-menu-admin] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  return (!enlaces.includes('usuarios.html') && !enlaces.includes('tablas.html') && enlaces.includes('pedidos.html')) || `menú REC: ${enlaces.join(',')}`;
});
await visitar('ADM', 'admin/index.html', async (page) => (await page.locator('[data-menu-admin] .dropdown-toggle').count()) === 6 || 'ADM no ve los 6 grupos');

await visitar('ADM', 'admin/pedidos.html', async (page, llamadas) => {
  const boton = page.locator('[data-reportar="14"]');
  await boton.click();
  const dentro = await page.evaluate(() => { const d = document.querySelector('dialog.pf-dialogo'); return Boolean(d?.open && d.contains(document.activeElement)); });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const foco = await page.evaluate(() => !document.querySelector('dialog.pf-dialogo') && document.activeElement?.dataset.reportar === '14');
  await boton.click();
  await page.fill('dialog input[name="refTransferencia"]', 'AB');
  await page.click('[data-dialogo-confirmar]');
  const invalido = await page.locator('dialog [aria-invalid="true"]').count();
  await page.fill('dialog input[name="refTransferencia"]', 'ABCD-12');
  await page.click('[data-dialogo-confirmar]');
  await page.waitForTimeout(300);
  return (dentro && foco && invalido === 1 && llamadas.includes('PATCH /pedidos/14/estado')) || `dentro=${dentro} foco=${foco} invalido=${invalido}`;
});

await visitar('CLI', 'cliente/checkout.html', async (page) => {
  await page.evaluate(() => localStorage.setItem('carrito', JSON.stringify([{ id: 'PF0001', nombre: 'Producto', precio: 10, cantidad: 1, stock: 5, tipo: 'producto' }])));
  await page.reload();
  await page.waitForTimeout(500);
  if (!(await page.locator('#formulario-checkout').isVisible())) return true;
  await page.check('input[name="metodoPago"][value="TR"]');
  const requerido = await page.locator('#refTransferencia').evaluate((e) => e.required && !e.disabled);
  return requerido || 'el comprobante no es obligatorio con transferencia';
});

const PANTALLAS_ADM_FASE3 = [
  ['admin/index.html', ['Productos a la venta']],
  ['admin/inventario.html', ['Barra Proteica']],
  ['admin/productos.html', ['Barra Proteica', 'Caducado']],
  ['admin/entradas.html', ['Cobrar pase diario']],
  ['admin/membresias.html', ['Pase diario']],
  ['admin/inscripciones.html', ['Inscripciones']],
  ['admin/facturas.html', ['Facturas']],
  ['admin/rutinas.html', ['Rutinas', 'Mis clientes con rutina']]
];
for (const [pagina, esperados] of PANTALLAS_ADM_FASE3) {
  await visitar('ADM', pagina, (page, llamadas) => revisarFase3(page, llamadas, esperados));
  await visitar('ENT', pagina, (page, llamadas) => revisarFase3(page, llamadas, esperados));
}
await visitar('CLI', 'cliente/mi-cuenta.html', (page, llamadas) => revisarFase3(page, llamadas, ['Tonificar', 'Sentadilla']));

await visitar('ADM', 'admin/productos.html', async (page, llamadas) => {
  await page.selectOption('#filtro-estado', 'porCaducar');
  await page.selectOption('#filtro-orden', 'caducidad');
  await page.waitForTimeout(300);
  const porCaducar = await page.locator('tbody[data-tabla-productos] tr').count();
  await page.selectOption('#filtro-estado', 'caducados');
  await page.waitForTimeout(300);
  const caducados = await page.locator('tbody[data-tabla-productos] tr').count();
  await page.selectOption('#filtro-estado', 'A');
  await page.selectOption('#filtro-orden', 'nombre');
  await page.waitForTimeout(300);
  return (porCaducar === 1 && caducados === 1 && llamadas.some((l) => l.includes('orden=caducidad'))) || `porCaducar=${porCaducar} caducados=${caducados}`;
});

await visitar('ADM', 'admin/entradas.html', async (page, llamadas) => {
  await page.click('[data-pase-diario]');
  await page.waitForSelector('dialog.pf-dialogo[open]');
  await page.fill('dialog input[name="clienteId"]', '');
  await page.click('[data-dialogo-confirmar]');
  await page.waitForTimeout(300);
  return (llamadas.includes('POST /admin/entradas/pase-diario') && await page.locator('dialog [data-imprimir-pase]').isVisible()) || 'pase diario sin cédula no registrado';
});

await visitar('ADM', 'admin/entradas.html', async (page, llamadas) => {
  await page.click('[data-pase-diario]');
  await page.waitForSelector('dialog.pf-dialogo[open]');
  await page.fill('dialog input[name="clienteId"]', '1712345675');
  await page.waitForTimeout(250);
  const cliente = await page.locator('[data-cliente-pase]').innerText();
  await page.selectOption('dialog select[name="metodoPago"]', 'TR');
  await page.fill('dialog input[name="referencia"]', 'AB');
  await page.click('[data-dialogo-confirmar]');
  const invalido = await page.locator('dialog [aria-invalid="true"]').count();
  await page.fill('dialog input[name="referencia"]', 'AB-1234');
  await page.click('[data-dialogo-confirmar]');
  await page.waitForTimeout(300);
  return (cliente.includes('Ana Pérez') && invalido === 1 && llamadas.includes('POST /admin/entradas/pase-diario')) || `cliente=${cliente} invalido=${invalido}`;
});

await visitar('ADM', 'admin/inscripciones.html', async (page, llamadas) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.selectOption('#filtro-inscripcion-estado', 'P');
  await page.selectOption('#filtro-inscripcion-canal', 'W');
  await page.waitForTimeout(400);
  const filtrado = llamadas.some((l) => l.startsWith('GET /admin/inscripciones?') && l.includes('estado=P') && l.includes('canal=W'));
  const fila = page.locator('#pantalla-inscripciones tbody tr').first();
  const visibles = await fila.locator('.pf-celda-acciones button').evaluateAll((b) => b.map((x) => x.firstChild.textContent.trim()));
  const ancho = await page.evaluate(() => { const c = document.querySelector('#pantalla-inscripciones .table-responsive'); return c.scrollWidth - c.clientWidth; });
  await fila.locator('button', { hasText: 'Cobrar' }).click();
  await page.waitForSelector('dialog .pf-dialogo-titulo');
  const cobro = await page.locator('dialog .pf-dialogo-titulo').innerText();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await fila.locator('[data-mas-acciones]').click();
  await page.waitForSelector('dialog [data-elegir]');
  const menu = await page.locator('dialog [data-elegir]').allInnerTexts();
  const pie = await page.locator('dialog .pf-dialogo-acciones button').allInnerTexts();
  await page.keyboard.press('Escape');
  const resto = ['Agregar acompañante', 'Quitar acompañante', 'Anular'].every((t) => menu.includes(t));
  return (filtrado && visibles.join() === 'Detalle,Cobrar,Más acciones' && ancho <= 0 && cobro.includes('Cobrar') && resto && pie.join() === 'Cerrar') || JSON.stringify({ filtrado, visibles, ancho, cobro, menu, pie });
});

const CLAVES_RUTINA = ['clienteId', 'detalle', 'fechaFin', 'fechaInicio', 'nivelId', 'objetivo'];
function revisarDetalle(detalle) {
  if (detalle?.editable !== true || !Array.isArray(detalle.dias) || detalle.dias.length < 1 || detalle.dias.length > 7) return 'detalle sin formato';
  for (const dia of detalle.dias) {
    if (Object.keys(dia).sort().join() !== 'ejercicios,nombre' || dia.nombre.length < 3 || dia.nombre.length > 30 || dia.ejercicios.length < 1 || dia.ejercicios.length > 10) return `día inválido ${JSON.stringify(dia).slice(0, 80)}`;
    for (const e of dia.ejercicios) {
      if (Object.keys(e).sort().join() !== 'descanso,grupo,nombre,nota,repeticiones,series,tiempo') return `claves de ejercicio ${Object.keys(e)}`;
      if (!Number.isInteger(e.series) || e.series < 1 || e.series > 10) return `series ${e.series}`;
      const reps = Number.isInteger(e.repeticiones) && e.repeticiones >= 1 && e.repeticiones <= 100 && e.tiempo === null;
      const tiempo = Number.isInteger(e.tiempo) && e.tiempo >= 1 && e.tiempo <= 3600 && e.repeticiones === null;
      if (!reps && !tiempo) return `reps/tiempo ${e.repeticiones}/${e.tiempo}`;
      if (!e.descanso || e.descanso.length > 15 || e.nota.length > 120) return 'descanso o nota';
    }
  }
  return '';
}

async function buscarFicha(page, cedula) {
  await page.fill('#rutina-cedula', cedula);
  await page.click('#form-rutina-cliente button[type="submit"]');
  await page.waitForSelector('#ficha-cliente:not([hidden])');
  await page.waitForTimeout(200);
}

async function recorridoRutinas(page, llamadas, cuerpos) {
  const fallos = [];
  // 1. Asignar la plantilla tal cual, con un solo clic, en los tres niveles.
  for (const nivel of ['INT', 'PRI', 'AVA']) {
    cuerpos.length = 0;
    await buscarFicha(page, '1712345676');
    if (!(await page.locator('[data-asignar-rutina]').isVisible())) { fallos.push('sin botón asignar'); break; }
    await page.click('[data-asignar-rutina]');
    await page.waitForSelector('dialog [data-editor-rutina] details');
    if (nivel !== 'INT') {
      await page.selectOption('dialog select[name="nivelId"]', nivel);
      await page.waitForFunction((n) => document.querySelector('dialog [name="detalle.dias[0].nombre"]')?.value.endsWith(n), nivel);
    }
    await page.click('[data-dialogo-confirmar]');
    await page.waitForSelector('dialog', { state: 'detached' });
    const post = cuerpos.find((c) => c.metodo === 'POST' && c.ruta === '/admin/rutinas');
    const claves = post ? Object.keys(post.cuerpo).sort().join() : '';
    const malDetalle = post ? revisarDetalle(post.cuerpo.detalle) : 'sin POST';
    if (!post || claves !== CLAVES_RUTINA.join() || post.cuerpo.nivelId !== nivel || post.cuerpo.objetivo !== 'Salud general' || malDetalle || post.cuerpo.detalle.dias.length !== 2 || !post.cuerpo.detalle.dias[0].nombre.endsWith(nivel)) fallos.push(`asignar ${nivel}: ${claves} ${malDetalle}`);
  }
  // 2. Editar un ejercicio de la rutina guardada y guardar.
  cuerpos.length = 0;
  await buscarFicha(page, '1712345675');
  await page.click('[data-editar-rutina]');
  await page.waitForSelector('dialog [data-editor-rutina] details');
  const cargados = await page.locator('dialog details[data-dia-panel]').count();
  await page.fill('dialog [name="detalle.dias[0].ejercicios[0].nombre"]', 'Sentadilla búlgara');
  await page.click('[data-dialogo-confirmar]');
  await page.waitForSelector('dialog', { state: 'detached' });
  const put = cuerpos.find((c) => c.metodo === 'PUT' && c.ruta === '/admin/rutinas/9001');
  if (cargados !== 2 || !put || 'clienteId' in put.cuerpo || revisarDetalle(put.cuerpo.detalle) || put.cuerpo.detalle.dias[0].ejercicios[0].nombre !== 'Sentadilla búlgara') fallos.push(`editar: días=${cargados} ${put ? revisarDetalle(put.cuerpo.detalle) : 'sin PUT'}`);
  // 3. Error forzado: series = 0 en el día 2 lleva a ese campo.
  cuerpos.length = 0;
  await page.click('[data-editar-rutina]');
  await page.waitForSelector('dialog [data-editor-rutina] details');
  const series = 'detalle.dias[1].ejercicios[0].series';
  await page.evaluate((n) => { const c = document.querySelector(`dialog [name="${n}"]`); c.value = '0'; c.dispatchEvent(new Event('input', { bubbles: true })); }, series);
  await page.click('[data-dialogo-confirmar]');
  await page.waitForTimeout(200);
  const local = await page.evaluate((n) => {
    const c = document.querySelector(`dialog [name="${n}"]`);
    const err = c.nextElementSibling;
    const enlace = document.querySelector('dialog [data-resumen-errores] a');
    return { foco: document.activeElement === c, invalido: c.getAttribute('aria-invalid'), abierto: c.closest('details').open, debajo: err?.classList.contains('pf-error') && !err.hidden && err.textContent, enlace: enlace?.getAttribute('href') === '#' + c.id };
  }, series);
  if (!local.foco || local.invalido !== 'true' || !local.abierto || !local.debajo || !local.enlace || cuerpos.length) fallos.push(`error local: ${JSON.stringify(local)}`);
  // 4. Error del servidor (400 con detalles[].campo) lleva al mismo campo.
  await page.evaluate((n) => { const c = document.querySelector(`dialog [name="${n}"]`); c.value = '3'; c.dispatchEvent(new Event('input', { bubbles: true })); }, series);
  await page.evaluate(() => { document.querySelector('dialog details[data-dia-panel="1"]').open = false; });
  await page.fill('dialog [name="detalle.dias[0].ejercicios[0].nota"]', 'FORZAR400');
  await page.click('[data-dialogo-confirmar]');
  await page.waitForTimeout(400);
  const servidor = await page.evaluate(() => {
    const c = document.querySelector('dialog [name="detalle.dias[1].ejercicios[0].repeticiones"]');
    return { foco: document.activeElement === c, invalido: c?.getAttribute('aria-invalid'), abierto: c?.closest('details').open, resumen: document.querySelectorAll('dialog [data-resumen-errores] a').length };
  });
  if (!servidor.foco || servidor.invalido !== 'true' || !servidor.abierto || servidor.resumen !== 1) fallos.push(`error servidor: ${JSON.stringify(servidor)}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  // 5. Ver e imprimir.
  await page.evaluate(() => { window.print = () => { window.__impreso = document.querySelector('#rutina-impresion')?.textContent || ''; }; });
  await page.click('[data-ver-rutina]');
  await page.waitForSelector('dialog .pf-rutina-vista');
  const vista = await page.locator('dialog .pf-rutina-vista').innerText();
  await page.click('dialog [data-imprimir-rutina]');
  const impreso = await page.evaluate(() => window.__impreso || '');
  if (!vista.includes('Sentadilla') || !impreso.includes('Sentadilla') || !(await page.locator('dialog [data-enviar-rutina]').isEnabled())) fallos.push('ver/imprimir');
  await page.keyboard.press('Escape');
  if (!llamadas.includes('GET /admin/rutinas/cliente/1712345675')) fallos.push('sin ficha');
  return fallos.length ? fallos.join(' | ') : true;
}

await visitar('ADM', 'admin/rutinas.html', recorridoRutinas);
await visitar('ENT', 'admin/rutinas.html', recorridoRutinas);

// Correcciones generales del frontend (B1-B8): solo lo que cambió.
await visitar(null, 'admin/login.html', async (page) => {
  await page.fill('#contrasena', 'secreta123');
  await page.focus('#contrasena');
  await page.click('.pf-ver-clave-boton');
  const r = await page.evaluate(() => { const b = document.querySelector('.pf-ver-clave-boton'); return { tipo: document.querySelector('#contrasena').type, valor: document.querySelector('#contrasena').value, foco: document.activeElement?.id, pres: b.getAttribute('aria-pressed'), etiqueta: b.getAttribute('aria-label'), ctrl: b.getAttribute('aria-controls'), tipoBoton: b.type }; });
  return (r.tipo === 'text' && r.valor === 'secreta123' && r.foco === 'contrasena' && r.pres === 'true' && r.etiqueta === 'Ocultar contraseña' && r.ctrl === 'contrasena' && r.tipoBoton === 'button') || `ojito: ${JSON.stringify(r)}`;
});
await visitar('ADM', 'admin/inventario.html', async (page) => {
  await page.selectOption('#kardex-producto', { index: 1 });
  await page.waitForTimeout(400);
  const celdas = await page.$$eval('#pantalla-kardex tbody tr', (trs) => trs.map((tr) => [tr.children[1].textContent.trim(), tr.children[3].textContent.trim()]));
  return (JSON.stringify(celdas) === JSON.stringify([['Devolución de cliente', '+2 Entrada'], ['Devolución a proveedor', '−1 Salida']])) || `kárdex: ${JSON.stringify(celdas)}`;
});
await visitar('ADM', 'admin/notas-credito.html', async (page) => {
  const fila = await page.locator('#pantalla-notas tbody tr').first().innerText();
  const menu = await page.locator('[data-menu-admin] a', { hasText: 'Notas de crédito' }).count();
  return (menu === 1 && /001-001-000000001/.test(fila) && /Ana Pérez/.test(fila) && /Venta 15/.test(fila) && /Emitida/.test(fila)) || `notas: ${fila}`;
});
await visitar('ADM', 'admin/compras.html', async (page, llamadas, cuerpos) => {
  await page.click('[data-nueva-compra]');
  await page.waitForSelector('dialog [name="proveedorId"]');
  const vacia = await page.locator('dialog [data-dialogo-confirmar]').isDisabled();
  await page.selectOption('dialog [name="proveedorId"]', '1790000000001');
  await page.waitForTimeout(300);
  for (let i = 0; i < 2; i += 1) { await page.click('dialog [data-orden-agregar]'); const c = page.locator('dialog [data-orden-combo] [role="combobox"]'); await c.press('ArrowDown'); await c.press('Enter'); }
  const lineas = await page.locator('dialog [data-orden-lineas] tbody tr').count();
  const quitar = await page.locator('dialog [data-quitar-linea]').first().getAttribute('aria-label');
  await page.locator('dialog [data-quitar-linea]').first().click();
  const cantidad = await page.inputValue('dialog [name="items[0].cantidad"]');
  await page.click('dialog [data-dialogo-confirmar]');
  await page.waitForTimeout(400);
  const post = cuerpos.find((c) => c.metodo === 'POST' && c.ruta === '/admin/compras');
  const ok = vacia && lineas === 2 && quitar === 'Quitar Guantes' && cantidad === '1' && post && JSON.stringify(post.cuerpo.items) === '[{"productoId":"PF0002","cantidad":1}]';
  return ok || `orden: ${JSON.stringify({ vacia, lineas, quitar, cantidad, post: post?.cuerpo })}`;
});
await visitar('CLI', 'index.html', async (page) => {
  const direcciones = await page.$$eval('[data-gimnasio-direccion]', (x) => x.map((y) => y.textContent.trim()));
  const tel = await page.$eval('[data-gimnasio-telefono]', (a) => a.getAttribute('href'));
  const correo = await page.$eval('[data-gimnasio-correo]', (a) => a.getAttribute('href'));
  const meta = await page.$eval('meta[name="description"]', (m) => m.content);
  return (direcciones.length >= 3 && direcciones.every((d) => d === 'Calle de Prueba 123, Quito') && tel === 'tel:0991112222' && correo === 'mailto:hola@pf.ec' && !/\$35/.test(meta)) || `gimnasio: ${JSON.stringify({ direcciones, tel, correo, meta })}`;
});
await visitar('CLI', 'cliente/checkout.html', async (page) => {
  // El carrito de la prueba está vacío: se revisa el bloque que el checkout y el cobro del panel comparten.
  const html = await page.evaluate(async () => (await import('../views/cuenta-transferencia.view.js')).cuentaTransferenciaHtml());
  return (/Banco Pichincha/.test(html) && /2205871430/.test(html) && /Lenin Caiza/.test(html) && /1799999999/.test(html) && /datos ficticios para el proyecto/.test(html) && /data-copiar-cuenta/.test(html) && /aria-live="polite"/.test(html)) || `transferencia: ${html.slice(0, 120)}`;
});

// Ronda 2 del frontend (R2-F1 a R2-F5): solo lo que cambió.
await visitar('ADM', 'admin/inventario.html?pestana=lotes', async (page) => {
  await page.waitForSelector('#pantalla-lotes tbody tr');
  const filtro = await page.locator('#lotes-estado option').allInnerTexts();
  const fila = (id) => page.locator('#pantalla-lotes tbody tr', { has: page.locator(`th:text-is("${id}")`) });
  // L-002 tiene tres acciones: la baja queda en «Más acciones».
  await fila('L-002').locator('[data-mas-acciones]').click();
  await page.waitForSelector('dialog[open]');
  const bajaCaducado = await page.locator('dialog[open]').getByRole('button', { name: /Dar de baja el lote L-002$/ }).count();
  await page.keyboard.press('Escape');
  const bajaVigente = await page.getByRole('button', { name: 'Dar de baja el lote L-001', exact: true }).count();
  const agotado = await fila('L-003').evaluate((tr) => tr.children[tr.children.length - 2].textContent.trim());
  const ok = JSON.stringify(filtro) === JSON.stringify(['Todos', 'Disponible', 'Agotado', 'Caducado, pendiente de baja / Dado de baja', 'Bloqueado']) && bajaCaducado === 1 && bajaVigente === 0 && agotado === 'Agotado';
  return ok || `lotes: ${JSON.stringify({ filtro, bajaCaducado, bajaVigente, agotado })}`;
});
await visitar('ADM', 'admin/compras.html', async (page) => {
  await page.route('**/admin/proveedores/*/productos', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: 'error', mensaje: 'Proveedor no encontrado.' }) }));
  await page.waitForSelector('[data-catalogo-proveedor]');
  const clase = await page.locator('[data-catalogo-proveedor]').first().getAttribute('class');
  await page.locator('[data-catalogo-proveedor]').first().click();
  const aviso = page.locator('#pantalla-proveedor [data-mensaje]');
  await aviso.waitFor({ state: 'visible' });
  const r = { texto: await aviso.innerText(), rol: await aviso.getAttribute('role'), clase };
  return (r.texto === 'Proveedor no encontrado.' && r.rol === 'alert' && /btn-outline-primary/.test(clase)) || `catálogo: ${JSON.stringify(r)}`;
});
await visitar('ADM', 'admin/tablas.html?tabla=proveedor', async (page, llamadas, cuerpos) => {
  await page.route(/\/admin\/tablas\/proveedor\/meta/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ idCampos: ['id'], columnas: [
    { nombre: 'id', tipo: 'String', requerido: true, esId: true, patron: { regex: '^\d{10}(\d{3})?$', mensaje: 'La cédula tiene 10 dígitos y el RUC 13' } },
    { nombre: 'codigoProveedor', tipo: 'String' },
    { nombre: 'estado', tipo: 'String', requerido: true, opciones: [{ valor: 'A', texto: 'Activo' }, { valor: 'I', texto: 'Inactivo' }] }] }) }));
  // La lista simulada de tablas no trae proveedor: se agrega solo para esta comprobación.
  await page.route(/\/admin\/tablas(\?.*)?$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(['proveedor']) }));
  await page.reload();
  await page.locator('#pantalla-tabla [data-nuevo]').click();
  const form = page.locator('form:has([data-guardar-modal])');
  const id = form.locator('[name="id"]');
  await id.waitFor();
  const etiquetas = await form.locator('label').evaluateAll((x) => x.map((y) => y.textContent.replace('*', '').trim()).filter(Boolean));
  const estados = await form.locator('select[name="estado"] option').allInnerTexts();
  await id.fill('PR001');
  await form.locator('select[name="estado"]').selectOption('A');
  await page.click('[data-guardar-modal]');
  await page.waitForTimeout(300);
  const error = await id.evaluate((c) => ({ invalido: c.getAttribute('aria-invalid'), texto: (c.getAttribute('aria-describedby') || '').split(' ').map((i) => document.getElementById(i)?.textContent || '').join(' ') }));
  const enviado = cuerpos.some((c) => c.metodo === 'POST' && c.ruta === '/admin/tablas/proveedor');
  const ok = etiquetas.includes('Cédula o RUC') && etiquetas.includes('Código proveedor') && estados.includes('Activo') && estados.includes('Inactivo') && error.invalido === 'true' && /RUC 13/.test(error.texto) && !enviado;
  return ok || `tablas: ${JSON.stringify({ etiquetas, estados, error, enviado })}`;
});
await visitar('CLI', 'index.html', async (page) => {
  const r = await page.evaluate(async () => {
    const { stockTexto } = await import('../views/lista-api.view.js');
    const { tarjetaProducto } = await import('../views/componentes.view.js');
    return { panel: stockTexto({ stock: 10, stockVendible: 0 }), igual: stockTexto({ stock: 7, stockVendible: 7 }), tarjeta: tarjetaProducto({ id: 'PX', nombre: 'Proteína', precio: 10, stock: 0, disponible: false }) };
  });
  const ok = /Stock 10 \(vendible 0\)/.test(r.panel) && /Hay unidades caducadas pendientes de baja/.test(r.panel) && !/vendible/.test(r.igual) && /Agotado/.test(r.tarjeta) && !/data-accion="agregar"/.test(r.tarjeta);
  return ok || `stock vendible: ${JSON.stringify(r)}`;
});

await navegador.close();
servidor.kill();
console.log(`\n${fallos === 0 ? 'OK' : 'FALLA'} Prueba de humo: ${fallos} fallo(s).`);
process.exit(fallos ? 1 : 0);
