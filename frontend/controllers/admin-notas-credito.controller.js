import './admin.controller.js';
import { notasCreditoModel } from '../models/fase2.model.js';
import { txt, dinero, fecha, estado } from '../views/lista-api.view.js';
import { crearLista, formulario } from './lista-api.controller.js';
import { mostrarNota, ESTADOS_NOTA, TIPOS_NOTA, origenNota, terceroNota } from './nota-credito.controller.js';

// Contabilidad → Notas de crédito: lista con filtros, ver e imprimir, y anular las que no se usaron.
const lista = crearLista({
  raiz: '#pantalla-notas', filtros: '#filtros-notas', caption: 'Notas de crédito',
  cargar: (p) => notasCreditoModel.listar(p),
  vacio: 'No hay notas de crédito con estos filtros',
  columnas: [['Número', (n) => txt(n.numComprobante || `Sin número (${n.id})`)], ['Fecha', (n) => fecha(n.fecha)], ['Tipo', (n) => txt(n.tipoNombre || TIPOS_NOTA[n.tipo])],
    ['Cliente o proveedor', (n) => txt(terceroNota(n))], ['Origen', (n) => txt(origenNota(n))], ['Total', (n) => dinero(n.total)], ['Saldo', (n) => dinero(n.saldo)], ['Estado', (n) => estado(ESTADOS_NOTA, n.estado)]],
  acciones: (n) => [
    { texto: 'Ver e imprimir', permiso: 'facturas:leer', etiqueta: `Ver e imprimir la nota de crédito ${n.numComprobante || n.id}`, ejecutar: async () => { await mostrarNota(n.id); return null; } },
    n.estado === 'E' && Number(n.saldo) === Number(n.total) && { texto: 'Anular', permiso: 'facturas:sri', tono: 'btn-outline-danger', etiqueta: `Anular la nota de crédito ${n.numComprobante || n.id}`, ejecutar: () => formulario({
      titulo: `Anular la nota de crédito ${n.numComprobante || n.id}`, tono: 'peligro', textoConfirmar: 'Anular nota',
      mensaje: 'Solo se anulan notas que no se usaron. Se revierte el stock de la devolución. No se puede deshacer.',
      campos: [{ nombre: 'motivo', etiqueta: 'Motivo', tipo: 'textarea', requerido: true, maxlength: 200 }],
      validarExtra: (_, v) => (String(v.motivo || '').trim().length < 5 ? { campo: 'motivo', mensaje: 'Escribe el motivo (mínimo 5 caracteres).' } : null),
      alConfirmar: (v) => notasCreditoModel.anular(n.id, v.motivo.trim()), exito: 'Nota de crédito anulada.' }) }
  ]
});
export { lista };
