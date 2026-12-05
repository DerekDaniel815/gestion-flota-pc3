import { loadStore, saveStore, uid } from '../services/storage.js';
import { registrarAuditoria } from '../services/audit.js';
import { puede, bloquear } from '../services/permissions.js';
import {
  encontrarConflictos,
  alertasReserva,
  alternativasDisponibles,
  mantenimientoBloqueaFecha,
} from '../services/validators.js';
import { labelEstado, escapeHtml } from '../ui/format.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

function optionsVeh(store, selected = '') {
  return store.vehiculos
    .map(
      (v) =>
        `<option value="${v.id}" ${v.id === selected ? 'selected' : ''}>${escapeHtml(v.placa)} · ${escapeHtml(v.sede)} (${v.capacidad} pax) · ${labelEstado(v.estado)}</option>`,
    )
    .join('');
}

function optionsCon(store, selected = '') {
  return store.conductores
    .map(
      (c) =>
        `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${escapeHtml(c.nombre)} · ${escapeHtml(c.sede)} · ${labelEstado(c.disponibilidad)}</option>`,
    )
    .join('');
}

function formReservaHtml(store, values = {}) {
  const hoy = new Date().toISOString().slice(0, 10);
  return `
    <form id="form-reserva" class="form-reserva needs-validation" novalidate>
      <div class="row g-3">
        <div class="col-md-6">
          <label class="form-label" for="res-sede">Sede</label>
          <select id="res-sede" name="sede" class="form-select" required>
            ${[...new Set(store.vehiculos.map((v) => v.sede))]
              .map(
                (s) =>
                  `<option value="${escapeHtml(s)}" ${values.sede === s ? 'selected' : ''}>${escapeHtml(s)}</option>`,
              )
              .join('')}
          </select>
        </div>
        <div class="col-md-6">
          <label class="form-label" for="res-fecha">Fecha</label>
          <input id="res-fecha" name="fecha" type="date" class="form-control" value="${values.fecha || hoy}" required />
        </div>
        <div class="col-md-3">
          <label class="form-label" for="res-hi">Hora inicio</label>
          <input id="res-hi" name="horaInicio" type="time" class="form-control" value="${values.horaInicio || '09:00'}" required />
        </div>
        <div class="col-md-3">
          <label class="form-label" for="res-hf">Hora fin</label>
          <input id="res-hf" name="horaFin" type="time" class="form-control" value="${values.horaFin || '12:00'}" required />
        </div>
        <div class="col-md-6">
          <label class="form-label" for="res-destino">Destino</label>
          <input id="res-destino" name="destino" type="text" class="form-control" value="${escapeHtml(values.destino || '')}" required />
        </div>
        <div class="col-md-4">
          <label class="form-label" for="res-pax">Pasajeros</label>
          <input id="res-pax" name="pasajeros" type="number" min="1" class="form-control" value="${values.pasajeros || 4}" required />
        </div>
        <div class="col-md-4">
          <label class="form-label" for="res-veh">Vehículo</label>
          <select id="res-veh" name="vehiculoId" class="form-select" required>
            ${optionsVeh(store, values.vehiculoId)}
          </select>
        </div>
        <div class="col-md-4">
          <label class="form-label" for="res-con">Conductor</label>
          <select id="res-con" name="conductorId" class="form-select" required>
            ${optionsCon(store, values.conductorId)}
          </select>
        </div>
        <div class="col-12">
          <label class="form-label" for="res-motivo">Motivo</label>
          <textarea id="res-motivo" name="motivo" class="form-control" rows="2" required>${escapeHtml(values.motivo || '')}</textarea>
        </div>
      </div>
      <div id="reserva-alertas" class="alertas-box mt-3" aria-live="polite"></div>
    </form>
  `;
}

function leerForm(form) {
  const fd = new FormData(form);
  return {
    sede: String(fd.get('sede')),
    fecha: String(fd.get('fecha')),
    horaInicio: String(fd.get('horaInicio')),
    horaFin: String(fd.get('horaFin')),
    destino: String(fd.get('destino')).trim(),
    pasajeros: Number(fd.get('pasajeros')),
    vehiculoId: String(fd.get('vehiculoId')),
    conductorId: String(fd.get('conductorId')),
    motivo: String(fd.get('motivo')).trim(),
  };
}

