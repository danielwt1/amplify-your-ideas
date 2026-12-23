/** A failed renderer must not leave interactive controls pretending it exists. */
export function mountRenderRecovery(host: HTMLElement, retry: () => void, message: string) {
  const panel = document.createElement('div');
  panel.className = 'render-recovery';
  panel.hidden = true;
  const text = document.createElement('p');
  text.setAttribute('role', 'status');
  text.textContent = message;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Reintentar 3D';
  button.onclick = retry;
  panel.append(text, button);
  host.prepend(panel);
  return {
    setFailed(failed: boolean) {
      host.dataset.renderFailed = String(failed);
      panel.hidden = !failed;
    },
  };
}
export const rendererUnavailable = 'No se pudo abrir el visor 3D. Comprueba WebGL y la aceleración gráfica de tu navegador, o prueba otro navegador. Tu obra guardada no cambia al reintentar.';
