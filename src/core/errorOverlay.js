// Permanent on-screen red diagnostic error overlay + global trap

class ErrorOverlay {
  constructor() {
    this.errors = [];
    this.el = null;
    this.listEl = null;
    this.mounted = false;
  }

  mount() {
    if (this.mounted) return;
    this.mounted = true;

    const el = document.createElement('div');
    el.id = 'diagnostic-error-overlay';
    el.className = 'diag-overlay hidden';
    el.innerHTML = `
      <div class="diag-header">
        <span>DIAGNOSTIC ERROR LOG</span>
        <button id="diag-dismiss" type="button">HIDE</button>
      </div>
      <div id="diag-list" class="diag-list"></div>
    `;
    document.body.appendChild(el);
    this.el = el;
    this.listEl = el.querySelector('#diag-list');
    el.querySelector('#diag-dismiss').addEventListener('click', () => {
      el.classList.add('hidden');
    });

    window.addEventListener('error', (ev) => {
      this.report('RUNTIME', ev.message || String(ev.error || 'Unknown error'), ev.filename ? `${ev.filename}:${ev.lineno}` : '');
    });
    window.addEventListener('unhandledrejection', (ev) => {
      const reason = ev.reason;
      this.report('PROMISE', reason?.message || String(reason), reason?.stack?.split('\n')[1] || '');
    });
  }

  report(tag, message, detail = '') {
    const entry = `[${tag}] ${message}${detail ? ' — ' + detail : ''}`;
    this.errors.push(entry);
    console.error(entry);
    if (!this.el) this.mount();
    if (this.listEl) {
      const row = document.createElement('div');
      row.className = 'diag-row';
      row.textContent = entry;
      this.listEl.appendChild(row);
      this.el.classList.remove('hidden');
    }
  }

  getErrors() {
    return [...this.errors];
  }
}

export const errorOverlay = new ErrorOverlay();
