/*
 * Snow Globe Music Box «Merry Go Round» — simulación 3D
 * Escena, cámara, física del globo (sacudir / voltear), mecanismo de cuerda,
 * sonido y bucle de animación.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { crearGlobo, ALTURA_TOTAL } from './globo.js';
import { NieveGlobo, NieveAmbiente } from './nieve.js';
import { CajaMusical } from './cajaMusical.js';
import { MELODIA } from './melodia.js';
import { crearInterfaz } from './interfaz.js';
import * as almacen from './almacen.js';
import { texturaFondo, texturaPizarra } from './texturas.js';

// ---------------- shaders a prueba de NaN ----------------
// normalize(vec3(0)) da NaN: un solo píxel NaN sale negro, y el bloom lo
// convierte en un bloque negro escalonado. Pasa con el relieve (bumpMap) en
// píxeles sin derivada y con normales que se anulan al interpolar.
{
  const SC = THREE.ShaderChunk;
  const bump = SC.bumpmap_pars_fragment
    .replace('vec3 perturbNormalArb(',
      'vec3 normalizarSeguro( vec3 v ) { float l = length( v ); return l > 1e-12 ? v / l : vec3( 0.0 ); }\n\tvec3 perturbNormalArb(')
    .replace('vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );', 'vec3 vSigmaX = normalizarSeguro( dFdx( surf_pos.xyz ) );')
    .replace('vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );', 'vec3 vSigmaY = normalizarSeguro( dFdy( surf_pos.xyz ) );')
    .replace('return normalize( abs( fDet ) * surf_norm - vGrad );',
      'vec3 nB = abs( fDet ) * surf_norm - vGrad;\n\t\treturn dot( nB, nB ) > 1e-12 ? normalize( nB ) : surf_norm;');
  const normal = SC.normal_fragment_begin.replace('vec3 normal = normalize( vNormal );',
    'vec3 normal = dot( vNormal, vNormal ) > 1e-12 ? normalize( vNormal ) : vec3( 0.0, 0.0, 1.0 );');
  if (bump.split('normalizarSeguro').length === 4 && bump.includes('nB = ')) SC.bumpmap_pars_fragment = bump;
  else console.warn('No se pudo proteger bumpmap_pars_fragment (¿cambió la versión de three?)');
  if (normal !== SC.normal_fragment_begin) SC.normal_fragment_begin = normal;
  else console.warn('No se pudo proteger normal_fragment_begin');
}

// ---------------- mecanismo ----------------
const VUELTAS_MAX = 8;           // vueltas de llave hasta el tope
const SEGUNDOS_CUERDA = 115;      // duración con la cuerda completa
const UMBRAL_FRENADO = 0.045;     // fracción de cuerda en la que empieza a frenar
const PASO_CLIC = Math.PI / 8;    // un clic del trinquete cada 1/16 de vuelta

const PIVOTE_Y = ALTURA_TOTAL / 2;
const OBJETIVO_CAM = new THREE.Vector3(0, PIVOTE_Y - 1.2, 0);

const cargandoTxt = document.querySelector('#cargando p');
window.addEventListener('error', (e) => {
  if (cargandoTxt) cargandoTxt.textContent = 'Error al iniciar: ' + (e.message || e.error);
});

async function esperarFuentes() {
  if (!document.fonts) return;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('500 64px "Cinzel"'),
        document.fonts.load('500 20px "Cormorant Garamond"')
      ]),
      new Promise((r) => setTimeout(r, 2500))
    ]);
  } catch { /* sin fuentes web: se usa la serif del sistema */ }
}
await esperarFuentes();

// =====================================================================
//  Render, escena y cámara
// =====================================================================
const contenedor = document.getElementById('lienzo');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  cargandoTxt.textContent = 'Tu navegador no tiene WebGL disponible.';
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
contenedor.appendChild(renderer.domElement);

const escena = new THREE.Scene();
escena.background = texturaFondo();
escena.fog = new THREE.Fog(0x0d0f15, 70, 170);
const pmrem = new THREE.PMREMGenerator(renderer);

