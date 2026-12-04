export function fmtMoney(n) {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Lima',
  });
}

export function fmtDay(isoDate) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function labelEstado(estado) {
  const map = {
    disponible: 'Disponible',
    en_viaje: 'En viaje',
    mantenimiento: 'Mantenimiento',
    no_disponible: 'No disponible',
    pendiente: 'Pendiente',
    aprobada: 'Aprobada',
    rechazada: 'Rechazada',
    en_curso: 'En curso',
    cancelada: 'Cancelada',
    programado: 'Programado',
    cerrado: 'Cerrado',
    inmovilizado: 'Inmovilizado',
    liberado: 'Liberado',
    registrado: 'Registrado',
    observado_duplicado: 'Duplicado observado',
    pendiente_medicion: 'Pendiente medición',
  };
  return map[estado] || estado;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
