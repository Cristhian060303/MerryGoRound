/*
 * Modelo 3D del globo de nieve, con las proporciones medidas en las fotos
 * del producto (el globo es 1.2 veces más ancho que la base).
 * Unidades: centímetros.
 *   raiz      → origen en la mesa, centro de la base
 *   esfera    → origen en el centro del globo de vidrio (marco local de la nieve)
 *   carrusel  → carrusel plateado (puede girar)
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './texturas.js';
import { geometriaCaballo } from './caballo.js';
import { elipsoide, unir, mallar } from './sdf.js';

export const MEDIDAS = {
  baseAncho: 7.5,
  baseAlto: 4.3,
  pata: 0.28,
  radioVidrio: 4.5,
  grosorVidrio: 0.16,
  hundido: 2.85          // del centro de la esfera a la cara superior de la base
};
const BASE_SUP = MEDIDAS.pata + MEDIDAS.baseAlto;                  // 4.58
export const CENTRO_ESFERA_Y = BASE_SUP + MEDIDAS.hundido;         // 7.43
export const ALTURA_TOTAL = CENTRO_ESFERA_Y + MEDIDAS.radioVidrio; // 11.93
const R_INT = MEDIDAS.radioVidrio - MEDIDAS.grosorVidrio;          // 4.34

const N = 8;   // barras, caballos y paneles del friso
const C = {
  plataformaY: -2.56,
  cubiertaR: 2.95,
  cubiertaSup: -2.36,
  barraR: 2.3,
  barraSup: 0.12,
  frisoR: 2.82,
  frisoInf: 0.06,
  frisoSup: 1.0,
  arco: 0.2,
  techoApice: 2.2,
  techoBorde: 1.17,
  techoOnda: 0.15,      // el borde sube en cada costilla y cae entre ellas
  techoR: 3.1,
  techoRonda: 0.08,
  columnaR: 0.3
};
const angBarra = (k) => (k / N) * Math.PI * 2;      // barra 0 al frente, bajo la cartela

// ------------------------------------------------------------------
//  Techo ondulado (parasol)
// ------------------------------------------------------------------
function bordeTecho(t) {
  const o = Math.cos(N * t);
  return { r: C.techoR - C.techoRonda * o, y: C.techoBorde + C.techoOnda * o };
}
function puntoTecho(t, s) {
  const b = bordeTecho(t);
  const r = b.r * s;
  const y = b.y + (C.techoApice - b.y) * Math.pow(1 - s, 1.6);
  return [r * Math.sin(t), y, r * Math.cos(t)];
}
/** Altura del techo sobre (x, z) o -Infinity si está fuera del borde. */
export function alturaTecho(x, z) {
  const r = Math.hypot(x, z);
  const b = bordeTecho(Math.atan2(x, z));
  if (r > b.r) return -Infinity;
  return b.y + (C.techoApice - b.y) * Math.pow(1 - r / b.r, 1.6);
}

