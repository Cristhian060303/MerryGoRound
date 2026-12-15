/*
 * Interfaz: llave de cuerda (arrastrar en círculo o mantener pulsado),
 * botones, panel de ajustes, arrastrar-y-soltar audio y atajos de teclado.
 */
const $ = (id) => document.getElementById(id);

export function crearInterfaz(cb) {
  const llave = $('llave');
  const mariposa = $('mariposa');
  const anillo = $('anillo');
  const estado = $('estado');
  const estadoTexto = $('estadoTexto');
  const toastEl = $('toast');
  const panel = $('panelAjustes');
  const btnAjustes = $('btnAjustes');
  const btnVoltear = $('btnVoltear');
  const btnSonido = $('btnSonido');
  const ayuda = $('ayuda');

  const CIRC = 2 * Math.PI * 54;
  anillo.style.strokeDasharray = `${CIRC}`;
  anillo.style.strokeDashoffset = `${CIRC}`;

  // ---------------- llave ----------------
  let activo = false, ultimo = 0, movido = false, auto = false, autoTecla = false;
  let temporizador = null, ultimoAviso = 0;

  const angulo = (e) => {
    const r = llave.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
  };

  function contrario() {
    const ahora = performance.now();
    if (ahora - ultimoAviso < 2500) return;
    ultimoAviso = ahora;
    toast('Gira la llave en sentido horario ↻ — al revés puede dañar la caja');
    llave.classList.remove('rechazo');
    void llave.offsetWidth;
    llave.classList.add('rechazo');
  }

  llave.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    llave.setPointerCapture(e.pointerId);
    cb.alInteractuar();
    activo = true;
    movido = false;
    ultimo = angulo(e);
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { if (activo && !movido) auto = true; }, 260);
  });
  llave.addEventListener('pointermove', (e) => {
    if (!activo) return;
    const a = angulo(e);
    let d = a - ultimo;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    ultimo = a;
    if (Math.abs(d) > 0.015) { movido = true; auto = false; }
    if (d > 0) cb.alGirar(d);           // en pantalla, ángulo creciente = horario
    else if (d < -0.04) contrario();
  });
  const soltar = () => { activo = false; auto = false; clearTimeout(temporizador); };
  llave.addEventListener('pointerup', soltar);
  llave.addEventListener('pointercancel', soltar);
  llave.addEventListener('lostpointercapture', soltar);

  llave.addEventListener('keydown', (e) => {
    if (['ArrowRight', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      cb.alInteractuar();
      cb.alGirar(Math.PI / 6);
    } else if (['ArrowLeft', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      contrario();
    }
  });
  llave.addEventListener('wheel', (e) => {
    e.preventDefault();
    cb.alInteractuar();
    if (e.deltaY > 0) cb.alGirar(Math.min(0.8, e.deltaY * 0.004));
    else contrario();
  }, { passive: false });

  // ---------------- botones ----------------
  $('btnAgitar').addEventListener('click', () => { cb.alInteractuar(); cb.alAgitar(); });
  btnVoltear.addEventListener('click', () => { cb.alInteractuar(); cb.alVoltear(); });
  btnSonido.addEventListener('click', () => { cb.alInteractuar(); cb.alSonido(); });

  // zoom: un toque = un paso; mantener pulsado = zoom continuo
  const btnAcercar = $('btnAcercar'), btnAlejar = $('btnAlejar');
  for (const [btn, dir] of [[btnAcercar, 1], [btnAlejar, -1]]) {
    let repetir = null;
    const parar = () => { clearInterval(repetir); repetir = null; };
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || btn.disabled) return;
      e.preventDefault();
      cb.alZoom(dir);
      parar();
      repetir = setInterval(() => (btn.disabled ? parar() : cb.alZoom(dir * 0.5)), 160);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, parar);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); cb.alZoom(dir); }
    });
  }

  const abrirPanel = (abrir) => {
    panel.hidden = !abrir;
    btnAjustes.setAttribute('aria-expanded', String(abrir));
    btnAjustes.classList.toggle('activo', abrir);
  };
  btnAjustes.addEventListener('click', () => abrirPanel(panel.hidden));
  $('btnCerrarAjustes').addEventListener('click', () => abrirPanel(false));

  document.querySelectorAll('input[name="modo"]').forEach((r) =>
    r.addEventListener('change', () => { cb.alInteractuar(); cb.alModo(r.value); }));
  $('inputAudio').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) { cb.alInteractuar(); cb.alArchivo(f); }
    e.target.value = '';
  });
  $('btnQuitarAudio').addEventListener('click', () => cb.alQuitarArchivo());
  $('volumen').addEventListener('input', (e) => cb.alVolumen(parseFloat(e.target.value)));
  for (const id of ['optGirar', 'optNieveExterior', 'optBrillo']) {
    $(id).addEventListener('change', (e) => cb.alOpcion(id, e.target.checked));
  }

  // ---------------- arrastrar y soltar audio ----------------
  const soltarEl = $('soltar');
  const tieneArchivos = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => { if (tieneArchivos(e)) { e.preventDefault(); soltarEl.hidden = false; } });
  window.addEventListener('dragover', (e) => { if (tieneArchivos(e)) e.preventDefault(); });
  soltarEl.addEventListener('dragleave', (e) => { if (e.target === soltarEl) soltarEl.hidden = true; });
  window.addEventListener('drop', (e) => {
    if (!tieneArchivos(e)) return;
    e.preventDefault();
    soltarEl.hidden = true;
    const f = e.dataTransfer.files?.[0];
    if (f) { cb.alInteractuar(); cb.alArchivo(f); }
  });

  // ---------------- teclado ----------------
  const escribiendo = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '') && e.target.type !== 'checkbox' && e.target.type !== 'radio';
  window.addEventListener('keydown', (e) => {
    if (escribiendo(e) || e.target === llave || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); cb.alInteractuar(); if (!e.repeat) cb.alAgitar(); }
    else if (k === 'v' && !e.repeat) { cb.alInteractuar(); cb.alVoltear(); }
    else if (k === 'm' && !e.repeat) { cb.alInteractuar(); cb.alSonido(); }
    else if (k === 'c') { cb.alInteractuar(); autoTecla = true; }
    else if (k === '+' || k === '=') cb.alZoom(1);
    else if (k === '-' || k === '_') cb.alZoom(-1);
    else if (k === 'escape') abrirPanel(false);
  });
  window.addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'c') autoTecla = false; });
  window.addEventListener('blur', () => { autoTecla = false; soltar(); });

  // ---------------- API ----------------
  let toastT = null;
  function toast(msg, ms = 2800) {
    toastEl.textContent = msg;
    toastEl.classList.add('visible');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('visible'), ms);
  }

  let ayudaOculta = false;
  let ultimoEstado = '';

  return {
    toast,

    /** Atenúa el botón de zoom que ya llegó a su límite. */
    setZoom(puedeAcercar, puedeAlejar) {
      if (btnAcercar.disabled === puedeAcercar) btnAcercar.disabled = !puedeAcercar;
      if (btnAlejar.disabled === puedeAlejar) btnAlejar.disabled = !puedeAlejar;
    },

    /** Llamar en cada fotograma. */
    actualizar(dt) {
      if (auto || autoTecla) cb.alGirar(dt * Math.PI * 2 / 0.75);
    },

    setLlave(anguloRad, cuerda) {
      mariposa.setAttribute('transform', `rotate(${(anguloRad * 180 / Math.PI).toFixed(1)} 60 60)`);
      anillo.style.strokeDashoffset = `${CIRC * (1 - cuerda)}`;
      llave.classList.toggle('lleno', cuerda >= 0.999);
      llave.setAttribute('aria-valuenow', String(Math.round(cuerda * 100)));
    },

    setEstado(texto, sonando) {
      if (texto !== ultimoEstado) { estadoTexto.textContent = texto; ultimoEstado = texto; }
      estado.classList.toggle('sonando', sonando);
    },

    setInfoAudio({ texto, hayArchivo, modo, puedeQuitar }) {
      $('infoAudio').textContent = texto;
      $('modoArchivo').disabled = !hayArchivo;
      $('btnQuitarAudio').hidden = !puedeQuitar;
      document.querySelector(`input[name="modo"][value="${modo}"]`).checked = true;
    },

    setVolteado(v) {
      btnVoltear.querySelector('span').textContent = v ? 'Volver' : 'Ver la llave';
      btnVoltear.classList.toggle('activo', v);
    },

    setSilencio(s) { btnSonido.setAttribute('aria-pressed', String(s)); },

    ocultarAyuda() {
      if (ayudaOculta) return;
      ayudaOculta = true;
      setTimeout(() => ayuda.classList.add('oculta'), 9000);
    },

    ocultarCarga() {
      const c = $('cargando');
      c.classList.add('listo');
      setTimeout(() => c.remove(), 1200);
    }
  };
}