function pintarAlertas(box, alertas, conflictos) {
  const parts = [];
  for (const a of alertas) {
    parts.push(`<div class="alerta alerta--${a.severidad}">${escapeHtml(a.mensaje)}</div>`);
  }
  if (conflictos.conflictosVehiculo.length) {
    parts.push(
      `<div class="alerta alerta--alta">Conflicto de vehículo con: ${conflictos.conflictosVehiculo
        .map((r) => escapeHtml(r.id))
        .join(', ')}</div>`,
    );
  }
  if (conflictos.conflictosConductor.length) {
    parts.push(
      `<div class="alerta alerta--alta">Conflicto de conductor con: ${conflictos.conflictosConductor
        .map((r) => escapeHtml(r.id))
        .join(', ')}</div>`,
    );
  }
  box.innerHTML = parts.join('') || '<div class="alerta alerta--baja">Sin alertas por ahora.</div>';
}

function abrirReasignacion(reservaId, onDone) {
  if (bloquear('reserva.reasignar')) return;
  const store = loadStore();
  const reserva = store.reservas.find((r) => r.id === reservaId);
  const alts = alternativasDisponibles(store, reserva, reserva.id);

  openModal({
    title: 'Reasignar reserva',
    size: 'lg',
    bodyHtml: `
      <div class="dialogo-reasignacion">
        <p class="dialogo-reasignacion__lead">
          Elige alternativas sin superposición. Se registrará el historial de reasignación.
        </p>
        <form id="form-reasignar">
          <div class="row g-3">
            <div class="col-md-6">
              <label class="form-label">Vehículo alternativo</label>
              <select name="vehiculoId" class="form-select" required>
                ${alts.vehiculos
                  .map(
                    (v) =>
                      `<option value="${v.id}" ${v.id === reserva.vehiculoId ? 'selected' : ''}>${escapeHtml(v.placa)} · cap. ${v.capacidad}</option>`,
                  )
                  .join('') || '<option value="">Sin vehículos libres</option>'}
              </select>
            </div>
            <div class="col-md-6">
              <label class="form-label">Conductor alternativo</label>
              <select name="conductorId" class="form-select" required>
                ${alts.conductores
                  .map(
                    (c) =>
                      `<option value="${c.id}" ${c.id === reserva.conductorId ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`,
                  )
                  .join('') || '<option value="">Sin conductores libres</option>'}
              </select>
            </div>
            <div class="col-12">
              <label class="form-label">Motivo de reasignación</label>
              <textarea name="motivo" class="form-control" rows="2" required placeholder="¿Por qué se reasigna?"></textarea>
            </div>
          </div>
          <div class="alternativas-hint mt-3">
            <strong>Alternativas libres:</strong>
            ${alts.vehiculos.map((v) => escapeHtml(v.placa)).join(', ') || 'ninguna'} /
            ${alts.conductores.map((c) => escapeHtml(c.nombre)).join(', ') || 'ninguno'}
          </div>
        </form>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
      <button type="button" class="btn btn-primary" id="btn-guardar-reasignacion">Guardar reasignación</button>
    `,
    onMount: (root, close) => {
      root.querySelector('#btn-guardar-reasignacion').addEventListener('click', () => {
        const form = root.querySelector('#form-reasignar');
        if (!form.reportValidity()) return;
        if (bloquear('reserva.reasignar')) return;
        const fd = new FormData(form);
        const data = loadStore();
        const r = data.reservas.find((x) => x.id === reservaId);
        const prev = { vehiculoId: r.vehiculoId, conductorId: r.conductorId };
        r.vehiculoId = String(fd.get('vehiculoId'));
        r.conductorId = String(fd.get('conductorId'));
        const motivo = String(fd.get('motivo'));
        r.historialReasignacion = r.historialReasignacion || [];
        r.historialReasignacion.push({
          cuando: new Date().toISOString(),
          rol: data.rolActual,
          desde: prev,
          hacia: { vehiculoId: r.vehiculoId, conductorId: r.conductorId },
          motivo,
        });
        r.alertas = alertasReserva(data, r).map((a) => a.codigo);
        saveStore(data);
        registrarAuditoria({
          entidad: 'reserva',
          entidadId: r.id,
          accion: 'reasignar',
          porQue: motivo,
        });
        toast('Reserva reasignada', 'ok');
        close();
        onDone();
      });
    },
  });
}

export function renderReservas(container) {
  const refresh = () => renderReservas(container);
  const store = loadStore();
  const puedeCrear = puede('reserva.crear');
  const puedeAprobar = puede('reserva.aprobar');
  const puedeRechazar = puede('reserva.rechazar');
  const puedeReasignar = puede('reserva.reasignar');
  const lead = puedeAprobar
    ? 'Aprobar, rechazar y reasignar sin superposiciones.'
    : puedeCrear
      ? 'Puedes crear reservas y consultarlas. Aprobar, rechazar y reasignar corresponde al despachador.'
      : 'Consulta de reservas. Este rol no modifica registros.';

  container.innerHTML = `
    <section class="panel">
      <header class="panel__head">
        <div>
          <h1>Reservas</h1>
          <p class="panel__lead">${lead}</p>
        </div>
        <div class="actions-bar">
          ${puedeCrear ? '<button type="button" class="btn btn-primary" id="btn-nueva-reserva">Nueva reserva</button>' : ''}
        </div>
      </header>

      <div class="table-responsive">
        <table class="table align-middle">
          <thead>
            <tr>
              <th>Fecha</th><th>Horario</th><th>Destino</th><th>Pax</th>
              <th>Vehículo</th><th>Conductor</th><th>Estado</th><th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${store.reservas
              .map((r) => {
                const veh = store.vehiculos.find((v) => v.id === r.vehiculoId);
                const con = store.conductores.find((c) => c.id === r.conductorId);
                return `
                <tr>
                  <td>${escapeHtml(r.fecha)}</td>
                  <td>${escapeHtml(r.horaInicio)}–${escapeHtml(r.horaFin)}</td>
                  <td>${escapeHtml(r.destino)}</td>
                  <td>${r.pasajeros}</td>
                  <td>${escapeHtml(veh?.placa || '—')}</td>
                  <td>${escapeHtml(con?.nombre || '—')}</td>
                  <td><span class="badge-estado badge-estado--${escapeHtml(r.estado)}">${labelEstado(r.estado)}</span></td>
                  <td class="actions-inline">
                    ${puedeAprobar && r.estado === 'pendiente' ? `<button type="button" class="btn btn-success btn-sm" data-aprobar="${r.id}">Aprobar</button>` : ''}
                    ${puedeRechazar && r.estado === 'pendiente' ? `<button type="button" class="btn btn-outline-danger btn-sm" data-rechazar="${r.id}">Rechazar</button>` : ''}
                    ${puedeReasignar && ['pendiente', 'aprobada'].includes(r.estado) ? `<button type="button" class="btn btn-outline-primary btn-sm" data-reasignar="${r.id}">Reasignar</button>` : ''}
                    <button type="button" class="btn btn-link btn-sm" data-detalle="${r.id}">Detalle</button>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  container.querySelector('#btn-nueva-reserva')?.addEventListener('click', () => {
    const data = loadStore();
    openModal({
      title: 'Nueva reserva',
      size: 'lg',
      bodyHtml: formReservaHtml(data),
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
        <button type="button" class="btn btn-primary" id="btn-guardar-reserva">Guardar</button>
      `,
      onMount: (root, close) => {
        const form = root.querySelector('#form-reserva');
        const box = root.querySelector('#reserva-alertas');

        const refreshAlerts = () => {
          const draft = leerForm(form);
          const alertas = alertasReserva(loadStore(), draft);
          const conflictos = encontrarConflictos(loadStore(), draft);
          pintarAlertas(box, alertas, conflictos);
        };
        form.addEventListener('change', refreshAlerts);
        refreshAlerts();

        root.querySelector('#btn-guardar-reserva').addEventListener('click', () => {
          if (bloquear('reserva.crear')) return;
          if (!form.reportValidity()) return;
          const draft = leerForm(form);
          if (draft.horaFin <= draft.horaInicio) {
            toast('La hora fin debe ser posterior a la hora inicio', 'error');
            return;
          }
          const st = loadStore();
          if (mantenimientoBloqueaFecha(st, draft.vehiculoId, draft.fecha)) {
            toast('No se puede reservar: el mantenimiento bloquea esa fecha', 'error');
            return;
          }
          const conductor = st.conductores.find((c) => c.id === draft.conductorId);
          if (conductor?.disponibilidad === 'no_disponible') {
            toast('No se puede reservar: el conductor no está disponible', 'error');
            return;
          }
          // Si hay cruce, se guarda pendiente y el despachador reasigna.
          const conflictos = encontrarConflictos(st, draft);
          if (conflictos.conflictosVehiculo.length || conflictos.conflictosConductor.length) {
            const alts = alternativasDisponibles(st, draft);
            openModal({
              title: 'Conflicto de reserva',
              size: 'lg',
              bodyHtml: `
                <div class="alerta alerta--alta alerta--pulse">Hay superposición de vehículo y/o conductor.</div>
                <p>Alternativas libres para que el despachador reasigne:</p>
                <ul>
                  <li><strong>Vehículos:</strong> ${alts.vehiculos.map((v) => escapeHtml(v.placa)).join(', ') || 'ninguno'}</li>
                  <li><strong>Conductores:</strong> ${alts.conductores.map((c) => escapeHtml(c.nombre)).join(', ') || 'ninguno'}</li>
                </ul>
                <p>Puedes guardar la solicitud en estado pendiente. Aprobar, rechazar o reasignar corresponde al despachador.</p>
              `,
              footerHtml: `
                <button type="button" class="btn btn-outline-secondary" data-close-modal>Volver</button>
                <button type="button" class="btn btn-warning" id="btn-guardar-con-conflicto">Guardar como pendiente</button>
              `,
              onMount: (r2, close2) => {
                r2.querySelector('#btn-guardar-con-conflicto').addEventListener('click', () => {
                  if (bloquear('reserva.crear')) return;
                  const id = uid('res');
                  const alertas = alertasReserva(st, draft);
                  st.reservas.unshift({
                    id,
                    ...draft,
                    estado: 'pendiente',
                    solicitante: 'Demo',
                    alertas: [...alertas.map((a) => a.codigo), 'conflicto_horario'],
                    historialReasignacion: [],
                    creadoEn: new Date().toISOString(),
                    creadoPor: st.rolActual,
                  });
                  saveStore(st);
                  registrarAuditoria({
                    entidad: 'reserva',
                    entidadId: id,
                    accion: 'crear_con_conflicto',
                    porQue: draft.motivo,
                  });
                  close2();
                  close();
                  toast('Reserva pendiente creada con alerta de conflicto', 'warn');
                  refresh();
                });
              },
            });
            return;
          }

          const alertas = alertasReserva(st, draft);
          if (alertas.some((a) => a.codigo === 'capacidad_excedida')) {
            toast('Capacidad excedida: reduce pasajeros o cambia de vehículo', 'error');
            pintarAlertas(box, alertas, conflictos);
            return;
          }

          const id = uid('res');
          st.reservas.unshift({
            id,
            ...draft,
            estado: 'pendiente',
            solicitante: 'Demo',
            alertas: alertas.map((a) => a.codigo),
            historialReasignacion: [],
            creadoEn: new Date().toISOString(),
            creadoPor: st.rolActual,
          });
          saveStore(st);
          registrarAuditoria({
            entidad: 'reserva',
            entidadId: id,
            accion: 'crear',
            porQue: draft.motivo,
          });
          toast('Reserva creada', 'ok');
          close();
          refresh();
        });
      },
    });
  });

  container.querySelectorAll('[data-aprobar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bloquear('reserva.aprobar')) return;
      const id = btn.getAttribute('data-aprobar');
      const st = loadStore();
      const r = st.reservas.find((x) => x.id === id);
      if (mantenimientoBloqueaFecha(st, r.vehiculoId, r.fecha)) {
        toast('No se puede aprobar: el mantenimiento bloquea esa fecha', 'error');
        return;
      }
      if (alertasReserva(st, r).some((a) => a.codigo === 'capacidad_excedida' || a.codigo === 'conductor_no_disponible')) {
        toast('No se puede aprobar: revisa capacidad o disponibilidad del conductor', 'error');
        return;
      }
      const conflictos = encontrarConflictos(st, r, r.id);
      if (conflictos.conflictosVehiculo.length || conflictos.conflictosConductor.length) {
        toast('Hay conflicto horario — reasigna antes de aprobar', 'error');
        abrirReasignacion(id, refresh);
        return;
      }
      if (bloquear('reserva.aprobar')) return;
      r.estado = 'aprobada';
      saveStore(st);
      registrarAuditoria({
        entidad: 'reserva',
        entidadId: id,
        accion: 'aprobar',
        porQue: 'Aprobación desde módulo de reservas',
      });
      toast('Reserva aprobada', 'ok');
      refresh();
    });
  });

  container.querySelectorAll('[data-rechazar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bloquear('reserva.rechazar')) return;
      const id = btn.getAttribute('data-rechazar');
      openModal({
        title: 'Rechazar reserva',
        bodyHtml: `
          <label class="form-label">Motivo del rechazo</label>
          <textarea id="motivo-rechazo" class="form-control" rows="3" required></textarea>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
          <button type="button" class="btn btn-danger" id="btn-confirmar-rechazo">Rechazar</button>
        `,
        onMount: (root, close) => {
          root.querySelector('#btn-confirmar-rechazo').addEventListener('click', () => {
            if (bloquear('reserva.rechazar')) return;
            const motivo = root.querySelector('#motivo-rechazo').value.trim();
            if (!motivo) {
              toast('Indica el motivo', 'error');
              return;
            }
            const st = loadStore();
            const r = st.reservas.find((x) => x.id === id);
            r.estado = 'rechazada';
            saveStore(st);
            registrarAuditoria({
              entidad: 'reserva',
              entidadId: id,
              accion: 'rechazar',
              porQue: motivo,
            });
            toast('Reserva rechazada', 'ok');
            close();
            refresh();
          });
        },
      });
    });
  });

  container.querySelectorAll('[data-reasignar]').forEach((btn) => {
    btn.addEventListener('click', () => abrirReasignacion(btn.getAttribute('data-reasignar'), refresh));
  });

  container.querySelectorAll('[data-detalle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const st = loadStore();
      const r = st.reservas.find((x) => x.id === btn.getAttribute('data-detalle'));
      const alertas = alertasReserva(st, r);
      openModal({
        title: `Reserva ${r.id}`,
        size: 'lg',
        bodyHtml: `
          <dl class="detail-dl">
            <div><dt>Destino</dt><dd>${escapeHtml(r.destino)}</dd></div>
            <div><dt>Motivo</dt><dd>${escapeHtml(r.motivo)}</dd></div>
            <div><dt>Solicitante</dt><dd>${escapeHtml(r.solicitante)}</dd></div>
            <div><dt>Estado</dt><dd>${labelEstado(r.estado)}</dd></div>
          </dl>
          <h3>Alertas</h3>
          ${alertas.map((a) => `<div class="alerta alerta--${a.severidad}">${escapeHtml(a.mensaje)}</div>`).join('') || '<p>Sin alertas</p>'}
          <h3>Historial de reasignación</h3>
          <ul>
            ${(r.historialReasignacion || [])
              .map(
                (h) =>
                  `<li>${escapeHtml(h.cuando)} · ${escapeHtml(h.rol)} · ${escapeHtml(h.motivo)} (${escapeHtml(h.desde.vehiculoId)} → ${escapeHtml(h.hacia.vehiculoId)})</li>`,
              )
              .join('') || '<li>Sin reasignaciones</li>'}
          </ul>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>Cerrar</button>`,
      });
    });
  });
}
