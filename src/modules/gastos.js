import { loadStore, saveStore, uid } from '../services/storage.js';
import { registrarAuditoria } from '../services/audit.js';
import { puede, bloquear } from '../services/permissions.js';
import { detectarDuplicadosGasto } from '../services/validators.js';
import { fmtMoney, escapeHtml, labelEstado } from '../ui/format.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export function renderGastos(container) {
  const refresh = () => renderGastos(container);
  const store = loadStore();
  const puedeRegistrar = puede('gasto.registrar');

  container.innerHTML = `
    <section class="panel">
      <header class="panel__head">
        <div>
          <h1>Combustible y gastos</h1>
          <p class="panel__lead">Litros, precio, odómetro, comprobantes, duplicados y rendimiento.</p>
        </div>
        <div class="actions-bar">
          ${puedeRegistrar ? '<button type="button" class="btn btn-primary" id="btn-nuevo-gasto">Registrar gasto</button>' : ''}
        </div>
      </header>

      <div class="table-responsive movimientos-table-wrap">
        <table class="table align-middle movimientos-table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Tipo</th>
              <th>Vehículo</th>
              <th>Importe</th>
              <th>Estado</th>
              <th class="col-extra">Detalle</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${store.gastos
              .map((g) => {
                const veh = store.vehiculos.find((v) => v.id === g.vehiculoId);
                return `
                <tr class="${g.estado === 'observado_duplicado' ? 'row-alerta' : ''}">
                  <td data-label="Fecha">${escapeHtml(g.fecha)}</td>
                  <td data-label="Tipo">${escapeHtml(g.tipo)}</td>
                  <td data-label="Vehículo">${escapeHtml(veh?.placa || '—')}</td>
                  <td data-label="Importe">${fmtMoney(g.importe)}</td>
                  <td data-label="Estado"><span class="badge-estado badge-estado--${escapeHtml(g.estado)}">${labelEstado(g.estado)}</span></td>
                  <td class="col-extra" data-label="Detalle">
                    ${g.tipo === 'combustible' ? `${g.litros ?? '—'} L · ${g.compradoVsMedido || '—'} · rend. ${g.rendimientoCalculado ?? 'pendiente'}` : escapeHtml(g.comprobante || 'sin comprobante')}
                    ${(g.faltantes || []).length ? `<div class="faltantes">Faltantes: ${g.faltantes.map(escapeHtml).join('; ')}</div>` : ''}
                  </td>
                  <td><button type="button" class="btn btn-link btn-sm" data-ver="${g.id}">Ver</button></td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  container.querySelector('#btn-nuevo-gasto')?.addEventListener('click', () => {
    if (bloquear('gasto.registrar')) return;
    const st = loadStore();
    openModal({
      title: 'Registrar gasto',
      size: 'lg',
      bodyHtml: `
        <form id="form-gasto" class="row g-3">
          <div class="col-md-4">
            <label class="form-label">Tipo</label>
            <select name="tipo" class="form-select" required>
              <option value="combustible">Combustible</option>
              <option value="peaje">Peaje</option>
              <option value="estacionamiento">Estacionamiento</option>
              <option value="otro">Otro</option>
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label">Vehículo</label>
            <select name="vehiculoId" class="form-select" required>
              ${st.vehiculos.map((v) => `<option value="${v.id}">${escapeHtml(v.placa)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label">Fecha</label>
            <input type="date" name="fecha" class="form-control" value="${new Date().toISOString().slice(0, 10)}" required />
          </div>
          <div class="col-md-3 fuel-only">
            <label class="form-label">Litros</label>
            <input type="number" step="0.1" name="litros" class="form-control" />
          </div>
          <div class="col-md-3 fuel-only">
            <label class="form-label">Precio/L</label>
            <input type="number" step="0.01" name="precioLitro" class="form-control" />
          </div>
          <div class="col-md-3">
            <label class="form-label">Importe</label>
            <input type="number" step="0.01" name="importe" class="form-control" required />
          </div>
          <div class="col-md-3">
            <label class="form-label">Odómetro</label>
            <input type="number" name="odometro" class="form-control" required />
          </div>
          <div class="col-md-4">
            <label class="form-label">Comprobante</label>
            <input name="comprobante" class="form-control" />
          </div>
          <div class="col-md-4 fuel-only">
            <label class="form-label">Comprado vs medido</label>
            <select name="compradoVsMedido" class="form-select">
              <option value="comprado">Comprado</option>
              <option value="medido">Medido</option>
              <option value="pendiente">Pendiente</option>
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label">Viaje (opcional)</label>
            <select name="viajeId" class="form-select">
              <option value="">—</option>
              ${st.viajes.map((v) => `<option value="${v.id}">${escapeHtml(v.id)}</option>`).join('')}
            </select>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
        <button type="button" class="btn btn-primary" id="btn-save-gasto">Guardar</button>
      `,
      onMount: (root, close) => {
        const form = root.querySelector('#form-gasto');
        const syncFuel = () => {
          const isFuel = form.tipo.value === 'combustible';
          root.querySelectorAll('.fuel-only').forEach((el) => {
            el.style.display = isFuel ? '' : 'none';
          });
        };
        form.tipo.addEventListener('change', syncFuel);
        syncFuel();

        form.litros?.addEventListener('input', () => {
          if (form.tipo.value !== 'combustible') return;
          const l = Number(form.litros.value);
          const p = Number(form.precioLitro.value);
          if (l && p) form.importe.value = (l * p).toFixed(2);
        });
        form.precioLitro?.addEventListener('input', () => form.litros.dispatchEvent(new Event('input')));

        root.querySelector('#btn-save-gasto').addEventListener('click', () => {
          if (bloquear('gasto.registrar')) return;
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const data = loadStore();
          const veh = data.vehiculos.find((v) => v.id === String(fd.get('vehiculoId')));
          const gasto = {
            id: uid('gas'),
            tipo: String(fd.get('tipo')),
            vehiculoId: String(fd.get('vehiculoId')),
            viajeId: String(fd.get('viajeId') || '') || null,
            fecha: String(fd.get('fecha')),
            litros: fd.get('litros') ? Number(fd.get('litros')) : null,
            precioLitro: fd.get('precioLitro') ? Number(fd.get('precioLitro')) : null,
            importe: Number(fd.get('importe')),
            odometro: Number(fd.get('odometro')),
            comprobante: String(fd.get('comprobante') || '') || null,
            estado: 'registrado',
            compradoVsMedido: String(fd.get('compradoVsMedido') || '') || null,
            rendimientoCalculado: null,
            costoAtribuible: Number(fd.get('importe')),
            faltantes: [],
            sede: veh?.sede || '',
            creadoEn: new Date().toISOString(),
            creadoPor: data.rolActual,
          };

          if (!gasto.comprobante) gasto.faltantes.push('comprobante faltante');

          if (gasto.tipo === 'combustible') {
            if (gasto.compradoVsMedido === 'pendiente') {
              gasto.rendimientoCalculado = null;
              gasto.faltantes.push('rendimiento pendiente');
            } else {
              const prev = data.gastos
                .filter((g) => g.vehiculoId === gasto.vehiculoId && g.tipo === 'combustible' && g.odometro < gasto.odometro)
                .sort((a, b) => b.odometro - a.odometro)[0];
              if (prev && gasto.litros) {
                const km = gasto.odometro - prev.odometro;
                gasto.rendimientoCalculado = +((km / gasto.litros).toFixed(2));
              } else {
                gasto.rendimientoCalculado = null;
                gasto.faltantes.push('rendimiento pendiente de cruce con tanqueo anterior');
              }
            }
          }

          const dups = detectarDuplicadosGasto(data, gasto);
          if (dups.length) {
            // Se observa para no contarlo dos veces.
            gasto.estado = 'observado_duplicado';
            gasto.faltantes.push(`posible duplicado de ${dups.map((d) => d.id).join(', ')}`);
            gasto.costoAtribuible = 0;
          }

          data.gastos.unshift(gasto);
          saveStore(data);
          registrarAuditoria({
            entidad: 'gasto',
            entidadId: gasto.id,
            accion: 'registrar',
            porQue: `${gasto.tipo} ${fmtMoney(gasto.importe)}`,
          });
          toast(dups.length ? 'Gasto guardado con alerta de duplicado' : 'Gasto registrado', dups.length ? 'warn' : 'ok');
          close();
          refresh();
        });
      },
    });
  });

  container.querySelectorAll('[data-ver]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const st = loadStore();
      const g = st.gastos.find((x) => x.id === btn.getAttribute('data-ver'));
      openModal({
        title: `Gasto ${g.id}`,
        bodyHtml: `
          <dl class="detail-dl">
            <div><dt>Importe</dt><dd>${fmtMoney(g.importe)}</dd></div>
            <div><dt>Costo atribuible</dt><dd>${fmtMoney(g.costoAtribuible)}</dd></div>
            <div><dt>Comprado/medido</dt><dd>${escapeHtml(g.compradoVsMedido || '—')}</dd></div>
            <div><dt>Rendimiento</dt><dd>${g.rendimientoCalculado ?? 'pendiente'}</dd></div>
            <div><dt>Comprobante</dt><dd>${escapeHtml(g.comprobante || 'faltante')}</dd></div>
            <div><dt>Faltantes</dt><dd>${(g.faltantes || []).map(escapeHtml).join('; ') || 'ninguno'}</dd></div>
          </dl>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>Cerrar</button>`,
      });
    });
  });
}