function geometriaTecho() {
  const NT = 256, NS = 40;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= NS; j++) {
    const s = Math.max(j / NS, 1e-4);
    for (let i = 0; i <= NT; i++) {
      pos.push(...puntoTecho((i / NT) * Math.PI * 2, s));
      uv.push((i / NT) * N * 2, s * 2.5);
    }
  }
  for (let j = 0; j < NS; j++) {
    for (let i = 0; i < NT; i++) {
      const a = j * (NT + 1) + i, b = a + 1, c = a + NT + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // costura: promediar normales del primer y último meridiano
  const n = g.attributes.normal;
  for (let j = 0; j <= NS; j++) {
    const a = j * (NT + 1), b = a + NT;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** Friso cilíndrico: borde superior recto, inferior en arcos entre barras. */
function geometriaFriso() {
  const seg = 512;
  const pos = [], nor = [], uv = [], idx = [];
  const alto = C.frisoSup - C.frisoInf;
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const t = u * Math.PI * 2;
    const s = Math.sin(t), c = Math.cos(t);
    const yb = C.frisoInf + C.arco * Math.sin(Math.PI * ((u * N) % 1));
    pos.push(C.frisoR * s, C.frisoSup, C.frisoR * c, C.frisoR * s, yb, C.frisoR * c);
    nor.push(s, 0, c, s, 0, c);
    uv.push(u * N, 1, u * N, (yb - C.frisoInf) / alto);
    if (i < seg) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Contorno de la cartela: hexágono vertical con borde festoneado (unidades normalizadas). */
function perimetroCartela() {
  const pts = [];
  const M = 144;
  for (let i = 0; i < M; i++) {
    const f = (i / M) * Math.PI * 2;
    const rel = ((f - Math.PI / 2) % (Math.PI / 3) + Math.PI / 3) % (Math.PI / 3) - Math.PI / 6;
    let r = Math.cos(Math.PI / 6) / Math.cos(rel);
    r *= 1 + 0.05 * Math.cos(18 * (f - Math.PI / 2));
    pts.push([Math.cos(f) * r, Math.sin(f) * r]);
  }
  return pts;
}

function tubo(puntos, radio, cerrado = false, seg = 64) {
  const curva = new THREE.CatmullRomCurve3(puntos.map((p) => new THREE.Vector3(...p)), cerrado);
  return new THREE.TubeGeometry(curva, seg, radio, 8, cerrado);
}

function torno(perfil, seg = 48) {
  return new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** Montón de nieve esculpido (SDF), apoyado en el origen. */
function geometriaMontonNieve(semilla, ancho = 1) {
  let s = semilla;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const prims = [elipsoide([0, 0, 0], [0.42 * ancho, 0.15, 0.3], 0.12)];
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 0.25 * ancho;
    const r = 0.1 + rnd() * 0.1;
    prims.push(elipsoide([Math.cos(a) * d, 0.05 + rnd() * 0.06, Math.sin(a) * d * 0.7], [r * 1.2, r * 0.75, r], 0.1));
  }
  return mallar(unir(prims), [-0.65 * ancho, -0.25, -0.5], [0.65 * ancho, 0.35, 0.5], 0.022);
}

// ------------------------------------------------------------------
//  Construcción
// ------------------------------------------------------------------
export function crearGlobo() {
  const raiz = new THREE.Group();
  raiz.name = 'SnowGlobe';

  // ---------- materiales ----------
  const cepillado = TX.texturaCepillado();
  const purpurina = TX.texturaPurpurina();
  purpurina.repeat.set(3, 1);
  const purpurinaTecho = TX.texturaPurpurina();
  const friso = TX.texturaFrisoBarroco(C.arco / (C.frisoSup - C.frisoInf));
  const estrias = TX.texturaEstrias();

  const matBase = new THREE.MeshStandardMaterial({
    color: 0xe1e4e8, metalness: 1, roughness: 0.66,
    roughnessMap: cepillado, bumpMap: cepillado, bumpScale: 0.22
  });
  const matPlata = new THREE.MeshStandardMaterial({ color: 0xe4e6ea, metalness: 0.88, roughness: 0.3 });
  const matPlataMate = new THREE.MeshStandardMaterial({ color: 0xe9ebee, metalness: 0.75, roughness: 0.42 });
  const matCaballo = new THREE.MeshStandardMaterial({ color: 0xe9ebef, metalness: 0.86, roughness: 0.28 });
  const matFriso = new THREE.MeshStandardMaterial({
    color: 0xe8eaed, metalness: 0.86, roughness: 0.36,
    bumpMap: friso, bumpScale: 3.2, aoMap: friso, aoMapIntensity: 0.8, side: THREE.DoubleSide
  });
  const matTecho = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: purpurinaTecho, bumpMap: purpurinaTecho, bumpScale: 0.5,
    metalness: 0.72, roughness: 0.4, side: THREE.DoubleSide
  });
  const matColumna = new THREE.MeshStandardMaterial({
    color: 0xe6e8ec, metalness: 0.9, roughness: 0.24, bumpMap: estrias, bumpScale: 1.5
  });
  // rugosidad 0.08 producía brillos puntuales tan intensos que desbordaban el búfer
  const matEspejo = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, metalness: 1, roughness: 0.14 });
  const matSuelo = new THREE.MeshStandardMaterial({ color: 0xffffff, map: purpurina, metalness: 0.65, roughness: 0.4 });
  const matNieve = new THREE.MeshStandardMaterial({ color: 0xf5f7fa, metalness: 0, roughness: 0.72 });
  const matNegro = new THREE.MeshStandardMaterial({ color: 0x141518, metalness: 0.2, roughness: 0.75 });
  const matGoma = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0, roughness: 0.9 });
  // Vidrio solo con reflejos. Con «transmission», three.js renderiza el interior
  // en una textura aparte y la lee desenfocada (mipmaps): por eso el carrusel se
  // veía borroso. Así el interior se ve nítido y el vidrio suma encima sus
  // reflejos, más fuertes en los bordes (fresnel).
  const matVidrio = new THREE.MeshPhysicalMaterial({
    color: 0x000000, metalness: 0, roughness: 0.05, ior: 1.5,
    specularIntensity: 1, envMapIntensity: 1.5,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const matVidrioDorso = matVidrio.clone();      // cara interior de la parte trasera
  matVidrioDorso.side = THREE.BackSide;
  matVidrioDorso.envMapIntensity = 0.45;
  matVidrioDorso.specularIntensity = 0.6;
  // borde algo más oscuro: da cuerpo al vidrio grueso con agua
  const matBordeVidrio = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(0.5, 1.0, f) * 0.3);
      }`
  });

  const sombra = (m, emite = true, recibe = true) => { m.castShadow = emite; m.receiveShadow = recibe; return m; };

  // ---------- base metálica ----------
  const base = sombra(new THREE.Mesh(
    new RoundedBoxGeometry(MEDIDAS.baseAncho, MEDIDAS.baseAlto, MEDIDAS.baseAncho, 4, 0.1), matBase));
  base.position.y = MEDIDAS.pata + MEDIDAS.baseAlto / 2;
  base.name = 'base';
  raiz.add(base);

  // letras grabadas, algo por debajo del centro como en el original
  const grabado = TX.texturaGrabado('MERRY GO ROUND');
  const letras = new THREE.Mesh(
    new THREE.PlaneGeometry(6.3, 1.26),
    new THREE.MeshStandardMaterial({
      map: grabado.mapa, bumpMap: grabado.relieve, bumpScale: 3,
      transparent: true, metalness: 0.85, roughness: 0.5,
      polygonOffset: true, polygonOffsetFactor: -2
    }));
  letras.position.set(0, MEDIDAS.pata + MEDIDAS.baseAlto * 0.42, MEDIDAS.baseAncho / 2 + 0.004);
  letras.receiveShadow = true;
  raiz.add(letras);

  // placa negra inferior, patas, tornillos y llave mariposa
  const placa = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.04, 64), matNegro);
  placa.position.y = MEDIDAS.pata - 0.02;
  raiz.add(placa);
  [20, 112, 203, 292].forEach((g) => {
    const a = THREE.MathUtils.degToRad(g);
    const p = sombra(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, MEDIDAS.pata, 20), matGoma), true, false);
    p.position.set(Math.cos(a) * 2.6, MEDIDAS.pata / 2, Math.sin(a) * 2.6);
    raiz.add(p);
  });
  [65, 160, 250, 340].forEach((g) => {
    const a = THREE.MathUtils.degToRad(g);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16), matPlata);
    t.position.set(Math.cos(a) * 1.45, MEDIDAS.pata - 0.05, Math.sin(a) * 1.45);
    raiz.add(t);
  });
  const llave = new THREE.Group();
  llave.position.y = MEDIDAS.pata - 0.04;
  const eje = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 12), matPlata);
  eje.position.y = -0.05;
  const mariposa = new THREE.Mesh(new THREE.SphereGeometry(0.48, 32, 12), matPlataMate);
  mariposa.scale.set(1, 0.07, 0.34);
  mariposa.position.y = -0.11;
  llave.add(eje, mariposa);
  raiz.add(llave);

  // ---------- globo (marco local en el centro de la esfera) ----------
  const esferaG = new THREE.Group();
  esferaG.position.y = CENTRO_ESFERA_Y;
  raiz.add(esferaG);

  // suelo plateado interior con purpurina (perfil de abajo hacia arriba)
  const fondoY = -MEDIDAS.hundido - 0.05;
  const perfilPlat = [[0.001, fondoY]];
  for (let i = 0; i <= 10; i++) {
    const y = fondoY + (i / 10) * (C.plataformaY - fondoY);
    perfilPlat.push([Math.sqrt(R_INT * R_INT - y * y) - 0.01, y]);
  }
  perfilPlat.push([3.0, C.plataformaY + 0.02], [0.001, C.plataformaY + 0.04]);
  esferaG.add(sombra(new THREE.Mesh(torno(perfilPlat, 96), matSuelo), false, true));

  // vidrio
  const geoVidrio = new THREE.SphereGeometry(MEDIDAS.radioVidrio, 128, 96);
  const bordeVidrio = new THREE.Mesh(geoVidrio, matBordeVidrio);
  bordeVidrio.renderOrder = 1;                  // primero oscurece el borde…
  const dorsoVidrio = new THREE.Mesh(geoVidrio, matVidrioDorso);
  dorsoVidrio.renderOrder = 1.5;                // …luego suma los reflejos
  const vidrio = new THREE.Mesh(geoVidrio, matVidrio);
  vidrio.name = 'vidrio';
  vidrio.renderOrder = 1.5;
  esferaG.add(bordeVidrio, dorsoVidrio, vidrio);

  // ---------- carrusel ----------
  const carrusel = new THREE.Group();
  esferaG.add(carrusel);

  // cubierta: disco con purpurina arriba y cantos redondeados
  const cubierta = sombra(new THREE.Mesh(
    new THREE.CylinderGeometry(C.cubiertaR, C.cubiertaR, 0.2, 96), [matPlata, matSuelo, matPlata]));
  cubierta.position.y = C.cubiertaSup - 0.1;
  carrusel.add(cubierta);
  for (const y of [C.cubiertaSup, C.cubiertaSup - 0.2]) {
    const borde = sombra(new THREE.Mesh(new THREE.TorusGeometry(C.cubiertaR, 0.045, 8, 128), matPlata));
    borde.rotation.x = Math.PI / 2;
    borde.position.y = y;
    carrusel.add(borde);
  }

  // barras cromadas con base de campana
  const barras = [];
  const largoBarra = C.barraSup - C.cubiertaSup;
  for (let k = 0; k < N; k++) {
    const a = angBarra(k);
    const x = Math.sin(a) * C.barraR, z = Math.cos(a) * C.barraR;
    const b = new THREE.CylinderGeometry(0.045, 0.045, largoBarra, 12);
    b.translate(x, C.cubiertaSup + largoBarra / 2, z);
    const campana = torno([[0.17, C.cubiertaSup], [0.165, C.cubiertaSup + 0.04], [0.12, C.cubiertaSup + 0.09],
      [0.08, C.cubiertaSup + 0.16], [0.06, C.cubiertaSup + 0.26], [0.048, C.cubiertaSup + 0.36]], 24);
    campana.translate(x, 0, z);
    barras.push(b, campana);
  }
  carrusel.add(sombra(new THREE.Mesh(mergeGeometries(barras), matEspejo)));

  // caballos esculpidos
  const geoCaballo = geometriaCaballo();
  const caballos = [];
  for (let k = 0; k < N; k++) {
    const a = angBarra(k);
    const m = sombra(new THREE.Mesh(geoCaballo, matCaballo));
    m.scale.setScalar(1.05);
    const yBase = -1.22 + (k % 2 ? 0.17 : -0.17);
    m.position.set(Math.sin(a) * C.barraR, yBase, Math.cos(a) * C.barraR);
    m.rotation.y = a;
    carrusel.add(m);
    caballos.push({ malla: m, yBase, fase: k * 1.7 });
  }

  // columna central con pedestal de jarrón y estrías
  const columna = sombra(new THREE.Mesh(torno([
    [0.62, C.cubiertaSup], [0.62, C.cubiertaSup + 0.06], [0.55, C.cubiertaSup + 0.1], [0.5, C.cubiertaSup + 0.24],
    [0.42, C.cubiertaSup + 0.38], [0.36, C.cubiertaSup + 0.51], [0.33, C.cubiertaSup + 0.64], [0.38, C.cubiertaSup + 0.7],
    [0.38, C.cubiertaSup + 0.76], [C.columnaR, C.cubiertaSup + 0.81], [C.columnaR, -0.25], [0.36, -0.2], [0.36, -0.14],
    [0.44, -0.06], [0.5, 0.04], [0.5, C.frisoInf + C.arco + 0.05]
  ], 64), matColumna));
  carrusel.add(columna);

  // friso barroco con arcos, cordón, moldura y colgantes
  carrusel.add(sombra(new THREE.Mesh(geometriaFriso(), matFriso)));
  const cielo = new THREE.Mesh(new THREE.CircleGeometry(C.frisoR, 64), matPlataMate);
  cielo.rotation.x = Math.PI / 2;
  cielo.position.y = C.frisoInf + C.arco + 0.03;
  carrusel.add(cielo);

  const detalles = [];
  const ptsCordon = [];
  for (let i = 0; i < 384; i++) {
    const u = i / 384, t = u * Math.PI * 2;
    const yb = C.frisoInf + C.arco * Math.sin(Math.PI * ((u * N) % 1));
    ptsCordon.push([Math.sin(t) * (C.frisoR + 0.015), yb, Math.cos(t) * (C.frisoR + 0.015)]);
  }
  detalles.push(tubo(ptsCordon, 0.03, true, 384));
  const moldura = new THREE.TorusGeometry(C.frisoR + 0.02, 0.05, 8, 160);
  moldura.rotateX(Math.PI / 2);
  moldura.translate(0, C.frisoSup, 0);
  detalles.push(moldura);
  for (let k = 1; k < N; k++) {
    const a = angBarra(k);
    const r = C.frisoR + 0.03;
    const bola = new THREE.SphereGeometry(0.06, 12, 8);
    bola.translate(0, C.frisoInf - 0.05, 0);
    const gota = new THREE.ConeGeometry(0.05, 0.15, 12);
    gota.rotateX(Math.PI);
    gota.translate(0, C.frisoInf - 0.16, 0);
    const punta = new THREE.SphereGeometry(0.025, 8, 6);
    punta.translate(0, C.frisoInf - 0.25, 0);
    for (const g of [bola, gota, punta]) {
      g.translate(Math.sin(a) * r, 0, Math.cos(a) * r);
      detalles.push(g);
    }
  }
  carrusel.add(sombra(new THREE.Mesh(mergeGeometries(detalles), matPlata)));

  // cartela hexagonal del frente con «MERRY GO ROUND»
  const perimetro = perimetroCartela();
  const SX = 0.56, SY = 0.6;
  const forma = new THREE.Shape(perimetro.map(([x, y]) => new THREE.Vector2(x * SX, y * SY)));
  // sin bisel: en los festones cóncavos el bisel se cruzaba consigo mismo y
  // dejaba triángulos invertidos (el cuadrito negro del borde). El canto
  // redondeado lo da un tubo que recorre el perímetro.
  const geoCartela = new THREE.ExtrudeGeometry(forma, { depth: 0.05, bevelEnabled: false, curveSegments: 1 });
  const cart = TX.texturaCartela(perimetro);
  for (const t of [cart.relieve, cart.mapa]) {
    t.repeat.set(0.3906 / SX, 0.3906 / SY);
    t.offset.set(0.5, 0.5);
  }
  const cartela = sombra(new THREE.Mesh(geoCartela, new THREE.MeshStandardMaterial({
    color: 0xeef0f3, metalness: 0.86, roughness: 0.33,
    bumpMap: cart.relieve, bumpScale: 3.5, aoMap: cart.relieve, aoMapIntensity: 0.7
  })));
  cartela.position.set(0, 0.62, C.frisoR + 0.03);
  cartela.add(sombra(new THREE.Mesh(
    tubo(perimetro.map(([x, y]) => [x * SX, y * SY, 0.035]), 0.026, true, perimetro.length * 2), matPlata)));
  carrusel.add(cartela);
  // volutas laterales de la cartela
  const volutas = [];
  for (const s of [-1, 1]) {
    for (const [y, r] of [[0.85, 0.11], [0.4, 0.09]]) {
      const v = new THREE.TorusGeometry(r, 0.024, 6, 24, Math.PI * 1.6);
      v.rotateZ(s > 0 ? -0.3 : Math.PI + 0.3);
      v.translate(s * 0.6, y, C.frisoR + 0.06);
      volutas.push(v);
    }
  }
  carrusel.add(sombra(new THREE.Mesh(mergeGeometries(volutas), matPlata)));

  // techo ondulado con purpurina, costillas, borde enrollado y remate
  carrusel.add(sombra(new THREE.Mesh(geometriaTecho(), matTecho)));
  const extras = [];
  for (let k = 0; k < N * 2; k++) {
    const t = (k / (N * 2)) * Math.PI * 2;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const p = puntoTecho(t, 0.06 + (i / 14) * 0.94);
      p[1] += 0.022;
      pts.push(p);
    }
    extras.push(tubo(pts, k % 2 ? 0.018 : 0.032, false, 28));
  }
  const ptsBorde = [];
  for (let i = 0; i < 256; i++) ptsBorde.push(puntoTecho((i / 256) * Math.PI * 2, 1));
  extras.push(tubo(ptsBorde, 0.045, true, 256));
  extras.push(torno([[0.26, C.techoApice - 0.06], [0.2, C.techoApice + 0.01], [0.12, C.techoApice + 0.06],
    [0.08, C.techoApice + 0.11], [0.13, C.techoApice + 0.16], [0.145, C.techoApice + 0.25],
    [0.12, C.techoApice + 0.33], [0.07, C.techoApice + 0.385], [0.001, C.techoApice + 0.4]], 32));
  carrusel.add(sombra(new THREE.Mesh(mergeGeometries(extras), matPlata)));

  // montones de nieve sobre el techo (como en las fotos)
  [[-1.35, 1.25, 11], [2.3, 1.0, 23], [0.95, 0.7, 37]].forEach(([t, ancho, semilla]) => {
    const m = sombra(new THREE.Mesh(geometriaMontonNieve(semilla, ancho), matNieve));
    const [x, y, z] = puntoTecho(t, 0.84);
    m.position.set(x, y - 0.05, z);
    m.rotation.order = 'YXZ';
    m.rotation.y = t;        // eje largo a lo largo del borde
    m.rotation.x = 0.2;      // inclinado hacia fuera, siguiendo la pendiente del techo
    carrusel.add(m);
  });

  // ---------- colisiones para la nieve ----------
  const colision = {
    radio: R_INT - 0.05,
    radioTecho: C.techoR + C.techoRonda,
    sueloY: (r) => (r < C.cubiertaR ? C.cubiertaSup + 0.01 : C.plataformaY + 0.025),
    techoY: alturaTecho,
    techoInfY: C.frisoInf + 0.02
  };

  const normalesReparadas = sanearNormales(raiz);

  return {
    raiz, esfera: esferaG, carrusel, caballos, llave,
    vidrio, base, objetivosClic: [vidrio, base, letras],
    colision, normalesReparadas
  };
}

/**
 * Normales nulas o NaN (triángulos degenerados, ejes de los tornos…) hacen que
 * el shader calcule normalize(0) = NaN → píxel negro. Se sustituyen por la
 * normal de las caras vecinas. Devuelve cuántas se repararon.
 */
function sanearNormales(raiz) {
  let reparadas = 0;
  const vistas = new Set();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  raiz.traverse((o) => {
    const g = o.geometry;
    if (!o.isMesh || !g || vistas.has(g)) return;
    vistas.add(g);
    const nor = g.attributes.normal, pos = g.attributes.position;
    if (!nor || !pos) return;
    const suma = new Map();
    for (let i = 0; i < nor.count; i++) {
      const x = nor.getX(i), y = nor.getY(i), z = nor.getZ(i);
      const l = x * x + y * y + z * z;
      if (!(l > 1e-8 && l < 1e8)) suma.set(i, new THREE.Vector3());
      else if (Math.abs(l - 1) > 1e-3) {
        const s = 1 / Math.sqrt(l);
        nor.setXYZ(i, x * s, y * s, z * s);
        nor.needsUpdate = true;
      }
    }
    if (!suma.size) return;
    const idx = g.index;
    const nTri = Math.floor((idx ? idx.count : pos.count) / 3);
    for (let t = 0; t < nTri; t++) {
      const i0 = idx ? idx.getX(3 * t) : 3 * t;
      const i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1;
      const i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      if (!suma.has(i0) && !suma.has(i1) && !suma.has(i2)) continue;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1).sub(a);
      c.fromBufferAttribute(pos, i2).sub(a);
      b.cross(c);                                   // ponderada por área
      if (!Number.isFinite(b.x + b.y + b.z)) continue;
      for (const i of [i0, i1, i2]) suma.get(i)?.add(b);
    }
    for (const [i, n] of suma) {
      if (n.lengthSq() < 1e-20) n.set(0, 1, 0);
      else n.normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    nor.needsUpdate = true;
    reparadas += suma.size;
  });
  return reparadas;
}
