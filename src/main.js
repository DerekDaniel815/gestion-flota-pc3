import 'bootstrap/dist/css/bootstrap.min.css';
import './styles/main.scss';

import { loadStore, resetDemo } from './services/storage.js';
import { setRol } from './services/audit.js';
import { toast } from './ui/toast.js';
import { confirmDialog } from './ui/modal.js';
import { renderTablero } from './modules/tablero.js';
import { renderVehiculos, renderConductores } from './modules/vehiculos.js';
import { renderReservas } from './modules/reservas.js';
import { renderViajes } from './modules/viajes.js';
import { renderRecorridos } from './modules/recorridos.js';
import { renderGastos } from './modules/gastos.js';
import { renderMantenimiento } from './modules/mantenimiento.js';
import { renderReporte } from './modules/reporte.js';

const routes = {
  tablero: renderTablero,
  vehiculos: renderVehiculos,
  conductores: renderConductores,
  reservas: renderReservas,
  viajes: renderViajes,
  recorridos: renderRecorridos,
  gastos: renderGastos,
  mantenimiento: renderMantenimiento,
  reporte: renderReporte,
};

const roleLabels = {
  solicitante: 'Solicitante',
  despachador: 'Despachador',
  supervisor: 'Supervisor',
  auditor: 'Auditor',
};

function currentRoute() {
  const hash = location.hash.replace('#', '');
  return routes[hash] ? hash : 'tablero';
}

function navigate(route) {
  const name = routes[route] ? route : 'tablero';
  location.hash = name;
  document.querySelectorAll('.app-nav__btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.route === name);
  });
  const main = document.getElementById('contenido');
  main.innerHTML = '';
  routes[name](main);
  main.focus({ preventScroll: true });
}

function syncRoleBanner() {
  const store = loadStore();
  const select = document.getElementById('rol-simulado');
  select.value = store.rolActual;
  document.getElementById('role-banner-text').textContent =
    `Actúas como ${roleLabels[store.rolActual] || store.rolActual} (simulado).`;
}

function boot() {
  loadStore();
  syncRoleBanner();

  document.querySelectorAll('.app-nav__btn').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });

  document.getElementById('rol-simulado').addEventListener('change', (e) => {
    setRol(e.target.value);
    syncRoleBanner();
    toast(`Rol simulado: ${roleLabels[e.target.value]}`, 'info');
    navigate(currentRoute());
  });

  document.getElementById('btn-reset-demo').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Restablecer datos de demo',
      message:
        'Se borrará el estado actual en localStorage y se cargarán de nuevo los datos ficticios de demostración.',
      confirmLabel: 'Restablecer',
    });
    if (!ok) return;
    resetDemo();
    syncRoleBanner();
    toast('Datos de demo restablecidos', 'ok');
    navigate('tablero');
  });

  window.addEventListener('hashchange', () => navigate(currentRoute()));
  navigate(currentRoute());
}

boot();
