/*
 * Motor de sonido de la caja musical.
 *  - Modo «sintetizada»: un peine de láminas metálicas simulado con Web Audio
 *    (parciales inarmónicos + pulsación + resonancia de caja + reverberación).
 *  - Modo «archivo»: reproduce una grabación en bucle exacto (sin cortes).
 *    Al acabarse la cuerda la grabación se trocea en cada nota y los trozos
 *    se van espaciando: las notas llegan más tarde pero conservan su tono,
 *    igual que en una caja de verdad.
 * El tempo depende de la «velocidad» que manda la simulación del resorte.
 */
import { parsearMelodia } from './melodia.js';

const LOOKAHEAD = 0.18;           // s de notas programadas por adelantado

export class CajaMusical {
  constructor(definicionMelodia) {
    this.ctx = null;
    this.modo = 'sintetizada';
    this.silencio = false;
    this.volumen = 0.8;
    this.sonando = false;
    this.buffer = null;           // grabación decodificada
    this.cortes = [];             // inicio de cada nota en la grabación (s)
    this.setMelodia(definicionMelodia);
  }

  get archivoListo() { return !!this.buffer; }

  /** Debe llamarse dentro de un gesto del usuario (clic, toque, tecla). */
  iniciar() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      // iPhone: sin esto, el interruptor de silencio apaga el sonido web (Safari 17+)
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* sin soporte */ }
      this.ctx = new AC({ latencyHint: 'interactive' });
      this._construirGrafo();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMelodia(def) {
    const { eventos, duracion, bpm } = parsearMelodia(def);
    this.eventos = eventos;
    this.duracion = duracion;
    this.bpm = bpm;
    this.idx = 0;
    this.pulsoAncla = 0;
    this.tiempoAncla = 0;
  }

  setModo(modo) {
    if (modo === 'archivo' && !this.buffer) return;
    if (this.modo === modo) return;
    this._detenerArchivo();
    this.modo = modo;
    this.sonando = false;
  }

  /**
   * Carga una grabación para el modo archivo.
   * @param {ArrayBuffer|null} datos
   * @returns {Promise<boolean>}
   */
  async setArchivo(datos) {
    this._detenerArchivo();
    if (!datos) {
      this.buffer = null;
      this.cortes = [];
      if (this.modo === 'archivo') this.modo = 'sintetizada';
      return false;
    }
    try {
      // se decodifica en un contexto aparte: no hace falta gesto del usuario
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const dec = new OAC(2, 44100, 44100);
      const buffer = await new Promise((ok, mal) => {
        const p = dec.decodeAudioData(datos, ok, mal);
        if (p && p.then) p.then(ok, mal);
      });
      this.buffer = buffer;
      this.cortes = detectarAtaques(buffer);
      this.archivo = { indice: 0, tSig: 0, fuente: null, inicioBucle: 0 };
      return true;
    } catch {
      return false;
    }
  }

  setSilencio(s) {
    this.silencio = s;
    this._aplicarVolumen();
  }

  setVolumen(v) {
    this.volumen = v;
    this._aplicarVolumen();
  }

  _aplicarVolumen() {
    const v = this.silencio ? 0 : this.volumen;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  // ------------------------------------------------------------------
  //  Grafo de audio
  // ------------------------------------------------------------------
  _construirGrafo() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.silencio ? 0 : this.volumen;

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    this.master.connect(comp).connect(c.destination);

    const reverb = c.createConvolver();
    reverb.buffer = this._respuestaImpulso(1.9);
    reverb.connect(this.master);

    // Bus de las láminas sintetizadas → «cuerpo» de la caja (zinc + base hueca)
    this.bus = c.createGain();
    this.bus.gain.value = 0.9;
    const pasoAlto = c.createBiquadFilter();
    pasoAlto.type = 'highpass';
    pasoAlto.frequency.value = 110;
    const cuerpo = c.createBiquadFilter();
    cuerpo.type = 'peaking';
    cuerpo.frequency.value = 1350;
    cuerpo.Q.value = 0.8;
    cuerpo.gain.value = 4;
    const brillo = c.createBiquadFilter();
    brillo.type = 'highshelf';
    brillo.frequency.value = 6500;
    brillo.gain.value = -5;
    this.bus.connect(pasoAlto).connect(cuerpo).connect(brillo);
    const seco = c.createGain();
    seco.gain.value = 0.85;
    brillo.connect(seco).connect(this.master);
    const humedo = c.createGain();
    humedo.gain.value = 0.32;
    brillo.connect(humedo).connect(reverb);

    // Bus de la grabación: casi seca (ya trae su sala), algo de eco para los finales
    this.busArchivo = c.createGain();
    this.busArchivo.gain.value = 1;
    this.busArchivo.connect(this.master);
    const ecoArchivo = c.createGain();
    ecoArchivo.gain.value = 0.1;
    this.busArchivo.connect(ecoArchivo).connect(reverb);

    // Ruido corto para el «pellizco» de cada púa y los clics del trinquete
    const n = Math.floor(c.sampleRate * 0.03);
    this.ruido = c.createBuffer(1, n, c.sampleRate);
    const d = this.ruido.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);

    // Zumbido muy suave del regulador (el «ventilador» del mecanismo)
    const largo = c.sampleRate * 2;
    const bufMec = c.createBuffer(1, largo, c.sampleRate);
    const m = bufMec.getChannelData(0);
    for (let i = 0; i < largo; i++) m[i] = Math.random() * 2 - 1;
    this.mecanismo = c.createBufferSource();
    this.mecanismo.buffer = bufMec;
    this.mecanismo.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 0.9;
    this.mecGain = c.createGain();
    this.mecGain.gain.value = 0;
    this.mecanismo.connect(bp).connect(this.mecGain).connect(this.master);
    this.mecanismo.start();
  }

  _respuestaImpulso(seg) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seg);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / c.sampleRate;
        const temprana = t < 0.03 ? (Math.random() * 2 - 1) * 0.6 * (1 - t / 0.03) : 0;
        d[i] = temprana + (Math.random() * 2 - 1) * Math.exp(-t * 3.4) * 0.5;
      }
    }
    return buf;
  }

  // ------------------------------------------------------------------
  //  Sonidos sueltos
  // ------------------------------------------------------------------
  /** Una púa del peine metálico. */
  tocarNota(t, midi, vel = 1) {
    const c = this.ctx;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const dec = Math.min(3.2, Math.max(0.55, 2.9 - (midi - 52) * 0.055));
    const parciales = [
      [1, 1, 1], [2.0, 0.26, 0.55], [3.0, 0.07, 0.32],
      [5.4, 0.08, 0.14], [8.93, 0.035, 0.07]
    ];
    const base = 0.16 * vel;
    for (const [r, a, fr] of parciales) {
      const frec = f * r;
      if (frec > 15000) continue;
      const o = c.createOscillator();
      o.frequency.value = frec * (1 + (Math.random() - 0.5) * 0.002);
      const g = c.createGain();
      const amp = base * a;
      const fin = t + dec * fr;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.0015);
      g.gain.exponentialRampToValueAtTime(Math.max(amp * 0.0006, 1e-6), fin);
      o.connect(g).connect(this.bus);
      o.start(t);
      o.stop(fin + 0.05);
    }
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(12000, f * 4);
    bp.Q.value = 3;
    const g = c.createGain();
    g.gain.value = 0.05 * vel;
    s.connect(bp).connect(g).connect(this.bus);
    s.start(t);
  }

  /** Clic del trinquete al dar cuerda. */
  clic(intensidad = 1) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + 0.001;
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    s.playbackRate.value = 1.6;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.32 * intensidad, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    s.connect(hp).connect(g).connect(this.master);
    s.start(t);

    const o = c.createOscillator();
    o.frequency.value = 3100 + Math.random() * 300;
    const go = c.createGain();
    go.gain.setValueAtTime(0.045 * intensidad, t);
    go.gain.exponentialRampToValueAtTime(0.0005, t + 0.035);
    o.connect(go).connect(this.master);
    o.start(t);
    o.stop(t + 0.05);
  }

  /** Golpe seco cuando la cuerda está al máximo. */
  tope() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + 0.001;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.2);
    this.clic(1.3);
  }

  // ------------------------------------------------------------------
  //  Secuenciador: se llama en cada fotograma
  // ------------------------------------------------------------------
  /** @param {number} velocidad 0 = parada, 1 = tempo normal */
  actualizar(velocidad) {
    if (!this.ctx) return;
    const ahora = this.ctx.currentTime;
    const activa = velocidad > 0.001;
    const enArchivo = this.modo === 'archivo' && this.buffer;

    // zumbido del mecanismo (la grabación ya trae el suyo)
    this.mecGain.gain.setTargetAtTime(activa && !enArchivo ? 0.0045 * velocidad : 0, ahora, 0.08);

    if (enArchivo) { this._actualizarArchivo(velocidad, activa, ahora); return; }

    if (!activa) { this.sonando = false; return; }
    if (!this.sonando) {
      this.sonando = true;
      this.tiempoAncla = ahora + 0.03;
    }

    const segPorPulso = 60 / this.bpm / velocidad;
    const horizonte = ahora + LOOKAHEAD;
    const n = this.eventos.length;
    for (let guarda = 0; guarda < 64 && n; guarda++) {
      const ev = this.eventos[this.idx];
      let dp = ev.pulso - this.pulsoAncla;
      if (dp < 0) dp += this.duracion;      // vuelta al inicio de la melodía
      const t = this.tiempoAncla + dp * segPorPulso;
      if (t > horizonte) break;
      this.tocarNota(Math.max(t, ahora), ev.midi, ev.vel);
      this.pulsoAncla = ev.pulso;
      this.tiempoAncla = t;
      this.idx = (this.idx + 1) % n;
    }
  }

  // ------------------------------------------------------------------
  //  Grabación: bucle exacto a velocidad normal, trozos espaciados al frenar
  // ------------------------------------------------------------------
  _actualizarArchivo(vel, activa, ahora) {
    const A = this.archivo;
    const dur = this.buffer.duration;
    const cortes = this.cortes;

    if (!activa) {
      // la última nota sigue sonando; el bucle se para en el siguiente ataque
      if (A.fuente) {
        const pos = this._posicionBucle(ahora);
        const k = this._siguienteCorte(pos + 0.02);
        const fin = ahora + this._distancia(pos, cortes[k]);
        A.fuente.stop(fin);
        A.indice = k;
        A.fuente = null;
      }
      this.sonando = false;
      return;
    }

    if (!this.sonando) {
      this.sonando = true;
      A.tSig = ahora + 0.03;
      if (vel >= 0.999) this._iniciarBucle(A.tSig, cortes[A.indice]);
    }

    if (vel >= 0.999) {
      if (!A.fuente) {
        // venía frenando y volvió a tener cuerda: el bucle sigue en el próximo trozo
        if (A.tSig < ahora + LOOKAHEAD) this._iniciarBucle(Math.max(A.tSig, ahora + 0.01), cortes[A.indice]);
      }
      return;
    }

    // frenando: pasar del bucle continuo a trozos en el próximo ataque
    if (A.fuente) {
      const pos = this._posicionBucle(ahora);
      const k = this._siguienteCorte(pos + 0.03);
      A.tSig = ahora + this._distancia(pos, cortes[k]);
      A.fuente.stop(A.tSig);
      A.fuente = null;
      A.indice = k;
    }
    for (let guarda = 0; guarda < 16 && A.tSig < ahora + LOOKAHEAD; guarda++) {
      const k = A.indice;
      const ini = cortes[k];
      const fin = k + 1 < cortes.length ? cortes[k + 1] : dur;
      const largo = fin - ini;
      const intervalo = largo / vel;
      this._tocarTrozo(Math.max(A.tSig, ahora), ini, largo, intervalo > largo + 0.003);
      A.tSig += intervalo;
      A.indice = (k + 1) % cortes.length;
    }
  }

  _iniciarBucle(t, desde) {
    const A = this.archivo;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer;
    s.loop = true;
    s.connect(this.busArchivo);
    s.start(t, desde);
    A.fuente = s;
    A.inicioBucle = t - desde;   // instante en el que el bucle estaría en 0
  }

  _posicionBucle(ahora) {
    const dur = this.buffer.duration;
    return (((ahora - this.archivo.inicioBucle) % dur) + dur) % dur;
  }

  _siguienteCorte(pos) {
    const c = this.cortes;
    const dur = this.buffer.duration;
    const p = pos % dur;
    for (let k = 0; k < c.length; k++) if (c[k] >= p) return k;
    return 0;
  }

  _distancia(desde, hasta) {
    const dur = this.buffer.duration;
    return ((hasta - desde) % dur + dur) % dur;
  }

  _tocarTrozo(t, ini, largo, conHueco) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.buffer;
    const g = c.createGain();
    if (conHueco) {
      // pequeños fundidos para que el corte no haga clic
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.004);
      g.gain.setValueAtTime(1, t + Math.max(0.005, largo - 0.015));
      g.gain.linearRampToValueAtTime(0, t + largo);
    }
    s.connect(g).connect(this.busArchivo);
    s.start(t, ini, largo + 0.002);
  }

  _detenerArchivo() {
    if (this.archivo?.fuente) {
      try { this.archivo.fuente.stop(); } catch { /* ya parado */ }
      this.archivo.fuente = null;
    }
    this.sonando = false;
  }
}

