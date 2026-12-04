import { loadStore } from './storage.js';
import { toast } from '../ui/toast.js';

/** Acciones de escritura. Quien no está en la lista solo consulta. */
const POR_ACCION = {
  'reserva.crear': ['solicitante'],
  'reserva.aprobar': ['despachador'],
  'reserva.rechazar': ['despachador'],
  'reserva.reasignar': ['despachador'],
  'viaje.despachar': ['despachador'],
  'viaje.cerrar': ['despachador'],
  'recorrido.editar': ['despachador'],
  'gasto.registrar': ['despachador'],
  'mantenimiento.editar': ['despachador'],
};

export function puede(accion, rol = loadStore().rolActual) {
  return (POR_ACCION[accion] || []).includes(rol);
}

/** Devuelve true si la escritura debe abortarse. */
export function bloquear(accion) {
  if (puede(accion)) return false;
  toast('Tu rol no tiene permiso para esta acción. No se modificó ningún registro.', 'error');
  return true;
}
