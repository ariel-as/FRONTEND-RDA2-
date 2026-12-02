import { pagosHtml, textoEstadoPagos } from '../views/pagos.view.js';
import { escapar } from '../views/componentes.view.js';
import { enlazarCopiarCuenta } from '../views/cuenta-transferencia.view.js';
import { formatearPrecio } from '../models/carrito.model.js';
import { mostrarError, limpiarError } from './validacion.controller.js';
import { notasCreditoModel, lista as extraerLista } from '../models/fase2.model.js';
import { puede } from '../models/permisos.model.js';

const centavos = (valor) => Math.round(Number(valor || 0) * 100);

/*
 * Componente de pagos reutilizable (inscripciones, ventas y pedidos).
 * Uso: const pagos = crearPagos(contenedor, { total, id });
 *      if (!pagos.validar()) return;  body.pagos = pagos.obtener();
 * Forma enviada al servidor (sección 5): [{ metodoPago, monto, referencia? }].
 * Con `cliente` (función que devuelve la cédula) ofrece sus notas de crédito con saldo: { metodoPago: 'NC', notaCreditoId, monto }.
 */
export function crearPagos(contenedor, { total = 0, id = 'pagos', permitirAmbos = true, metodos, cliente } = {}) {
  if (!contenedor) return null;
  const conNota = typeof cliente === 'function' && puede('facturas:leer');
  contenedor.innerHTML = pagosHtml({ id, total, permitirAmbos, metodos, conNota });
  const raiz = contenedor.querySelector('[data-pagos]');
  const montoEf = raiz.querySelector(`#${id}-monto-ef`);
  const montoTr = raiz.querySelector(`#${id}-monto-tr`);
  const referencia = raiz.querySelector(`#${id}-referencia`);
  const estado = raiz.querySelector('[data-pagos-estado]');
  enlazarCopiarCuenta(raiz.querySelector('[data-pagos-cuenta]'));
  let totalActual = Number(total) || 0;
  const bloqueNc = raiz.querySelector('[data-pagos-nc]');
  const selectNc = raiz.querySelector(`#${id}-nc`);
  const montoNc = raiz.querySelector(`#${id}-monto-nc`);
  let notas = [];
  let clienteCargado = null;
  const notaElegida = () => notas.find((n) => String(n.id) === String(selectNc?.value || ''));
  const centavosNc = () => (notaElegida() ? centavos(montoNc.value) : 0);
  const restante = () => Math.max(0, centavos(totalActual) - centavosNc());
  const cubreNota = () => Boolean(notaElegida()) && restante() === 0;

  function pintarNotas() {
    if (!bloqueNc) return;
    const elegida = selectNc.value;
    selectNc.innerHTML = '<option value="">No usar nota de crédito</option>' + notas.map((n) => `<option value="${escapar(n.id)}">${escapar(n.numComprobante || n.id)} · saldo ${escapar(formatearPrecio(n.saldo))}</option>`).join('');
    selectNc.value = notas.some((n) => String(n.id) === elegida) ? elegida : '';
    bloqueNc.hidden = !notas.length;
    elegirNota();
  }

  function elegirNota() {
    if (!bloqueNc) return;
    const n = notaElegida();
    montoNc.disabled = !n;
    raiz.querySelector('[data-pagos-nc-monto]').hidden = !n;
    if (n) montoNc.value = (Math.min(centavos(n.saldo), centavos(totalActual)) / 100).toFixed(2);
    else { montoNc.value = ''; limpiarError(montoNc); }
    aplicarMetodo();
  }

  async function cargarNotas() {
    if (!conNota) return;
    const cedula = String(cliente() || '').trim();
    if (cedula === clienteCargado) return;
    clienteCargado = cedula;
    let lista = [];
    if (/^\d{10}$/.test(cedula)) {
      try { lista = extraerLista(await notasCreditoModel.delCliente(cedula, 'S')).filter((n) => n.estado === 'E' && Number(n.saldo) > 0); } catch { lista = []; }
    }
    if (cedula !== clienteCargado) return;
    notas = lista;
    pintarNotas();
  }

  const metodo = () => raiz.querySelector(`input[name="${id}-metodo"]:checked`)?.value || 'EF';

  function diferencia() {
    const m = metodo();
    if (cubreNota()) return centavos(totalActual) - centavosNc();
    const suma = centavosNc() + (m !== 'TR' ? centavos(montoEf.value) : 0) + (m !== 'EF' ? centavos(montoTr.value) : 0);
    return centavos(totalActual) - suma;
  }

  function pintarEstado() {
    const { texto, tipo } = textoEstadoPagos(diferencia());
    estado.textContent = texto;
    estado.dataset.tipo = tipo;
  }

  function aplicarMetodo(limpiarAmbos = true) {
    const m = metodo();
    // Si la nota de crédito cubre todo, no hace falta efectivo ni transferencia.
    const sinResto = cubreNota();
    const metodosNodo = raiz.querySelector('[data-pagos-metodos]');
    if (metodosNodo) metodosNodo.hidden = sinResto;
    raiz.querySelectorAll('[data-pagos-bloque="EF"]').forEach((n) => { n.hidden = sinResto || m === 'TR'; });
    raiz.querySelectorAll('[data-pagos-bloque="TR"]').forEach((n) => { n.hidden = sinResto || m === 'EF'; });
    montoEf.disabled = sinResto || m === 'TR';
    montoTr.disabled = sinResto || m === 'EF';
    referencia.disabled = sinResto || m === 'EF';
    // Con un solo método el monto es lo que falta (total menos la nota); con ambos se reparte a mano.
    montoEf.readOnly = m === 'EF';
    montoTr.readOnly = m === 'TR';
    const resto = (restante() / 100).toFixed(2);
    if (m === 'EF') montoEf.value = resto;
    if (m === 'TR') montoTr.value = resto;
    if (m === 'AM' && limpiarAmbos) { montoEf.value = ''; montoTr.value = ''; }
    [montoEf, montoTr, referencia].forEach((c) => { if (c.disabled) limpiarError(c); });
    pintarEstado();
  }

  raiz.addEventListener('change', (e) => { if (e.target.name === `${id}-metodo`) aplicarMetodo(); });
  raiz.addEventListener('input', (e) => { if (e.target === montoNc) aplicarMetodo(false); else pintarEstado(); });
  selectNc?.addEventListener('change', elegirNota);
  aplicarMetodo();
  cargarNotas();

  return {
    raiz,
    actualizarTotal(nuevo) {
      totalActual = Number(nuevo) || 0;
      raiz.querySelector('[data-pagos-total]').textContent = formatearPrecio(totalActual);
      if (notaElegida()) elegirNota(); else aplicarMetodo();
      cargarNotas();
    },
    cuadra: () => diferencia() === 0,
    // Si el servidor responde «El pago debe ser exactamente el total: X», toma ese total y lo explica en el error del diálogo.
    ajustarDesdeError(fallo, nodoError) {
      // El mensaje termina en punto («total: 1.00. Recibido…»): se toma solo el número.
      const m = /total:\s*(\d+(?:\.\d+)?)/i.exec(fallo?.mensaje || '');
      if (!m) return false;
      this.actualizarTotal(Number(m[1]));
      if (nodoError) nodoError.textContent = `El servidor indica que el total es ${formatearPrecio(Number(m[1]))}. Se actualizó el cobro: revisa los montos y confirma de nuevo.`;
      return true;
    },
    // Valida los campos activos y que la suma sea exacta. Enfoca el primer error.
    validar() {
      const activos = [montoNc, montoEf, montoTr, referencia].filter((c) => c && !c.disabled);
      let primero = null;
      let mensaje = '';
      activos.forEach((campo) => {
        campo.setCustomValidity('');
        if (!campo.checkValidity()) {
          const texto = campo.validity.valueMissing ? 'Este campo es obligatorio.' : campo.dataset.mensajePatron || 'Revisa este valor.';
          mostrarError(campo, texto);
          if (!primero) { primero = campo; mensaje = texto; }
        } else limpiarError(campo);
      });
      const n = notaElegida();
      if (!primero && n && centavosNc() > centavos(n.saldo)) {
        mensaje = `La nota tiene un saldo de ${formatearPrecio(n.saldo)}.`;
        mostrarError(montoNc, mensaje);
        primero = montoNc;
      }
      if (!primero && n && centavosNc() > centavos(totalActual)) {
        mensaje = 'El monto de la nota no puede pasar del total.';
        mostrarError(montoNc, mensaje);
        primero = montoNc;
      }
      if (!primero && diferencia() !== 0) {
        const campo = metodo() === 'TR' ? montoTr : montoEf;
        mensaje = textoEstadoPagos(diferencia()).texto;
        mostrarError(campo, mensaje);
        primero = campo;
      }
      pintarEstado();
      primero?.focus();
      // Para validarExtra del diálogo: el error queda en su campo y no en el primero del cobro.
      this.error = primero ? { campo: primero, mensaje } : null;
      return !primero;
    },
    obtener() {
      const m = metodo();
      const pagos = [];
      const n = notaElegida();
      if (n && centavosNc() > 0) pagos.push({ metodoPago: 'NC', notaCreditoId: Number(n.id), monto: centavosNc() / 100 });
      if (cubreNota()) return pagos;
      if (m !== 'TR') pagos.push({ metodoPago: 'EF', monto: centavos(montoEf.value) / 100 });
      if (m !== 'EF') pagos.push({ metodoPago: 'TR', monto: centavos(montoTr.value) / 100, referencia: referencia.value.trim() });
      return pagos;
    }
  };
}
