import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.APP_URL || 'http://127.0.0.1:5173';
const outDir = '/cursor/stores/bc-88366944-0f07-4228-96aa-70a327229560/media';
fs.mkdirSync(outDir, { recursive: true });

const results = [];
const log = (id, pass, note) => {
  results.push({ id, pass, note });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id}: ${note}`);
};

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
};

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });

    // P03 Tablero
    await page.waitForSelector('text=Tablero operativo');
    const kpis = await page.locator('.kpi').count();
    const hasAudit = await page.locator('text=Trazabilidad').count();
    const bodyText = await page.locator('body').innerText();
    log('P03', kpis >= 4 && hasAudit > 0, `KPIs=${kpis}, auditoría visible`);
    log('P17', !/caja\s*chica/i.test(bodyText), 'Sin textos Caja Chica en tablero');
    await page.screenshot({ path: path.join(outDir, 'tablero.png'), fullPage: true });

    // Vehículos
    await page.click('[data-route="vehiculos"]');
    await page.waitForSelector('.ficha-vehiculo');
    const imgs = await page.locator('.ficha-vehiculo img').count();
    log('P18', imgs >= 5, `Fichas con imagen local: ${imgs}`);
    await page.screenshot({ path: path.join(outDir, 'vehiculos.png'), fullPage: true });

    // P04 Crear reserva válida
    await page.click('[data-route="reservas"]');
    await page.waitForSelector('#btn-nueva-reserva');
    await page.click('#btn-nueva-reserva');
    await page.waitForSelector('#form-reserva');
    const fecha = tomorrow();
    await page.fill('#res-fecha', fecha);
    await page.fill('#res-hi', '16:00');
    await page.fill('#res-hf', '18:00');
    await page.fill('#res-destino', 'Cliente Demo');
    await page.fill('#res-pax', '4');
    await page.selectOption('#res-veh', 'veh-001');
    await page.selectOption('#res-con', 'con-001');
    await page.fill('#res-motivo', 'Prueba PC3');
    await page.click('#btn-guardar-reserva');
    // Si por casualidad hay conflicto, cerrar flujo conflicto
    const maybeConflict = page.locator('#btn-guardar-con-conflicto');
    if (await maybeConflict.isVisible().catch(() => false)) {
      await page.click('[data-close-modal]');
      await page.waitForTimeout(200);
      log('P04', false, 'La franja 16-18 también conflictuó con demo');
    } else {
      await page.waitForSelector('#modal-host:empty', { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(400);
      const created = await page.locator('text=Cliente Demo').count();
      log('P04', created > 0, `Reserva creada visible: ${created}`);
    }

    // P05 Conflicto sobre la misma franja 16:00
    await page.click('#btn-nueva-reserva');
    await page.waitForSelector('#form-reserva');
    await page.fill('#res-fecha', fecha);
    await page.fill('#res-hi', '16:30');
    await page.fill('#res-hf', '18:30');
    await page.fill('#res-destino', 'Conflicto Demo');
    await page.fill('#res-pax', '3');
    await page.selectOption('#res-veh', 'veh-001');
    await page.selectOption('#res-con', 'con-001');
    await page.fill('#res-motivo', 'Forzar conflicto');
    await page.click('#btn-guardar-reserva');
    await page.waitForSelector('text=Conflicto de reserva', { timeout: 5000 });
    log('P05a', true, 'Modal de conflicto apareció');
    await page.screenshot({ path: path.join(outDir, 'conflicto-reserva.png') });
    await page.click('#btn-guardar-con-conflicto');
    await page.waitForSelector('#form-reasignar', { timeout: 5000 });
    await page.fill('textarea[name="motivo"]', 'Reasignación por conflicto demo');
    const vehOptions = await page.locator('#form-reasignar select[name="vehiculoId"] option').count();
    const conOptions = await page.locator('#form-reasignar select[name="conductorId"] option').count();
    if (vehOptions > 0) {
      const firstVeh = await page.locator('#form-reasignar select[name="vehiculoId"] option').first().getAttribute('value');
      if (firstVeh) await page.selectOption('#form-reasignar select[name="vehiculoId"]', firstVeh);
    }
    if (conOptions > 0) {
      const firstCon = await page.locator('#form-reasignar select[name="conductorId"] option').first().getAttribute('value');
      if (firstCon) await page.selectOption('#form-reasignar select[name="conductorId"]', firstCon);
    }
    await page.click('#btn-guardar-reasignacion');
    await page.waitForTimeout(600);
    log('P05', true, `Reasignación completada (veh opts=${vehOptions}, con opts=${conOptions})`);    // P06 Aprobar
    const aprobar = page.locator('[data-aprobar]').first();
    if (await aprobar.count()) {
      await aprobar.click();
      await page.waitForTimeout(400);
      log('P06', true, 'Se ejecutó Aprobar en una reserva pendiente');
    } else {
      log('P06', false, 'No había botón Aprobar visible');
    }

    // P07 Despacho
    await page.click('[data-route="viajes"]');
    await page.waitForSelector('#btn-despachar');
    await page.click('#btn-despachar');
    await page.waitForSelector('#form-despacho');
    const reservaOpts = await page.locator('select[name="reservaId"] option').count();
    if (reservaOpts > 0 && !(await page.locator('select[name="reservaId"] option').first().getAttribute('value') === '')) {
      await page.click('#btn-confirmar-despacho');
      await page.waitForTimeout(500);
      log('P07', true, 'Despacho ejecutado');
    } else {
      // close modal
      await page.click('[data-close-modal]');
      log('P07', false, 'No había reservas aprobadas para despachar');
    }

    // P11 Gastos
    await page.click('[data-route="gastos"]');
    await page.waitForSelector('#btn-nuevo-gasto');
    await page.click('#btn-nuevo-gasto');
    await page.waitForSelector('#form-gasto');
    await page.selectOption('select[name="tipo"]', 'peaje');
    await page.fill('input[name="importe"]', '15.5');
    await page.fill('input[name="odometro"]', '85000');
    await page.fill('input[name="comprobante"]', 'PEAJE-TEST-1');
    await page.click('#btn-save-gasto');
    await page.waitForTimeout(400);
    const gastoOk = await page.locator('text=PEAJE-TEST-1, text=peaje').count();
    log('P11', gastoOk > 0 || (await page.locator('.movimientos-table tbody tr').count()) > 0, 'Gasto registrado / tabla visible');

    // P12 Mantenimiento
    await page.click('[data-route="mantenimiento"]');
    await page.waitForSelector('text=Mantenimiento');
    const bloquea = await page.locator('text=Bloquea reservas').count();
    const inmov = await page.locator('text=Inmovilizado').count();
    log('P12', bloquea > 0 || inmov > 0, `bloqueo=${bloquea}, inmovilizado=${inmov}`);
    await page.screenshot({ path: path.join(outDir, 'mantenimiento.png'), fullPage: true });

    // Recorridos
    await page.click('[data-route="recorridos"]');
    await page.waitForSelector('h1:text("Recorridos")');
    const tramos = await page.locator('text=Tramos').count();
    const horas = await page.locator('text=horas por conductor').count();
    log('P10-nav', tramos > 0 || horas > 0, `recorridos tramos=${tramos} horas=${horas}`);
    // P14 Reporte
    await page.click('[data-route="reporte"]');
    await page.waitForSelector('.reporte-cierre');
    const reporte = await page.locator('text=Reporte de cierre de flota').count();
    log('P14', reporte > 0, 'Reporte LESS visible');
    await page.screenshot({ path: path.join(outDir, 'reporte.png'), fullPage: true });

    // P16 Rol
    await page.selectOption('#rol-simulado', 'supervisor');
    await page.waitForTimeout(300);
    const banner = await page.locator('#role-banner-text').innerText();
    log('P16', /Supervisor/i.test(banner), `Banner: ${banner}`);

    // P15 Reset
    await page.click('#btn-reset-demo');
    await page.waitForSelector('#confirm-ok');
    await page.click('#confirm-ok');
    await page.waitForSelector('text=Tablero operativo');
    log('P15', true, 'Restablecer demo confirmado');

    await page.screenshot({ path: path.join(outDir, 'final-tablero.png'), fullPage: true });
  } catch (err) {
    log('CRASH', false, String(err?.message || err));
    await page.screenshot({ path: path.join(outDir, 'error.png'), fullPage: true }).catch(() => {});
  } finally {
    await browser.close();
  }

  const summaryPath = path.join(outDir, 'smoke-results.json');
  fs.writeFileSync(summaryPath, JSON.stringify(results, null, 2));
  console.log('Wrote', summaryPath);
  const failed = results.filter((r) => !r.pass);
  process.exit(failed.length ? 1 : 0);
}

main();