/** Entorno de estudio fotográfico: sala gris con paneles de luz alargados. */
function crearEntornoEstudio() {
  const s = new THREE.Scene();
  const sala = new THREE.Mesh(
    new THREE.BoxGeometry(40, 30, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.2, 0.21, 0.24), side: THREE.BackSide }));
  sala.position.y = 6;
  s.add(sala);
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.05, 0.05, 0.06) }));
  suelo.rotation.x = -Math.PI / 2;
  suelo.position.y = -8.9;
  s.add(suelo);
  const panel = (w, h, intensidad, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(intensidad), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(3.2, 16, 5.5, -13, 3, 9);     // tira vertical izquierda
  panel(2.4, 16, 3.2, 14, 2, 5);      // tira vertical derecha
  panel(14, 7, 2.6, 0, 14, 2);        // cenital
  panel(10, 3, 1.4, 2, 1, -17);       // contraluz
  panel(18, 5, 0.9, 0, -3, 18);       // relleno frontal bajo
  const tex = pmrem.fromScene(s, 0.035).texture;
  s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}
escena.environment = crearEntornoEstudio();
escena.environmentIntensity = 0.85;

const camara = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.5, 500);
const controles = new OrbitControls(camara, renderer.domElement);
controles.target.copy(OBJETIVO_CAM);
controles.enableDamping = true;
controles.dampingFactor = 0.07;
controles.enablePan = false;
controles.minPolarAngle = 0.12;
controles.maxPolarAngle = Math.PI * 0.53;
controles.autoRotate = true;
controles.autoRotateSpeed = 0.45;

function distanciaEncuadre() {
  const vfov = THREE.MathUtils.degToRad(camara.fov);
  const aspecto = innerWidth / innerHeight;
  const alto = 19, ancho = 14;       // cm visibles con margen para la interfaz
  return Math.max((alto / 2) / Math.tan(vfov / 2), (ancho / 2) / (Math.tan(vfov / 2) * aspecto));
}
{
  const d = distanciaEncuadre();
  camara.position.copy(OBJETIVO_CAM).add(new THREE.Vector3(0.3, 0.26, 1).normalize().multiplyScalar(d));
  controles.minDistance = d * 0.55;
  controles.maxDistance = d * 2.2;
}

// ---------------- luces ----------------
escena.add(new THREE.HemisphereLight(0xdfe8ff, 0x0d0d10, 0.35));

const clave = new THREE.DirectionalLight(0xfff5ec, 2.4);
clave.position.set(-12, 27, 17);
clave.target.position.set(0, 5, 0);
clave.castShadow = true;
clave.shadow.mapSize.set(2048, 2048);
Object.assign(clave.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 5, far: 75 });
clave.shadow.bias = -0.0004;
clave.shadow.normalBias = 0.03;
clave.shadow.radius = 5;
escena.add(clave, clave.target);

const contra = new THREE.SpotLight(0xc2d4ff, 3.2, 0, 0.5, 1, 0);
contra.position.set(11, 21, -19);
contra.target.position.set(0, 8, 0);
escena.add(contra, contra.target);

const relleno = new THREE.PointLight(0xffffff, 0.55, 0, 0);
relleno.position.set(9, 7, 20);
escena.add(relleno);

// ---------------- mesa: terciopelo + bandeja de pizarra ----------------
const terciopelo = new THREE.Mesh(
  new THREE.CircleGeometry(220, 64),
  new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.97, metalness: 0 }));
terciopelo.rotation.x = -Math.PI / 2;
terciopelo.position.y = -1.4;
terciopelo.receiveShadow = true;
escena.add(terciopelo);

{
  const forma = new THREE.Shape();
  const N = 160;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 14.5 + 0.22 * Math.sin(a * 7) + 0.14 * Math.sin(a * 13 + 1) + 0.08 * Math.sin(a * 31 + 2);
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? forma.lineTo(x, y) : forma.moveTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(forma, {
    depth: 1.1, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.25, bevelSegments: 2, curveSegments: 1
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -1.28, 0);
  const tex = texturaPizarra();
  tex.repeat.set(0.045, 0.045);
  const bandeja = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x9a9ea6, map: tex, roughness: 0.82, metalness: 0.05 }));
  bandeja.receiveShadow = true;
  escena.add(bandeja);
}

