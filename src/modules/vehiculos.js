import { loadStore } from '../services/storage.js';
import { labelEstado, escapeHtml, fmtDate } from '../ui/format.js';
import { openModal } from '../ui/modal.js';

export function renderVehiculos(container) {
  const store = loadStore();

  container.innerHTML = `
    <section class="panel">
      <header class="panel__head">
        <div>
          <h1>Vehículos</h1>
          <p class="panel__lead">Placa, sede, capacidad, combustible, odómetro y estado operativo.</p>
        </div>
      </header>
      <div class="vehicle-grid">
        ${store.vehiculos
          .map((v) => {
            const hist = [
              ...store.reservas.filter((r) => r.vehiculoId === v.id),
              ...store.viajes.filter((j) => j.vehiculoId === v.id),
              ...store.mantenimientos.filter((m) => m.vehiculoId === v.id),
            ].sort((a, b) => String(b.creadoEn || b.fecha || '').localeCompare(String(a.creadoEn || a.fecha || '')));

            return `
            <article class="ficha-vehiculo estado-op--${escapeHtml(v.estado)}">
              <div class="ficha-vehiculo__media">
                <img src="${escapeHtml(v.imagen)}" alt="Vehículo ${escapeHtml(v.placa)}" width="320" height="180" />
              </div>
              <div class="ficha-vehiculo__body">
                <header>
                  <h2>${escapeHtml(v.placa)}</h2>
                  <span class="badge-estado badge-estado--${escapeHtml(v.estado)}">${labelEstado(v.estado)}</span>
                </header>
                <p class="ficha-vehiculo__meta">${escapeHtml(v.marca)} ${escapeHtml(v.modelo)} · ${escapeHtml(v.sede)}</p>
                <dl class="ficha-vehiculo__dl">
                  <div><dt>Capacidad</dt><dd>${v.capacidad} pax</dd></div>
                  <div><dt>Combustible</dt><dd>${escapeHtml(v.combustibleTipo)}</dd></div>
                  <div><dt>Odómetro</dt><dd>${v.odometro} km</dd></div>
                  <div><dt>Próx. mant.</dt><dd>${v.proximoMantenimientoKm} km</dd></div>
                </dl>
                <button type="button" class="btn btn-outline-primary btn-sm" data-hist="${v.id}">
                  Ver historial (${hist.length})
                </button>
              </div>
            </article>`;
          })
          .join('')}
      </div>
    </section>
  `;

  container.querySelectorAll('[data-hist]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-hist');
      const v = store.vehiculos.find((x) => x.id === id);
      const reservas = store.reservas.filter((r) => r.vehiculoId === id);
      const viajes = store.viajes.filter((j) => j.vehiculoId === id);
      const mantos = store.mantenimientos.filter((m) => m.vehiculoId === id);
      openModal({
        title: `Historial · ${v.placa}`,
        size: 'lg',
        bodyHtml: `
          <div class="detail-transition">
            <h3>Reservas</h3>
            <ul>${reservas.map((r) => `<li>${escapeHtml(r.fecha)} ${escapeHtml(r.horaInicio)}–${escapeHtml(r.horaFin)} · ${escapeHtml(r.destino)} · <em>${labelEstado(r.estado)}</em></li>`).join('') || '<li>Sin reservas</li>'}</ul>
            <h3>Viajes</h3>
            <ul>${viajes.map((j) => `<li>${escapeHtml(j.id)} · ${labelEstado(j.estado)} · salida ${fmtDate(j.ocurridoSalida || j.programadoSalida)}</li>`).join('') || '<li>Sin viajes</li>'}</ul>
            <h3>Mantenimientos</h3>
            <ul>${mantos.map((m) => `<li>${escapeHtml(m.motivo)} · ${labelEstado(m.estado)}</li>`).join('') || '<li>Sin mantenimientos</li>'}</ul>
          </div>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>Cerrar</button>`,
      });
    });
  });
}

export function renderConductores(container) {
  const store = loadStore();
  container.innerHTML = `
    <section class="panel">
      <header class="panel__head">
        <div>
          <h1>Conductores</h1>
          <p class="panel__lead">Nombre, sede, licencia y disponibilidad.</p>
        </div>
      </header>
      <div class="table-responsive">
        <table class="table align-middle">
          <thead>
            <tr><th>Nombre</th><th>Sede</th><th>Licencia</th><th>Teléfono</th><th>Disponibilidad</th></tr>
          </thead>
          <tbody>
            ${store.conductores
              .map(
                (c) => `
              <tr>
                <td>${escapeHtml(c.nombre)}</td>
                <td>${escapeHtml(c.sede)}</td>
                <td>${escapeHtml(c.licencia)}</td>
                <td>${escapeHtml(c.telefono)}</td>
                <td><span class="badge-estado badge-estado--${escapeHtml(c.disponibilidad)}">${labelEstado(c.disponibilidad)}</span></td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}
