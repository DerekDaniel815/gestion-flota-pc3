import { loadStore, saveStore, uid } from './storage.js';

export function registrarAuditoria({ entidad, entidadId, accion, porQue }) {
  const store = loadStore();
  store.auditoria.unshift({
    id: uid('aud'),
    entidad,
    entidadId,
    accion,
    porQue: porQue || 'Sin motivo indicado',
    rol: store.rolActual,
    cuando: new Date().toISOString(),
  });
  saveStore(store);
  return store;
}

export function setRol(rol) {
  const store = loadStore();
  store.rolActual = rol;
  saveStore(store);
  return store;
}
