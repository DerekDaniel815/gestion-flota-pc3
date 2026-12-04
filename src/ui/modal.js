export function openModal({ title, bodyHtml, footerHtml = '', size = 'md', onMount }) {
  const host = document.getElementById('modal-host');
  host.innerHTML = `
    <div class="modal fade show d-block app-modal" tabindex="-1" role="dialog" aria-modal="true">
      <div class="modal-dialog modal-${size} modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header">
            <h2 class="modal-title h5">${title}</h2>
            <button type="button" class="btn-close" data-close-modal aria-label="Cerrar"></button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
          ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
        </div>
      </div>
    </div>
    <div class="modal-backdrop fade show"></div>
  `;

  const close = () => {
    host.innerHTML = '';
  };

  host.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', close);
  });
  host.querySelector('.modal-backdrop')?.addEventListener('click', close);

  if (onMount) onMount(host.querySelector('.modal-content'), close);
  return { close, root: host };
}

export function confirmDialog({ title, message, confirmLabel = 'Confirmar' }) {
  return new Promise((resolve) => {
    openModal({
      title,
      bodyHtml: `<p>${message}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-outline-secondary" data-close-modal>Cancelar</button>
        <button type="button" class="btn btn-primary" id="confirm-ok">${confirmLabel}</button>
      `,
      onMount: (root, close) => {
        root.querySelector('#confirm-ok').addEventListener('click', () => {
          close();
          resolve(true);
        });
        root.querySelector('[data-close-modal]').addEventListener('click', () => resolve(false));
      },
    });
  });
}
