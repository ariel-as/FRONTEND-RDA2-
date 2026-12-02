import { obtenerGimnasio } from '../models/catalogo.model.js';
import { escapar } from '../views/componentes.view.js';

// Datos del gimnasio para index.html y cliente/*.html: una sola llamada a GET /gimnasio por sesión (caché en sessionStorage).
const CLAVE = 'pf_gimnasio';
const NOMBRE_BASE = 'Planeta Fitness';
let pendiente = null;

export function datosGimnasio() {
  if (pendiente) return pendiente;
  pendiente = (async () => {
    try { const guardado = JSON.parse(sessionStorage.getItem(CLAVE) || 'null'); if (guardado?.nombre) return guardado; } catch { /* sin caché */ }
    const g = await obtenerGimnasio();
    if (!g?.error) { try { sessionStorage.setItem(CLAVE, JSON.stringify(g)); } catch { /* almacenamiento lleno o bloqueado */ } }
    return g;
  })();
  return pendiente;
}

export function olvidarDatosGimnasio() {
  try { sessionStorage.removeItem(CLAVE); } catch { /* nada que borrar */ }
}

// Rellena los elementos marcados; si falta un dato, queda el texto del HTML como respaldo.
export function pintarDatosGimnasio(g) {
  if (!g || g.error) return;
  const todos = (selector, fn) => document.querySelectorAll(selector).forEach(fn);
  if (g.nombre) {
    todos('[data-gimnasio-nombre]', (n) => { n.textContent = g.nombre; });
    if (g.nombre !== NOMBRE_BASE) {
      document.title = document.title.split(NOMBRE_BASE).join(g.nombre);
      const meta = document.querySelector('meta[name="description"]');
      if (meta) meta.setAttribute('content', meta.getAttribute('content').split(NOMBRE_BASE).join(g.nombre));
    }
  }
  if (g.direccion) todos('[data-gimnasio-direccion]', (n) => { n.textContent = g.direccion; });
  if (g.telefono) todos('[data-gimnasio-telefono]', (n) => { n.textContent = g.telefono; if (n.tagName === 'A') n.setAttribute('href', `tel:${String(g.telefono).replace(/\s+/g, '')}`); });
  if (g.correo) todos('[data-gimnasio-correo]', (n) => { n.textContent = g.correo; if (n.tagName === 'A') n.setAttribute('href', `mailto:${g.correo}`); });
  if (Array.isArray(g.horarios) && g.horarios.length) {
    todos('[data-gimnasio-horarios]', (lista) => {
      lista.innerHTML = g.horarios.map((h) => `<li class="text-neutral-300"><span class="font-semibold text-white">${escapar(h.dia)}:</span> ${h.abierto === 'N' ? 'Cerrado' : `${escapar(String(h.horaApertura || '').slice(0, 5))} a ${escapar(String(h.horaCierre || '').slice(0, 5))}`}</li>`).join('');
    });
  }
}

export async function iniciarDatosGimnasio() {
  pintarDatosGimnasio(await datosGimnasio());
}
