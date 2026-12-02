import { escapar } from '../views/componentes.view.js';

let contador = 0;

/*
 * Combobox accesible con buscador (mismo patrón y estilos .pf-combobox que la venta de mostrador).
 * crearCombobox(contenedor, { etiqueta, placeholder, opciones: () => [{ valor, texto, detalle }], alElegir(opcion) })
 * Devuelve { input, valor(), limpiar(), refrescar() }. El valor elegido queda en un input oculto con `nombre`.
 */
export function crearCombobox(contenedor, { etiqueta, nombre = 'combo', placeholder = 'Escribe para buscar o abre la lista', opciones, alElegir, ayuda = '' }) {
  const id = `pf-combo-${++contador}`;
  contenedor.innerHTML = `<label class="form-label" for="${id}" id="${id}-etiqueta">${escapar(etiqueta)}</label>
    <div class="pf-combobox"><div class="input-group"><input class="form-control" type="text" id="${id}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-lista" autocomplete="off" placeholder="${escapar(placeholder)}"${ayuda ? ` aria-describedby="${id}-ayuda"` : ''}><button type="button" class="btn btn-outline-secondary" data-abrir-combo tabindex="-1" aria-label="Mostrar la lista">▾</button></div>
    <input type="hidden" name="${escapar(nombre)}"><ul class="pf-combobox-lista list-unstyled" id="${id}-lista" role="listbox" aria-labelledby="${id}-etiqueta" hidden></ul></div>
    ${ayuda ? `<p class="form-text mb-0" id="${id}-ayuda">${escapar(ayuda)}</p>` : ''}`;
  const input = contenedor.querySelector(`#${id}`);
  const lista = contenedor.querySelector(`#${id}-lista`);
  const oculto = contenedor.querySelector(`input[name="${CSS.escape(nombre)}"]`);
  let visibles = [];
  let activo = -1;
  const abierto = () => input.getAttribute('aria-expanded') === 'true';

  function pintar() {
    const todas = opciones() || [];
    const q = input.value.trim().toLowerCase();
    const elegida = todas.find((o) => String(o.valor) === oculto.value);
    visibles = q && q !== String(elegida?.texto || '').toLowerCase() ? todas.filter((o) => `${o.texto} ${o.valor}`.toLowerCase().includes(q)) : todas.slice();
    if (activo >= visibles.length) activo = -1;
    lista.innerHTML = visibles.length
      ? visibles.map((o, i) => `<li role="option" id="${id}-op-${i}" data-indice="${i}" aria-selected="${i === activo}"><span>${escapar(o.texto)}</span>${o.detalle ? `<span class="small text-nowrap">${escapar(o.detalle)}</span>` : ''}</li>`).join('')
      : `<li class="pf-combobox-vacio small" role="presentation">${todas.length ? 'Sin coincidencias.' : 'No hay opciones disponibles.'}</li>`;
    if (activo >= 0) { input.setAttribute('aria-activedescendant', `${id}-op-${activo}`); lista.querySelector(`#${id}-op-${activo}`)?.scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  }
  function abrir() { input.setAttribute('aria-expanded', 'true'); lista.hidden = false; pintar(); }
  function cerrar() { input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); lista.hidden = true; activo = -1; }
  function mover(paso) {
    if (!visibles.length) return;
    activo = activo < 0 ? (paso > 0 ? 0 : visibles.length - 1) : (activo + paso + visibles.length) % visibles.length;
    pintar();
  }
  function elegir(o) {
    if (!o) return;
    oculto.value = String(o.valor);
    input.value = o.texto;
    cerrar();
    alElegir?.(o);
  }
  input.addEventListener('input', () => { oculto.value = ''; activo = -1; abrir(); if (input.value.trim()) mover(1); });
  input.addEventListener('click', () => { if (!abierto()) abrir(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!abierto()) abrir(); mover(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (!abierto()) abrir(); mover(-1); }
    else if (e.key === 'Enter' && abierto()) { e.preventDefault(); if (activo >= 0) elegir(visibles[activo]); }
    else if (e.key === 'Escape' && abierto()) { e.preventDefault(); e.stopPropagation(); cerrar(); }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) cerrar(); }, 150));
  lista.addEventListener('mousedown', (e) => e.preventDefault());
  lista.addEventListener('click', (e) => {
    const op = e.target.closest('[role="option"]');
    if (op) { elegir(visibles[Number(op.dataset.indice)]); input.focus(); }
  });
  const boton = contenedor.querySelector('[data-abrir-combo]');
  boton.addEventListener('mousedown', (e) => e.preventDefault());
  boton.addEventListener('click', () => { if (abierto()) cerrar(); else abrir(); input.focus(); });
  return {
    input,
    valor: () => oculto.value,
    limpiar() { oculto.value = ''; input.value = ''; cerrar(); },
    refrescar() { if (abierto()) pintar(); }
  };
}
