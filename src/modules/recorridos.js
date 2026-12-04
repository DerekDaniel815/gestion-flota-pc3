import { loadStore, saveStore, uid } from '../services/storage.js';
import { registrarAuditoria } from '../services/audit.js';
import { puede, bloquear } from '../services/permissions.js';
import { resumenHorasConductor, minutosEntre } from '../services/validators.js';
import { escapeHtml, labelEstado } from '../ui/format.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export function renderRecorridos(container) {
  const refresh = () => renderRecorridos(container);
  const store = loadStore();
  const puedeEditar = puede('recorrido.editar');

  container.innerHTML = `
    <section class="panel">
      <header class="panel__head">
        <div>
          <h1>Recorridos</h1>
          <p class="panel__lead">Tramos, paradas, esperas, descansos y relevos. Horas de trabajo = conducción + espera.</p>
        </div>
      </header>

      <div class="recorrido-list">
        ${store.recorridos
          .map((rec) => {
            const viaje = store.viajes.find((v) => v.id === rec.viajeId);
            const veh = store.vehiculos.find((v) => v.id === rec.vehiculoId);
            const horas = resumenHorasConductor(rec);
            return `
            <article class="panel-card">
              <header class="panel-card__head">
                <div>
                  <h2>${escapeHtml(veh?.placa || rec.vehiculoId)} · viaje ${escapeHtml(rec.viajeId)}</h2>
                  <p>Estado viaje: ${labelEstado(viaje?.estado || '—')}</p>
                </div>
                <div class="actions-bar">
                  ${puedeEditar ? `<button type="button" class="btn btn-outline-primary btn-sm" data-add-tramo="${rec.id}">Añadir tramo</button>
                  <button type="button" class="btn btn-outline-secondary btn-sm" data-add-relevo="${rec.id}">Registrar relevo</button>` : ''}
                </div>
              </header>

              <h3>Tramos</h3>
              <div class="table-responsive">
                <table class="table table-sm">
                  <thead>
                    <tr><th>Tipo</th><th>Desde</th><th>Hasta</th><th>Hora</th><th>Odómetro</th><th>Conductor</th><th>Min</th></tr>
                  </thead>
                  <tbody>
                    ${(rec.tramos || [])
                      .map((t) => {
                        const con = store.conductores.find((c) => c.id === t.conductorId);
                        return `<tr>
                          <td>${escapeHtml(t.tipo)}</td>
                          <td>${escapeHtml(t.desde)}</td>
                          <td>${escapeHtml(t.hasta)}</td>
                          <td>${escapeHtml(t.horaInicio)}–${escapeHtml(t.horaFin)}</td>
                          <td>${t.odometroInicio}→${t.odometroFin}</td>
                          <td>${escapeHtml(con?.nombre || '—')}</td>
                          <td>${minutosEntre(t.horaInicio, t.horaFin)}</td>
                        </tr>`;
                      })
                      .join('') || '<tr><td colspan="7">Sin tramos aún</td></tr>'}
                  </tbody>
                </table>
              </div>

              <div class="row g-3">
                <div class="col-md-4">
                  <h3>Paradas</h3>
                  <ul>${(rec.paradas || []).map((p) => `<li>${escapeHtml(p.lugar)} (${p.minutos} min)</li>`).join('') || '<li>Ninguna</li>'}</ul>
                </div>
                <div class="col-md-4">
                  <h3>Esperas</h3>
                  <ul>${(rec.esperas || []).map((p) => `<li>${escapeHtml(p.motivo)} (${p.minutos} min)</li>`).join('') || '<li>Ninguna</li>'}</ul>
                </div>
                <div class="col-md-4">
                  <h3>Descansos / relevos</h3>
                  <ul>
                    ${(rec.descansos || []).map((p) => `<li>Descanso ${p.minutos} min</li>`).join('')}
                    ${(rec.relevos || [])
                      .map(
                        (p) =>
                          `<li>Relevo ${escapeHtml(p.hora)} @ ${p.odometro} km (${escapeHtml(p.de)} → ${escapeHtml(p.a)})</li>`,
                      )
                      .join('')}
                    ${!(rec.descansos || []).length && !(rec.relevos || []).length ? '<li>Ninguno</li>' : ''}
                  </ul>
                </div>
              </div>

              <h3>Km / horas por conductor</h3>
              <div class="table-responsive">
                <table class="table table-sm">
                  <thead><tr><th>Conductor</th><th>Km</th><th>Conducción</th><th>Espera</th><th>Horas trabajo</th><th>Descanso</th></tr></thead>
                  <tbody>
                    ${Object.entries(horas)
                      .map(([cid, h]) => {
                        const con = store.conductores.find((c) => c.id === cid);
                        return `<tr>
                          <td>${escapeHtml(con?.nombre || cid)}</td>
                          <td>${h.km}</td>
                          <td>${(h.conduccionMin / 60).toFixed(2)} h</td>
                          <td>${(h.esperaMin / 60).toFixed(2)} h</td>
                          <td><strong>${h.horasTrabajo} h</strong></td>
                          <td>${h.horasDescanso} h</td>
                        </tr>`;
                      })
                      .join('') || '<tr><td colspan="6">Sin datos</td></tr>'}
                  </tbody>
                </table>
              </div>
            </article>`;
          })
          .join('') || '<p>No hay recorridos.</p>'}
      </div>
    </section>
  `;

  container.querySelectorAll('[data-add-tramo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bloquear('recorrido.editar')) return;
      const recId = btn.getAttribute('data-add-tramo');
      const st = loadStore();
      openModal({
        title: 'Añadir tramo',
        size: 'lg',
        bodyHtml: `
          <form id="form-tramo" class="row g-3">
            <div class="col-md-4">
              <label class="form-label">Tipo</label>
              <select name="tipo" class="form-select" required>
                <option value="conduccion">Conducción</option>
                <option value="espera">Espera</option>
                <option value="descanso">Descanso</option>
                <option value="parada">Parada</option>
              </select>
            </div>
            <div class="col-md-4">
              <label class="form-label">Desde</label>
              <input name="desde" class="form-control" required />
            </div>
            <div class="col-md-4">
              <label class="form-label">Hasta</label>
              <input name="hasta" class="form-control" required />
            </div>
            <div class="col-md-3">
              <label class="form-label">Hora inicio</label>
              <input type="time" name="horaInicio" class="form-control" required />
            </div>
            <div class="col-md-3">
              <label class="form-label">Hora fin</label>
              <input type="time" name="horaFin" class="form-control" required />
            </div>
            <div class="col-md-3">
              <label class="form-label">Odómetro inicio</label>
              <input type="number" name="odometroInicio" class="form-control" required />
            </div>
            <div class="col-md-3">
              <label class="form-label">Odómetro fin</label>
              <input type="number" name="odometroFin" class="form-control" required />
            </div>
            <div class="col-md-6">
              <label class="form-label">Conductor</label>
              <select name="conductorId" class="form-select" required>
                ${st.conductores.map((c) => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('')}
              </select>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
          <button type="button" class="btn btn-primary" id="btn-save-tramo">Guardar</button>
        `,
        onMount: (root, close) => {
          root.querySelector('#btn-save-tramo').addEventListener('click', () => {
            if (bloquear('recorrido.editar')) return;
            const form = root.querySelector('#form-tramo');
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const data = loadStore();
            const rec = data.recorridos.find((r) => r.id === recId);
            const tramo = {
              id: uid('tr'),
              tipo: String(fd.get('tipo')),
              desde: String(fd.get('desde')),
              hasta: String(fd.get('hasta')),
              horaInicio: String(fd.get('horaInicio')),
              horaFin: String(fd.get('horaFin')),
              odometroInicio: Number(fd.get('odometroInicio')),
              odometroFin: Number(fd.get('odometroFin')),
              conductorId: String(fd.get('conductorId')),
            };
            if (tramo.horaFin <= tramo.horaInicio) {
              toast('Hora fin debe ser posterior', 'error');
              return;
            }
            if (tramo.odometroFin < tramo.odometroInicio) {
              toast('Odómetro fin no puede ser menor que inicio', 'error');
              return;
            }
            rec.tramos.push(tramo);
            const mins = minutosEntre(tramo.horaInicio, tramo.horaFin);
            if (tramo.tipo === 'espera') {
              rec.esperas.push({ motivo: `${tramo.desde}`, minutos: mins });
            }
            if (tramo.tipo === 'parada') {
              rec.paradas.push({ lugar: tramo.hasta, minutos: mins });
            }
            if (tramo.tipo === 'descanso') {
              rec.descansos.push({ minutos: mins });
            }
            saveStore(data);
            registrarAuditoria({
              entidad: 'recorrido',
              entidadId: recId,
              accion: 'add_tramo',
              porQue: `Tramo ${tramo.tipo}`,
            });
            toast('Tramo añadido', 'ok');
            close();
            refresh();
          });
        },
      });
    });
  });

  container.querySelectorAll('[data-add-relevo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bloquear('recorrido.editar')) return;
      const recId = btn.getAttribute('data-add-relevo');
      const st = loadStore();
      openModal({
        title: 'Registrar relevo',
        bodyHtml: `
          <form id="form-relevo" class="row g-3">
            <div class="col-md-6">
              <label class="form-label">De conductor</label>
              <select name="de" class="form-select" required>
                ${st.conductores.map((c) => `<option value="${c.nombre}">${escapeHtml(c.nombre)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-6">
              <label class="form-label">A conductor</label>
              <select name="a" class="form-select" required>
                ${st.conductores.map((c) => `<option value="${c.nombre}">${escapeHtml(c.nombre)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-6">
              <label class="form-label">Hora</label>
              <input type="time" name="hora" class="form-control" required />
            </div>
            <div class="col-md-6">
              <label class="form-label">Odómetro</label>
              <input type="number" name="odometro" class="form-control" required />
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
          <button type="button" class="btn btn-primary" id="btn-save-relevo">Guardar</button>
        `,
        onMount: (root, close) => {
          root.querySelector('#btn-save-relevo').addEventListener('click', () => {
            if (bloquear('recorrido.editar')) return;
            const form = root.querySelector('#form-relevo');
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const data = loadStore();
            const rec = data.recorridos.find((r) => r.id === recId);
            rec.relevos.push({
              de: String(fd.get('de')),
              a: String(fd.get('a')),
              hora: String(fd.get('hora')),
              odometro: Number(fd.get('odometro')),
            });
            saveStore(data);
            registrarAuditoria({
              entidad: 'recorrido',
              entidadId: recId,
              accion: 'relevo',
              porQue: `Relevo ${fd.get('de')} → ${fd.get('a')}`,
            });
            toast('Relevo registrado', 'ok');
            close();
            refresh();
          });
        },
      });
    });
  });
}