/**
 * Detecta el comienzo de cada nota (pulsación de una púa) en una grabación.
 * Devuelve los tiempos de corte (s), empezando siempre en 0.
 */
export function detectarAtaques(buffer) {
  const sr = buffer.sampleRate;
  const n = buffer.length;
  const canales = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) canales.push(buffer.getChannelData(ch));
  const salto = Math.round(sr * 0.005);
  const ventana = Math.round(sr * 0.01);
  const energia = [];
  for (let i = 1; i + ventana < n; i += salto) {
    let s = 0;
    for (let k = i; k < i + ventana; k++) {
      let a = 0, b = 0;
      for (const d of canales) { a += d[k]; b += d[k - 1]; }
      const dif = a - b;                 // la derivada realza los ataques agudos
      s += dif * dif;
    }
    energia.push(Math.log(s + 1e-10));
  }
  const ataques = [0];
  let ultimo = -1;
  for (let i = 6; i < energia.length - 4; i++) {
    let minimo = Infinity;
    for (let k = i - 6; k < i; k++) minimo = Math.min(minimo, energia[k]);
    const subida = energia[i] - minimo;
    if (subida < 1.6) continue;
    let pico = true;
    for (let k = i - 3; k <= i + 3; k++) if (energia[k] > energia[i]) { pico = false; break; }
    if (!pico) continue;
    const t = Math.max(0, (i * salto) / sr - 0.012);
    if (t - ultimo < 0.09 || t < 0.05 || t > buffer.duration - 0.05) continue;
    ataques.push(t);
    ultimo = t;
  }
  return ataques;
}
