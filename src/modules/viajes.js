import { loadStore, saveStore, uid } from '../services/storage.js';
import { registrarAuditoria } from '../services/audit.js';
import { puede, bloquear } from '../services/permissions.js';
import {
  validarCierreViaje,
  alertaInterferenciaReservaPosterior,
  vehiculoInmovilizado,
} from '../services/validators.js';
import { labelEstado, escapeHtml, fmtDate } from '../ui/format.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export function renderViajes(container) {
  const refresh = () => renderViajes(container);
  const store = loadStore();
  const puedeDespachar = puede('viaje.despachar');
  const puedeCerrar = puede('viaje.cerrar');

  container.innerHTML = `
    <section class="panel">
      <header class="panel__head">
        <div>
          <h1>Despacho y viajes</h1>
          <p class="panel__lead">${
            puedeDespachar
              ? 'Salida/retorno con odómetro; programado vs ocurrido; validación de cierre.'
              : 'Consulta de viajes. Despachar, registrar el retorno y cerrar corresponde al despachador.'
          }</p>
        </div>
        <div class="actions-bar">
          ${puedeDespachar ? '<button type="button" class="btn btn-primary" id="btn-despachar">Despachar desde reserva</button>' : ''}
        </div>
      </header>

      <div class="table-responsive">
        <table class="table align-middle">
          <thead>
            <tr>
              <th>ID</th><th>Vehículo</th><th>Conductor</th><th>Programado</th>
              <th>Ocurrido</th><th>Odómetro</th><th>Estado</th><th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${store.viajes
              .map((v) => {
                const veh = store.vehiculos.find((x) => x.id === v.vehiculoId);
                const con = store.conductores.find((x) => x.id === v.conductorId);
                return `
                <tr>
                  <td>${escapeHtml(v.id)}</td>
                  <td>${escapeHtml(veh?.placa || '—')}</td>
                  <td>${escapeHtml(con?.nombre || '—')}</td>
                  <td>
                    <div>Salida ${fmtDate(v.programadoSalida)}</div>
                    <div>Retorno ${fmtDate(v.programadoRetorno)}</div>
                  </td>
                  <td>
                    <div>Salida ${fmtDate(v.ocurridoSalida)}</div>
                    <div>Retorno ${fmtDate(v.ocurridoRetorno)}</div>
                  </td>
                  <td>${v.odometroSalida ?? '—'} → ${v.odometroRetorno ?? '—'}</td>
                  <td><span class="badge-estado badge-estado--${escapeHtml(v.estado)}">${labelEstado(v.estado)}</span></td>
                  <td class="actions-inline">
                    ${puedeCerrar && v.estado === 'en_curso' ? `<button type="button" class="btn btn-warning btn-sm" data-cerrar="${v.id}">Registrar retorno</button>` : ''}
                    <button type="button" class="btn btn-link btn-sm" data-ver="${v.id}">Ver</button>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  container.querySelector('#btn-despachar')?.addEventListener('click', () => {
    if (bloquear('viaje.despachar')) return;
    const st = loadStore();
    const candidatas = st.reservas.filter((r) => r.estado === 'aprobada');
    openModal({
      title: 'Despachar viaje',
      size: 'lg',
      bodyHtml: `
        <form id="form-despacho">
          <div class="mb-3">
            <label class="form-label">Reserva aprobada</label>
            <select name="reservaId" class="form-select" required>
              ${candidatas
                .map((r) => {
                  const veh = st.vehiculos.find((v) => v.id === r.vehiculoId);
                  return `<option value="${r.id}">${escapeHtml(r.fecha)} ${escapeHtml(r.horaInicio)} · ${escapeHtml(r.destino)} · ${escapeHtml(veh?.placa || '')}</option>`;
                })
                .join('') || '<option value="">No hay reservas aprobadas</option>'}
            </select>
          </div>
          <div class="row g-3">
            <div class="col-md-6">
              <label class="form-label">Fecha/hora salida ocurrida</label>
              <input type="datetime-local" name="ocurridoSalida" class="form-control" required />
            </div>
            <div class="col-md-6">
              <label class="form-label">Odómetro salida</label>
              <input type="number" name="odometroSalida" class="form-control" required />
            </div>
          </div>
          <div id="pre-despacho-alerta" class="mt-3"></div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
        <button type="button" class="btn btn-primary" id="btn-confirmar-despacho">Despachar</button>
      `,
      onMount: (root, close) => {
        const form = root.querySelector('#form-despacho');
        const alertaBox = root.querySelector('#pre-despacho-alerta');

        const syncOdo = () => {
          const data = loadStore();
          const reservaId = form.reservaId.value;
          const r = data.reservas.find((x) => x.id === reservaId);
          if (!r) return;
          const veh = data.vehiculos.find((v) => v.id === r.vehiculoId);
          form.odometroSalida.value = veh?.odometro ?? '';
          const now = new Date();
          const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16);
          form.ocurridoSalida.value = local;

          const msgs = [];
          if (vehiculoInmovilizado(data, r.vehiculoId)) {
            msgs.push(`<div class="alerta alerta--alta">Vehículo inmovilizado: no despachar.</div>`);
          }
          const kmRest = veh.proximoMantenimientoKm - veh.odometro;
          if (kmRest <= 1000) {
            msgs.push(
              `<div class="alerta alerta--media">Alerta pre-despacho: faltan ${kmRest} km para el próximo mantenimiento (${veh.proximoMantenimientoKm} km).</div>`,
            );
          }
          alertaBox.innerHTML = msgs.join('');
        };
        form.reservaId.addEventListener('change', syncOdo);
        syncOdo();

        root.querySelector('#btn-confirmar-despacho').addEventListener('click', () => {
          if (bloquear('viaje.despachar')) return;
          if (!form.reportValidity()) return;
          const data = loadStore();
          const r = data.reservas.find((x) => x.id === form.reservaId.value);
          if (!r) {
            toast('Selecciona una reserva', 'error');
            return;
          }
          if (vehiculoInmovilizado(data, r.vehiculoId)) {
            toast('No se puede despachar: vehículo inmovilizado', 'error');
            return;
          }
          // Una reserva aprobada solo genera un viaje.
          if (data.viajes.some((v) => v.reservaId === r.id && v.estado !== 'cancelada')) {
            toast('Esa reserva ya tiene un viaje. No se despacha dos veces.', 'error');
            return;
          }
          const odo = Number(form.odometroSalida.value);
          const vehActual = data.vehiculos.find((v) => v.id === r.vehiculoId);
          if (vehActual && odo < Number(vehActual.odometro)) {
            toast('El odómetro de salida es menor que la lectura actual del vehículo', 'error');
            return;
          }
          const ocurridoSalida = new Date(form.ocurridoSalida.value).toISOString();
          const programadoSalida = new Date(`${r.fecha}T${r.horaInicio}:00`).toISOString();
          const programadoRetorno = new Date(`${r.fecha}T${r.horaFin}:00`).toISOString();
          const id = uid('via');
          data.viajes.unshift({
            id,
            reservaId: r.id,
            vehiculoId: r.vehiculoId,
            conductorId: r.conductorId,
            estado: 'en_curso',
            programadoSalida,
            programadoRetorno,
            ocurridoSalida,
            ocurridoRetorno: null,
            odometroSalida: odo,
            odometroRetorno: null,
            alertas: [],
            creadoEn: new Date().toISOString(),
            creadoPor: data.rolActual,
          });
          r.estado = 'en_curso';
          const veh = data.vehiculos.find((v) => v.id === r.vehiculoId);
          const con = data.conductores.find((c) => c.id === r.conductorId);
          if (veh) veh.estado = 'en_viaje';
          if (con) con.disponibilidad = 'en_viaje';
          data.recorridos.unshift({
            id: uid('rec'),
            viajeId: id,
            vehiculoId: r.vehiculoId,
            tramos: [],
            paradas: [],
            esperas: [],
            descansos: [],
            relevos: [],
          });
          saveStore(data);
          registrarAuditoria({
            entidad: 'viaje',
            entidadId: id,
            accion: 'despachar',
            porQue: `Despacho de reserva ${r.id}`,
          });
          toast('Viaje despachado', 'ok');
          close();
          refresh();
        });
      },
    });
  });

  container.querySelectorAll('[data-cerrar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bloquear('viaje.cerrar')) return;
      const viajeId = btn.getAttribute('data-cerrar');
      const st = loadStore();
      const viaje = st.viajes.find((v) => v.id === viajeId);
      const rec = st.recorridos.find((r) => r.viajeId === viajeId);

      openModal({
        title: 'Registrar retorno',
        size: 'lg',
        bodyHtml: `
          <form id="form-retorno">
            <div class="row g-3">
              <div class="col-md-6">
                <label class="form-label">Fecha/hora retorno ocurrida</label>
                <input type="datetime-local" name="ocurridoRetorno" class="form-control" required />
              </div>
              <div class="col-md-6">
                <label class="form-label">Odómetro retorno</label>
                <input type="number" name="odometroRetorno" class="form-control" value="${viaje.odometroSalida}" required />
              </div>
            </div>
            <p class="mt-3 text-muted">Odómetro salida: <strong>${viaje.odometroSalida}</strong>. Los tramos del recorrido deben cuadrar.</p>
            <div id="retorno-errores" class="mt-3"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
          <button type="button" class="btn btn-primary" id="btn-cerrar-viaje">Cerrar viaje</button>
        `,
        onMount: (root, close) => {
          const form = root.querySelector('#form-retorno');
          const now = new Date();
          form.ocurridoRetorno.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16);

          root.querySelector('#btn-cerrar-viaje').addEventListener('click', () => {
            if (bloquear('viaje.cerrar')) return;
            if (!form.reportValidity()) return;
            const data = loadStore();
            const v = data.viajes.find((x) => x.id === viajeId);
            const recorrido = data.recorridos.find((r) => r.viajeId === viajeId);
            const odometroRetorno = Number(form.odometroRetorno.value);
            const ocurridoRetorno = new Date(form.ocurridoRetorno.value).toISOString();
            const errores = validarCierreViaje({
              odometroSalida: v.odometroSalida,
              odometroRetorno,
              tramos: recorrido?.tramos || [],
            });
            const box = root.querySelector('#retorno-errores');
            if (errores.length) {
              box.innerHTML = errores
                .map((e) => `<div class="alerta alerta--alta">${escapeHtml(e)}</div>`)
                .join('');
              toast('No se puede cerrar: corrige odómetro/tramos', 'error');
              return;
            }

            const interferencia = alertaInterferenciaReservaPosterior(
              data,
              v,
              odometroRetorno,
              ocurridoRetorno,
            );
            if (interferencia) {
              box.innerHTML = `<div class="alerta alerta--media">${escapeHtml(interferencia.mensaje)}</div>`;
            }

            v.ocurridoRetorno = ocurridoRetorno;
            v.odometroRetorno = odometroRetorno;
            v.estado = 'cerrado';
            if (interferencia) v.alertas.push('interferencia_reserva_posterior');

            const veh = data.vehiculos.find((x) => x.id === v.vehiculoId);
            const con = data.conductores.find((x) => x.id === v.conductorId);
            if (veh) {
              veh.odometro = odometroRetorno;
              veh.estado = 'disponible';
            }
            if (con) con.disponibilidad = 'disponible';
            if (v.reservaId) {
              const r = data.reservas.find((x) => x.id === v.reservaId);
              if (r) r.estado = 'cerrada';
            }
            saveStore(data);
            registrarAuditoria({
              entidad: 'viaje',
              entidadId: v.id,
              accion: 'cerrar',
              porQue: 'Retorno registrado con odómetro validado',
            });
            toast('Viaje cerrado', 'ok');
            close();
            refresh();
          });
        },
      });
    });
  });

  container.querySelectorAll('[data-ver]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const st = loadStore();
      const v = st.viajes.find((x) => x.id === btn.getAttribute('data-ver'));
      openModal({
        title: `Viaje ${v.id}`,
        bodyHtml: `
          <dl class="detail-dl">
            <div><dt>Programado salida</dt><dd>${fmtDate(v.programadoSalida)}</dd></div>
            <div><dt>Ocurrido salida</dt><dd>${fmtDate(v.ocurridoSalida)}</dd></div>
            <div><dt>Programado retorno</dt><dd>${fmtDate(v.programadoRetorno)}</dd></div>
            <div><dt>Ocurrido retorno</dt><dd>${fmtDate(v.ocurridoRetorno)}</dd></div>
            <div><dt>Odómetro</dt><dd>${v.odometroSalida} → ${v.odometroRetorno ?? '—'}</dd></div>
            <div><dt>Alertas</dt><dd>${(v.alertas || []).join(', ') || 'ninguna'}</dd></div>
          </dl>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>Cerrar</button>`,
      });
    });
  });
}
