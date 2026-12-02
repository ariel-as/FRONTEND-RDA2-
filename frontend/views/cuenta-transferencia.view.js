import { CUENTA_TRANSFERENCIA } from '../models/config.js';
import { escapar } from './componentes.view.js';

// Datos de la cuenta para transferencias (models/config.js). El mismo bloque se usa en el checkout y en el cobro del panel.
export function cuentaTransferenciaHtml(c = CUENTA_TRANSFERENCIA) {
  if (!c?.numero) return '<p class="m-0">Pide en recepción o por el teléfono del gimnasio los datos de la cuenta para transferir.</p>';
  const panel = document.body.classList.contains('pf-admin');
  const clases = panel ? 'btn btn-sm btn-outline-secondary mt-2' : 'pf-boton pf-boton-secundario mt-2';
  return `<div data-cuenta-datos>
    <p class="m-0 fw-semibold font-semibold">Transfiere a esta cuenta:</p>
    <p class="m-0">${escapar(c.banco)} · ${escapar(c.tipo)} N.º <span data-numero-cuenta>${escapar(c.numero)}</span></p>
    <p class="m-0">Titular: ${escapar(c.titular)} · Identificación ${escapar(c.ruc)}</p>
    <p class="m-0 small text-sm opacity-75">Cuenta de prueba (datos ficticios para el proyecto)</p>
    <button type="button" class="${clases}" data-copiar-cuenta>Copiar número de cuenta</button>
    <span class="visually-hidden sr-only" data-copiar-estado role="status" aria-live="polite"></span>
  </div>`;
}

// Copia el número al portapapeles y anuncia «Copiado» (texto visible y región en vivo).
export function enlazarCopiarCuenta(raiz) {
  raiz?.addEventListener('click', async (e) => {
    const boton = e.target.closest('[data-copiar-cuenta]');
    if (!boton) return;
    const bloque = boton.closest('[data-cuenta-datos]');
    const numero = bloque?.querySelector('[data-numero-cuenta]')?.textContent || CUENTA_TRANSFERENCIA.numero;
    const estado = bloque?.querySelector('[data-copiar-estado]');
    let ok = false;
    try { await navigator.clipboard.writeText(numero); ok = true; }
    catch {
      const temporal = document.createElement('textarea');
      temporal.value = numero; temporal.setAttribute('readonly', ''); temporal.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(temporal); temporal.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      temporal.remove();
    }
    const texto = ok ? 'Copiado' : `No se pudo copiar. Número: ${numero}`;
    if (estado) { estado.textContent = ''; setTimeout(() => { estado.textContent = texto; }, 50); }
    boton.textContent = ok ? 'Copiado ✓' : 'Copiar número de cuenta';
    clearTimeout(boton._pfTiempo);
    boton._pfTiempo = setTimeout(() => { boton.textContent = 'Copiar número de cuenta'; }, 2500);
  });
}
