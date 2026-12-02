// Botón para mostrar u ocultar la contraseña en todos los campos type="password".
// Se activa una vez por página; un MutationObserver alcanza también los campos de diálogos y paneles creados después.
const OJO = '<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OJO_TACHADO = '<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
const ESTILO = `.pf-ver-clave{position:relative;display:block}
.pf-ver-clave>input{padding-right:2.75rem!important}
.pf-ver-clave-boton{position:absolute;top:0;right:0;bottom:0;width:2.75rem;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:.5rem;background:transparent;color:inherit;opacity:.75;cursor:pointer}
.pf-ver-clave-boton:hover{opacity:1}
.pf-ver-clave-boton:focus-visible{opacity:1;outline:2px solid currentColor;outline-offset:-4px}
[data-bs-theme="dark"] .pf-ver-clave-boton,[data-tema="oscuro"] .pf-ver-clave-boton{color:#e5e7eb}
[data-bs-theme="light"] .pf-ver-clave-boton,[data-tema="claro"] .pf-ver-clave-boton{color:#1f2937}`;

let contador = 0;

function pintar(boton, input, visible) {
  input.type = visible ? 'text' : 'password';
  boton.setAttribute('aria-pressed', String(visible));
  boton.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
  boton.innerHTML = visible ? OJO_TACHADO : OJO;
}

function mejorar(input) {
  if (input.dataset.verClave) return;
  input.dataset.verClave = 'S';
  if (!input.id) input.id = `pf-clave-${++contador}`;
  const envoltura = document.createElement('span');
  envoltura.className = 'pf-ver-clave';
  const margen = getComputedStyle(input).marginTop;
  if (margen && margen !== '0px') { envoltura.style.marginTop = margen; input.style.marginTop = '0'; }
  input.parentNode.insertBefore(envoltura, input);
  envoltura.appendChild(input);
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'pf-ver-clave-boton';
  boton.setAttribute('aria-controls', input.id);
  pintar(boton, input, false);
  // mousedown sin foco: el cursor queda en el campo y no se pierde lo escrito.
  boton.addEventListener('mousedown', (evento) => evento.preventDefault());
  boton.addEventListener('click', () => {
    const inicio = input.selectionStart;
    const fin = input.selectionEnd;
    pintar(boton, input, input.type === 'password');
    if (document.activeElement !== boton) {
      input.focus();
      try { input.setSelectionRange(inicio, fin); } catch { /* sin selección */ }
    }
  });
  envoltura.appendChild(boton);
  input.form?.addEventListener('submit', () => pintar(boton, input, false), true);
}

export function activarVerContrasena(raiz = document) {
  if (!document.getElementById('pf-ver-clave-estilo')) {
    const estilo = document.createElement('style');
    estilo.id = 'pf-ver-clave-estilo';
    estilo.textContent = ESTILO;
    document.head.appendChild(estilo);
  }
  raiz.querySelectorAll('input[type="password"]').forEach(mejorar);
  if (raiz !== document || activarVerContrasena.observando) return;
  activarVerContrasena.observando = true;
  new MutationObserver((cambios) => {
    cambios.forEach((c) => c.addedNodes.forEach((n) => {
      if (n.nodeType !== 1) return;
      if (n.matches?.('input[type="password"]')) mejorar(n);
      n.querySelectorAll?.('input[type="password"]').forEach(mejorar);
    }));
  }).observe(document.body, { childList: true, subtree: true });
}
