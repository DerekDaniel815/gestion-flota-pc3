import { loadStore, saveStore, uid } from '../services/storage.js';
import { registrarAuditoria } from '../services/audit.js';
import { puede, bloquear } from '../services/permissions.js';
import { escapeHtml, labelEstado, fmtMoney } from '../ui/format.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export function renderMantenimiento(container) {
  const refresh = () => renderMantenimiento(container);
  const store = loadStore();
  const puedeEditar = puede('mantenimiento.editar');

  container.innerHTML = `
    <section class="panel">
      <header class="panel__head">
        <div>
          <h1>Mantenimiento</h1>
          <p class="panel__lead">Programación por fecha o km, inmovilización, costos y bloqueo de reservas.</p>
        </div>
        <div class="actions-bar">
          ${puedeEditar ? '<button type="button" class="btn btn-primary" id="btn-nuevo-manto">Nuevo mantenimiento</button>' : ''}
        </div>
      </header>

      <div class="table-responsive">
        <table class="table align-middle">
          <thead>
            <tr>
              <th>Vehículo</th><th>Tipo</th><th>Motivo / alerta</th><th>Programa</th>
              <th>Estado</th><th>Costo</th><th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${store.mantenimientos
              .map((m) => {
                const veh = store.vehiculos.find((v) => v.id === m.vehiculoId);
                return `
                <tr>
                  <td>${escapeHtml(veh?.placa || '—')}</td>
                  <td>${escapeHtml(m.tipo)}</td>
                  <td>
                    <div>${escapeHtml(m.motivo)}</div>
                    <div class="alerta alerta--media alerta--inline">${escapeHtml(m.motivoAlerta)}</div>
                  </td>
                  <td>
                    ${m.programadoPor === 'km' ? `${m.kmProgramado} km` : escapeHtml(m.fechaProgramada || '—')}
                  </td>
                  <td>
                    <span class="badge-estado badge-estado--${escapeHtml(m.estado)}">${labelEstado(m.estado)}</span>
                    ${m.bloqueaReservas ? '<span class="badge-estado badge-estado--alta">Bloquea reservas</span>' : ''}
                  </td>
                  <td>${m.costo != null ? fmtMoney(m.costo) : '—'}</td>
                  <td class="actions-inline">
                    ${puedeEditar && m.estado === 'programado' ? `<button type="button" class="btn btn-warning btn-sm" data-ingresar="${m.id}">Ingresar / inmovilizar</button>` : ''}
                    ${puedeEditar && m.estado === 'inmovilizado' ? `<button type="button" class="btn btn-success btn-sm" data-liberar="${m.id}">Liberar</button>` : ''}
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  container.querySelector('#btn-nuevo-manto')?.addEventListener('click', () => {
    if (bloquear('mantenimiento.editar')) return;
    const st = loadStore();
    openModal({
      title: 'Nuevo mantenimiento',
      size: 'lg',
      bodyHtml: `
        <form id="form-manto" class="row g-3">
          <div class="col-md-6">
            <label class="form-label">Vehículo</label>
            <select name="vehiculoId" class="form-select" required>
              ${st.vehiculos.map((v) => `<option value="${v.id}">${escapeHtml(v.placa)} · ${v.odometro} km</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label">Tipo</label>
            <select name="tipo" class="form-select" required>
              <option value="preventivo">Preventivo</option>
              <option value="correctivo">Correctivo</option>
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label">Programado por</label>
            <select name="programadoPor" class="form-select" required>
              <option value="fecha">Fecha</option>
              <option value="km">Kilómetros</option>
            </select>
          </div>
          <div class="col-md-6" id="wrap-fecha">
            <label class="form-label">Fecha programada</label>
            <input type="date" name="fechaProgramada" class="form-control" />
          </div>
          <div class="col-md-6" id="wrap-km" hidden>
            <label class="form-label">Km programado</label>
            <input type="number" name="kmProgramado" class="form-control" />
          </div>
          <div class="col-12">
            <label class="form-label">Motivo</label>
            <input name="motivo" class="form-control" required />
          </div>
          <div class="col-12">
            <label class="form-label">Motivo de alerta</label>
            <input name="motivoAlerta" class="form-control" required />
          </div>
          <div class="col-12 form-check ms-1">
            <input class="form-check-input" type="checkbox" name="inmovilizarYa" id="inmovilizarYa" />
            <label class="form-check-label" for="inmovilizarYa">Inmovilizar ahora (bloquea reservas)</label>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
        <button type="button" class="btn btn-primary" id="btn-save-manto">Guardar</button>
      `,
      onMount: (root, close) => {
        const form = root.querySelector('#form-manto');
        const sync = () => {
          const byKm = form.programadoPor.value === 'km';
          root.querySelector('#wrap-km').hidden = !byKm;
          root.querySelector('#wrap-fecha').hidden = byKm;
        };
        form.programadoPor.addEventListener('change', sync);
        sync();

        root.querySelector('#btn-save-manto').addEventListener('click', () => {
          if (bloquear('mantenimiento.editar')) return;
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const data = loadStore();
          const inmovilizar = form.inmovilizarYa.checked;
          const vehiculoId = String(fd.get('vehiculoId'));
          const m = {
            id: uid('man'),
            vehiculoId,
            tipo: String(fd.get('tipo')),
            motivo: String(fd.get('motivo')),
            motivoAlerta: String(fd.get('motivoAlerta')),
            programadoPor: String(fd.get('programadoPor')),
            fechaProgramada: String(fd.get('fechaProgramada') || '') || null,
            kmProgramado: fd.get('kmProgramado') ? Number(fd.get('kmProgramado')) : null,
            fechaIngreso: inmovilizar ? new Date().toISOString().slice(0, 10) : null,
            fechaLiberacion: null,
            odometroIngreso: inmovilizar
              ? data.vehiculos.find((v) => v.id === vehiculoId)?.odometro
              : null,
            costo: null,
            estado: inmovilizar ? 'inmovilizado' : 'programado',
            bloqueaReservas: inmovilizar,
            creadoEn: new Date().toISOString(),
            creadoPor: data.rolActual,
          };
          data.mantenimientos.unshift(m);
          if (inmovilizar) {
            const veh = data.vehiculos.find((v) => v.id === vehiculoId);
            if (veh) veh.estado = 'mantenimiento';
            // Cancelar/bloquear reservas futuras pendientes/aprobadas
            data.reservas.forEach((r) => {
              if (
                r.vehiculoId === vehiculoId &&
                ['pendiente', 'aprobada'].includes(r.estado)
              ) {
                r.alertas = [...new Set([...(r.alertas || []), 'vehiculo_inmovilizado'])];
              }
            });
          }
          saveStore(data);
          registrarAuditoria({
            entidad: 'mantenimiento',
            entidadId: m.id,
            accion: inmovilizar ? 'inmovilizar' : 'programar',
            porQue: m.motivoAlerta,
          });
          toast(inmovilizar ? 'Vehículo inmovilizado — reservas bloqueadas' : 'Mantenimiento programado', 'ok');
          close();
          refresh();
        });
      },
    });
  });

  container.querySelectorAll('[data-ingresar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bloquear('mantenimiento.editar')) return;
      const id = btn.getAttribute('data-ingresar');
      const data = loadStore();
      const m = data.mantenimientos.find((x) => x.id === id);
      m.estado = 'inmovilizado';
      m.bloqueaReservas = true;
      m.fechaIngreso = new Date().toISOString().slice(0, 10);
      const veh = data.vehiculos.find((v) => v.id === m.vehiculoId);
      if (veh) {
        m.odometroIngreso = veh.odometro;
        veh.estado = 'mantenimiento';
      }
      data.reservas.forEach((r) => {
        if (r.vehiculoId === m.vehiculoId && ['pendiente', 'aprobada'].includes(r.estado)) {
          r.alertas = [...new Set([...(r.alertas || []), 'vehiculo_inmovilizado'])];
        }
      });
      saveStore(data);
      registrarAuditoria({
        entidad: 'mantenimiento',
        entidadId: id,
        accion: 'inmovilizar',
        porQue: m.motivoAlerta,
      });
      toast('Ingreso registrado — reservas bloqueadas', 'warn');
      refresh();
    });
  });

  container.querySelectorAll('[data-liberar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bloquear('mantenimiento.editar')) return;
      const id = btn.getAttribute('data-liberar');
      openModal({
        title: 'Liberar vehículo',
        bodyHtml: `
          <form id="form-liberar">
            <label class="form-label">Costo del mantenimiento (PEN)</label>
            <input type="number" step="0.01" name="costo" class="form-control" required />
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
          <button type="button" class="btn btn-success" id="btn-confirmar-liberar">Liberar</button>
        `,
        onMount: (root, close) => {
          root.querySelector('#btn-confirmar-liberar').addEventListener('click', () => {
            if (bloquear('mantenimiento.editar')) return;
            const form = root.querySelector('#form-liberar');
            if (!form.reportValidity()) return;
            const data = loadStore();
            const m = data.mantenimientos.find((x) => x.id === id);
            m.costo = Number(new FormData(form).get('costo'));
            m.estado = 'liberado';
            m.bloqueaReservas = false;
            m.fechaLiberacion = new Date().toISOString().slice(0, 10);
            const veh = data.vehiculos.find((v) => v.id === m.vehiculoId);
            if (veh) veh.estado = 'disponible';
            saveStore(data);
            registrarAuditoria({
              entidad: 'mantenimiento',
              entidadId: id,
              accion: 'liberar',
              porQue: `Liberación con costo ${m.costo}`,
            });
            toast('Vehículo liberado', 'ok');
            close();
            refresh();
          });
        },
      });
    });
  });
}