// ---------------- globo ----------------
const globo = crearGlobo();
const sosten = new THREE.Group();          // pivote en el centro del objeto
sosten.position.set(0, PIVOTE_Y, 0);
globo.raiz.position.y = -PIVOTE_Y;
sosten.add(globo.raiz);
escena.add(sosten);

const nieve = new NieveGlobo(globo.colision);
globo.esfera.add(nieve.objeto);
const ambiente = new NieveAmbiente();
escena.add(ambiente.objeto);

// ---------------- postproceso (destellos) ----------------
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(escena, camara));
// Saneador: el búfer de media precisión se desborda a Infinito por encima de
// 65504 (brillos especulares del cromo en ángulo rasante) y el mapeo de tonos
// convierte Infinito en NaN → negro. Aquí NaN → 0 y todo se limita a 14,
// antes de que el bloom lo esparza por la pantalla.
composer.addPass(new ShaderPass({
  name: 'Saneador',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    float sano(float v) { return (isnan(v) || !(v >= 0.0)) ? 0.0 : min(v, 14.0); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(sano(c.r), sano(c.g), sano(c.b), 1.0);
    }`
}));
// umbral alto: solo los destellos de la purpurina superan ese brillo
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.2, 5.0);
// al bloom solo pasa lo que excede el umbral, no el píxel entero: así un
// destello no deja un «cuadradito» de halo (las capas de baja resolución del
// bloom tienen texeles grandes y se notan si les llega demasiada energía)
{
  const m = bloom.materialHighPassFilter;
  const fs = m.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );',
    'gl_FragColor = mix( outputColor, vec4( texel.rgb * max( 1.0 - luminosityThreshold / max( v, 1e-4 ), 0.0 ), texel.a ), alpha );');
  if (fs !== m.fragmentShader) { m.fragmentShader = fs; m.needsUpdate = true; }
}
composer.addPass(bloom);
composer.addPass(new OutputPass());
let usarBloom = !matchMedia('(max-width: 720px)').matches;
document.getElementById('optBrillo').checked = usarBloom;

function alRedimensionar() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  camara.aspect = w / h;
  camara.updateProjectionMatrix();
  const d = distanciaEncuadre();
  controles.minDistance = d * 0.55;
  controles.maxDistance = d * 2.2;
  nieve.setEscalaPixel(h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2)));
}
window.addEventListener('resize', alRedimensionar);
alRedimensionar();

// =====================================================================
//  Estado, sonido e interfaz
// =====================================================================
const caja = new CajaMusical(MELODIA);
const estado = {
  cuerda: 0,
  anguloLlave: 0,
  acumClic: 0,
  topeAvisado: false,
  volteado: false,
  girarCarrusel: false,
  angCarrusel: 0,
  silencio: false,
  yaSono: false,
  archivo: null           // { url, nombre, fuente: 'usuario' | 'carpeta' }
};

let permisoMovimiento = false;
function alInteractuar() {
  caja.iniciar();
  controles.autoRotate = false;
  ui.ocultarAyuda();
  if (!permisoMovimiento && typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function') {
    permisoMovimiento = true;
    DeviceMotionEvent.requestPermission().catch(() => {});
  }
}

function darCuerda(d) {
  if (estado.cuerda >= 1) {
    if (!estado.topeAvisado) {
      estado.topeAvisado = true;
      caja.tope();
      ui.toast('Cuerda completa — no la fuerces');
    }
    return;
  }
  const antes = estado.cuerda;
  estado.cuerda = Math.min(1, estado.cuerda + d / (Math.PI * 2 * VUELTAS_MAX));
  const real = (estado.cuerda - antes) * Math.PI * 2 * VUELTAS_MAX;
  estado.anguloLlave += real;
  estado.acumClic += real;
  let clics = 0;
  while (estado.acumClic >= PASO_CLIC) {
    estado.acumClic -= PASO_CLIC;
    if (clics++ < 2) caja.clic(0.65 + Math.random() * 0.35);
  }
  if (estado.cuerda < 0.97) estado.topeAvisado = false;
}

function velocidadMecanismo(c) {
  if (c <= 0) return 0;
  if (c >= UMBRAL_FRENADO) return 1;
  return 0.22 + 0.78 * Math.sqrt(c / UMBRAL_FRENADO);
}

function nombreCorto(n) {
  return n.length > 34 ? n.slice(0, 31) + '…' : n;
}

function actualizarInfoAudio() {
  const a = estado.archivo;
  ui.setInfoAudio({
    texto: a
      ? (a.fuente === 'carpeta'
        ? `Grabación de la caja real (${a.nombre}), en bucle exacto de ${caja.buffer.duration.toFixed(1)} s.`
        : `Audio cargado: ${nombreCorto(a.nombre)}`)
      : 'Ningún archivo de audio cargado. Ahora suena una melodía original de ejemplo.',
    hayArchivo: !!a,
    puedeQuitar: a?.fuente === 'usuario',
    modo: caja.modo
  });
}

const EXT_AUDIO = /\.(mp3|m4a|aac|mp4|ogg|oga|opus|wav|flac|webm)$/i;

async function cargarArchivoUsuario(file) {
  if (!file.type.startsWith('audio/') && !EXT_AUDIO.test(file.name)) {
    ui.toast('Ese archivo no parece un audio');
    return;
  }
  const ok = await caja.setArchivo(await file.arrayBuffer());
  if (!ok) {
    ui.toast('Este navegador no puede reproducir ese audio');
    return;
  }
  estado.archivo = { nombre: file.name, fuente: 'usuario' };
  almacen.guardarAudio(file, file.name).catch(() => {});
  caja.setModo('archivo');
  actualizarInfoAudio();
  ui.toast('Audio cargado — dale cuerda para escucharlo');
}

async function quitarArchivo() {
  await almacen.borrarAudio();
  estado.archivo = null;
  await caja.setArchivo(null);
  caja.setModo('sintetizada');
  await buscarAudioCarpeta();
  actualizarInfoAudio();
}

async function buscarAudioCarpeta() {
  for (const ext of ['wav', 'mp3', 'm4a', 'ogg']) {
    const ruta = `audio/merry-go-round.${ext}`;
    try {
      const r = await fetch(ruta, { cache: 'no-store' });
      if (!r.ok) continue;
      if (await caja.setArchivo(await r.arrayBuffer())) {
        estado.archivo = { nombre: ruta, fuente: 'carpeta' };
        caja.setModo('archivo');
        return true;
      }
    } catch { /* sin servidor o sin archivo */ }
  }
  return false;
}

async function buscarAudioInicial() {
  const guardado = await almacen.leerAudio();
  if (guardado?.blob && await caja.setArchivo(await guardado.blob.arrayBuffer())) {
    estado.archivo = { nombre: guardado.nombre || 'audio', fuente: 'usuario' };
    caja.setModo('archivo');
    actualizarInfoAudio();
    return;
  }
  await buscarAudioCarpeta();
  actualizarInfoAudio();
}

const ui = crearInterfaz({
  alInteractuar,
  alGirar: darCuerda,
  alAgitar: () => agitar(1),
  alVoltear: voltear,
  alSonido: () => {
    estado.silencio = !estado.silencio;
    caja.setSilencio(estado.silencio);
    ui.setSilencio(estado.silencio);
  },
  alModo: (m) => {
    caja.setModo(m);
    actualizarInfoAudio();
  },
  alArchivo: cargarArchivoUsuario,
  alQuitarArchivo: quitarArchivo,
  alVolumen: (v) => caja.setVolumen(v),
  alZoom: (dir) => pasoZoom(dir),
  alOpcion: (id, v) => {
    if (id === 'optGirar') estado.girarCarrusel = v;
    if (id === 'optNieveExterior') ambiente.objeto.visible = v;
    if (id === 'optBrillo') usarBloom = v;
  }
});
buscarAudioInicial();

// =====================================================================
//  Física del globo: arrastrar, sacudir y voltear
// =====================================================================
const fis = {
  off: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  inclinacion: new THREE.Quaternion(),
  qVolteo: new THREE.Quaternion(),
  volteoDesde: new THREE.Quaternion(),
  volteoHacia: new THREE.Quaternion(),
  volteoT: 1,
  sacudida: null
};
const K_RESORTE = 170, AMORT = 15;
const _obj = new THREE.Vector3(), _acc = new THREE.Vector3(), _eje = new THREE.Vector3();
const _q = new THREE.Quaternion();
const ARRIBA = new THREE.Vector3(0, 1, 0);

function agitar(f = 1) {
  nieve.agitar(0.45 * f);
  if (estado.volteado) return;
  const der = new THREE.Vector3().setFromMatrixColumn(camara.matrixWorld, 0);
  der.y = 0;
  der.normalize();
  fis.sacudida = { t: 0, dur: 1.3, eje: der, f };
}

function voltear() {
  estado.volteado = !estado.volteado;
  fis.volteoDesde.copy(fis.qVolteo);
  if (estado.volteado) {
    const dir = camara.position.clone().sub(controles.target).normalize();
    fis.volteoHacia.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    ui.toast('La llave real está debajo: gira la llave de la barra para ver cómo se mueve');
  } else {
    fis.volteoHacia.identity();
  }
  fis.volteoT = 0;
  ui.setVolteado(estado.volteado);
}

function actualizarSosten(dt) {
  _obj.set(0, 0, 0);
  if (arrastre) _obj.copy(arrastre.objetivo);
  const s = fis.sacudida;
  if (s) {
    s.t += dt;
    const k = s.t / s.dur;
    if (k >= 1) {
      fis.sacudida = null;
    } else {
      const amp = Math.pow(1 - k, 1.3) * s.f;
      _obj.addScaledVector(s.eje, 2.3 * Math.sin(2 * Math.PI * 3.1 * s.t) * amp);
      _obj.y += (0.9 * Math.abs(Math.sin(2 * Math.PI * 1.55 * s.t)) + 0.8) * amp;
    }
  }
  if (estado.volteado) _obj.y += 1.2;

  _acc.subVectors(_obj, fis.off).multiplyScalar(K_RESORTE).addScaledVector(fis.vel, -AMORT);
  fis.vel.addScaledVector(_acc, dt);
  fis.off.addScaledVector(fis.vel, dt);
  sosten.position.set(0, PIVOTE_Y, 0).add(fis.off);

  // inclinación: la parte de arriba se queda atrás al moverlo
  _eje.set(fis.vel.z, 0, -fis.vel.x);
  const rapidez = _eje.length();
  if (rapidez > 1e-4) _q.setFromAxisAngle(_eje.divideScalar(rapidez), Math.min(0.42, rapidez * 0.032));
  else _q.identity();
  fis.inclinacion.slerp(_q, 1 - Math.exp(-dt * 12));

  if (fis.volteoT < 1) {
    fis.volteoT = Math.min(1, fis.volteoT + dt / 1.1);
    const e = fis.volteoT * fis.volteoT * (3 - 2 * fis.volteoT);
    fis.qVolteo.slerpQuaternions(fis.volteoDesde, fis.volteoHacia, e);
  }
  sosten.quaternion.multiplyQuaternions(fis.qVolteo, fis.inclinacion);
}

// medición de aceleración y giro del globo (marco local) para la nieve
const med = {
  primera: true,
  p: new THREE.Vector3(), pAnt: new THREE.Vector3(),
  v: new THREE.Vector3(), vAnt: new THREE.Vector3(),
  q: new THREE.Quaternion(), qAnt: new THREE.Quaternion(), qInv: new THREE.Quaternion(),
  dq: new THREE.Quaternion(),
  acel: new THREE.Vector3(), acelSuave: new THREE.Vector3(),
  rot: new THREE.Vector3(), grav: new THREE.Vector3()
};
function medirMovimiento(dt) {
  globo.esfera.updateWorldMatrix(true, false);
  globo.esfera.matrixWorld.decompose(med.p, med.q, _obj);
  if (med.primera) {
    med.primera = false;
    med.pAnt.copy(med.p);
    med.qAnt.copy(med.q);
  }
  const finito = (v) => Number.isFinite(v.x + v.y + v.z);
  med.v.subVectors(med.p, med.pAnt).divideScalar(dt);
  if (!finito(med.v)) med.v.set(0, 0, 0);
  med.acel.subVectors(med.v, med.vAnt).divideScalar(dt);
  if (!finito(med.acel)) med.acel.set(0, 0, 0);
  else if (med.acel.length() > 4000) med.acel.setLength(4000);
  med.acelSuave.lerp(med.acel, 0.5);
  if (!finito(med.acelSuave)) med.acelSuave.set(0, 0, 0);
  med.qInv.copy(med.q).invert();

  // giro: dq = qAnt⁻¹ · q, en el marco local
  med.dq.copy(med.qAnt).invert().multiply(med.q);
  if (med.dq.w < 0) { med.dq.x *= -1; med.dq.y *= -1; med.dq.z *= -1; med.dq.w *= -1; }
  const s = Math.sqrt(1 - Math.min(1, med.dq.w * med.dq.w));
  const ang = 2 * Math.acos(Math.min(1, med.dq.w));
  if (s > 1e-6) med.rot.set(med.dq.x / s, med.dq.y / s, med.dq.z / s).multiplyScalar(ang / dt);
  else med.rot.set(0, 0, 0);
  if (!finito(med.rot)) med.rot.set(0, 0, 0);
  else if (med.rot.length() > 40) med.rot.setLength(40);

  med.pAnt.copy(med.p);
  med.vAnt.copy(med.v);
  med.qAnt.copy(med.q);

  return {
    acel: _acc.copy(med.acelSuave).applyQuaternion(med.qInv),
    rot: med.rot,
    grav: med.grav.set(0, -1, 0).applyQuaternion(med.qInv)
  };
}

// ---------------- puntero: arrastrar el globo ----------------
const rayo = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let arrastre = null;
let ultimoHover = 0;

function rayoDesde(e) {
  const r = contenedor.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  rayo.setFromCamera(ndc, camara);
}
function tocaGlobo(e) {
  rayoDesde(e);
  return rayo.intersectObjects(globo.objetivosClic, false)[0] || null;
}

// ---------------- zoom: botones, teclas y pellizco ----------------
const zoom = { objetivo: null };
const _dirCam = new THREE.Vector3();
const distanciaCamara = () => camara.position.distanceTo(controles.target);
function fijarDistancia(d) {
  d = THREE.MathUtils.clamp(d, controles.minDistance, controles.maxDistance);
  _dirCam.subVectors(camara.position, controles.target).setLength(d);
  camara.position.copy(controles.target).add(_dirCam);
}
/** dir > 0 acerca, dir < 0 aleja (1 = un paso del 20 %). */
function pasoZoom(dir) {
  const base = zoom.objetivo ?? distanciaCamara();
  zoom.objetivo = THREE.MathUtils.clamp(base * Math.pow(0.8, dir), controles.minDistance, controles.maxDistance);
}
function animarZoom(dt) {
  if (zoom.objetivo !== null) {
    const d = distanciaCamara();
    let nd = d + (zoom.objetivo - d) * (1 - Math.exp(-dt * 12));
    if (Math.abs(nd - zoom.objetivo) < 0.005) { nd = zoom.objetivo; zoom.objetivo = null; }
    fijarDistancia(nd);
  }
  const ref = zoom.objetivo ?? distanciaCamara();
  ui.setZoom(ref > controles.minDistance * 1.01, ref < controles.maxDistance * 0.99);
}
controles.addEventListener('start', () => { zoom.objetivo = null; });

// Dedos en pantalla. Si el primer dedo agarró el globo, OrbitControls no lo
// vio y no puede hacer el pellizco: antes el globo se quedaba «pegado» al dedo
// y no había forma de alejar. Ahora el segundo dedo convierte el gesto en zoom.
const toques = new Map();
let pellizco = null;
function separacionToques() {
  const [a, b] = pellizco.ids.map((id) => toques.get(id));
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
}
function finToque(e) {
  toques.delete(e.pointerId);
  if (pellizco?.ids.includes(e.pointerId)) pellizco = null;
}
window.addEventListener('pointerup', finToque, true);
window.addEventListener('pointercancel', finToque, true);

contenedor.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pellizco) { e.stopPropagation(); return; }
  if (arrastre && e.pointerType === 'touch' && toques.size === 2) {
    e.stopPropagation();
    arrastre = null;
    contenedor.classList.remove('agarrando');
    zoom.objetivo = null;
    pellizco = { ids: [...toques.keys()], dist: distanciaCamara(), sep: 0 };
    pellizco.sep = separacionToques();
    return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (estado.volteado || arrastre) return;
  // con otro dedo ya en pantalla (girando la vista), este es para pellizcar
  if (e.pointerType === 'touch' && toques.size > 1) return;
  const hit = tocaGlobo(e);
  if (!hit) return;
  e.stopPropagation();                      // OrbitControls no recibe este gesto
  alInteractuar();
  const normal = camara.getWorldDirection(new THREE.Vector3()).negate();
  arrastre = {
    id: e.pointerId,
    plano: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point),
    ancla: hit.point.clone().sub(fis.off),
    objetivo: fis.off.clone()
  };
  contenedor.setPointerCapture(e.pointerId);
  contenedor.classList.add('agarrando');
}, { capture: true });

contenedor.addEventListener('pointermove', (e) => {
  if (toques.has(e.pointerId)) toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pellizco) {
    const sep = separacionToques();
    if (sep > 8 && pellizco.sep > 8) fijarDistancia(pellizco.dist * pellizco.sep / sep);
    return;
  }
  if (arrastre && e.pointerId === arrastre.id) {
    rayoDesde(e);
    const p = rayo.ray.intersectPlane(arrastre.plano, new THREE.Vector3());
    if (p) {
      p.sub(arrastre.ancla);
      if (p.length() > 3.4) p.setLength(3.4);
      p.y = THREE.MathUtils.clamp(p.y, -0.3, 3.6);
      arrastre.objetivo.copy(p);
    }
    return;
  }
  if (e.pointerType === 'mouse' && !e.buttons && performance.now() - ultimoHover > 60) {
    ultimoHover = performance.now();
    contenedor.classList.toggle('agarrable', !estado.volteado && !!tocaGlobo(e));
  }
});

function terminarArrastre(e) {
  if (!arrastre || e.pointerId !== arrastre.id) return;
  arrastre = null;
  contenedor.classList.remove('agarrando');
}
contenedor.addEventListener('pointerup', terminarArrastre);
contenedor.addEventListener('pointercancel', terminarArrastre);

contenedor.addEventListener('dblclick', (e) => {
  if (tocaGlobo(e)) { alInteractuar(); agitar(1); }
});

// sacudir el móvil
let ultimaSacudidaMovil = 0;
window.addEventListener('devicemotion', (e) => {
  const a = e.acceleration;
  if (!a) return;
  const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  const ahora = performance.now();
  if (m > 13 && ahora - ultimaSacudidaMovil > 900) {
    ultimaSacudidaMovil = ahora;
    agitar(Math.min(1.4, m / 18));
  }
});

// =====================================================================
//  Bucle principal
// =====================================================================
const reloj = new THREE.Clock();
let tiempo = 0;
let cuadros = 0;

// calidad adaptativa: si va lento de forma sostenida, baja sombras,
// resolución (nunca por debajo de la nativa) y por último los destellos.
// Antes, volver de otra pestaña contaba como «cuadro lentísimo» y la calidad
// bajaba sola hasta dejar la imagen borrosa.
const ADAPTAR = !new URLSearchParams(location.search).has('sinAdaptar');
const rend = { acum: 0, n: 0, lentos: 0, inicio: performance.now() };
function vigilarRendimiento(bruto) {
  if (!ADAPTAR || document.hidden || performance.now() - rend.inicio < 4000) return;
  if (bruto > 0.25) {                 // pestaña en segundo plano, decodificar audio…
    rend.acum = 0;
    rend.n = 0;
    return;
  }
  rend.acum += bruto;
  rend.n++;
  if (rend.acum < 3) return;
  const media = rend.acum / rend.n;
  rend.acum = 0;
  rend.n = 0;
  rend.lentos = media > 1 / 26 ? rend.lentos + 1 : 0;
  if (rend.lentos >= 2) {             // dos tramos lentos seguidos (~6 s)
    rend.lentos = 0;
    bajarCalidad();
  }
}
function bajarCalidad() {
  const pr = renderer.getPixelRatio();
  if (clave.shadow.mapSize.x > 1024) {
    clave.shadow.mapSize.set(1024, 1024);
    clave.shadow.map?.dispose();
    clave.shadow.map = null;
  } else if (pr > 1.01) {
    renderer.setPixelRatio(Math.max(1, pr - 0.5));
    alRedimensionar();
  } else if (usarBloom) {
    usarBloom = false;
    document.getElementById('optBrillo').checked = false;
  } else {
    return;
  }
  ui.toast('Calidad gráfica reducida un nivel para que vaya fluido');
}

function cuadro() {
  const bruto = reloj.getDelta();
  const dt = Math.min(bruto, 0.05);
  if (dt <= 0) return;
  tiempo += dt;
  vigilarRendimiento(bruto);

  ui.actualizar(dt);
  actualizarSosten(dt);
  const movimiento = medirMovimiento(dt);

  // mecanismo de cuerda
  const vel = velocidadMecanismo(estado.cuerda);
  if (vel > 0) {
    estado.cuerda = Math.max(0, estado.cuerda - (vel * dt) / SEGUNDOS_CUERDA);
    estado.yaSono = true;
  }
  caja.actualizar(vel > 0 ? vel * (1 + 0.004 * Math.sin(tiempo * 5.3)) : 0);

  if (estado.girarCarrusel && vel > 0) estado.angCarrusel += dt * vel * (Math.PI * 2) / 24;
  globo.carrusel.rotation.y = estado.angCarrusel;
  for (const c of globo.caballos) {
    c.malla.position.y = c.yBase + (estado.girarCarrusel ? 0.14 * Math.sin(estado.angCarrusel * 6 + c.fase) : 0);
  }
  globo.llave.rotation.y = estado.anguloLlave;
  ui.setLlave(estado.anguloLlave, estado.cuerda);

  if (vel >= 1) {
    const fuente = caja.modo === 'archivo' ? 'audio original' : 'caja musical';
    ui.setEstado(`Sonando · ${fuente} · cuerda ${Math.ceil(estado.cuerda * 100)}%`, true);
  } else if (vel > 0) {
    ui.setEstado('La cuerda se está acabando…', true);
  } else {
    ui.setEstado(estado.yaSono ? 'Se acabó la cuerda — vuelve a darle cuerda' : 'Dale cuerda para escuchar la melodía', false);
  }

  nieve.actualizar(dt, movimiento);
  if (ambiente.objeto.visible) ambiente.actualizar(dt, tiempo);

  animarZoom(dt);
  controles.update(dt);
  if (usarBloom) composer.render(dt);
  else renderer.render(escena, camara);

  if (++cuadros === 2) ui.ocultarCarga();
}
renderer.setAnimationLoop(cuadro);

// acceso desde la consola del navegador (útil para depurar o experimentar)
window.snowGlobe = { estado, caja, nieve, globo, camara, controles, fis, agitar, voltear, darCuerda, renderer, escena, THREE };
