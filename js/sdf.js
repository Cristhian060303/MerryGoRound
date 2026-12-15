/*
 * Modelado orgánico con campos de distancia (SDF) + mallado por «surface nets».
 * Permite esculpir formas suaves (caballos, montones de nieve) uniendo
 * elipsoides y cápsulas con uniones suavizadas.
 */
import * as THREE from 'three';

// ------------------------------------------------------------------
//  Primitivas
// ------------------------------------------------------------------
/** Elipsoide (aproximación de I. Quílez). */
export function elipsoide(c, r, k = 0.05) {
  return { tipo: 0, cx: c[0], cy: c[1], cz: c[2], rx: r[0], ry: r[1], rz: r[2], k, rad: Math.max(...r) };
}

/** Cápsula cónica de a a b con radios r1 → r2. */
export function capsula(a, b, r1, r2 = r1, k = 0.04) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz || 1e-9;
  return {
    tipo: 1, ax: a[0], ay: a[1], az: a[2], bx, by, bz, l2, r1, r2, k,
    cx: a[0] + bx / 2, cy: a[1] + by / 2, cz: a[2] + bz / 2,
    rad: Math.sqrt(l2) / 2 + Math.max(r1, r2)
  };
}

/** Cadena de cápsulas por una lista de puntos con radios interpolados. */
export function cadena(puntos, radios, k = 0.04) {
  const out = [];
  for (let i = 0; i < puntos.length - 1; i++) out.push(capsula(puntos[i], puntos[i + 1], radios[i], radios[i + 1], k));
  return out;
}

function distanciaPrim(p, x, y, z) {
  if (p.tipo === 0) {
    const dx = (x - p.cx), dy = (y - p.cy), dz = (z - p.cz);
    const k0 = Math.sqrt((dx / p.rx) ** 2 + (dy / p.ry) ** 2 + (dz / p.rz) ** 2);
    const k1 = Math.sqrt((dx / (p.rx * p.rx)) ** 2 + (dy / (p.ry * p.ry)) ** 2 + (dz / (p.rz * p.rz)) ** 2);
    return k1 < 1e-9 ? -Math.min(p.rx, p.ry, p.rz) : k0 * (k0 - 1) / k1;
  }
  const px = x - p.ax, py = y - p.ay, pz = z - p.az;
  let t = (px * p.bx + py * p.by + pz * p.bz) / p.l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = px - p.bx * t, qy = py - p.by * t, qz = pz - p.bz * t;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - (p.r1 + (p.r2 - p.r1) * t);
}

/** Une primitivas con mínimo suave; devuelve f(x,y,z) (negativo dentro). */
export function unir(prims) {
  return (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < prims.length; i++) {
      const p = prims[i];
      // descarte rápido: si la esfera envolvente está lejos no influye
      const ex = x - p.cx, ey = y - p.cy, ez = z - p.cz;
      const lejos = Math.sqrt(ex * ex + ey * ey + ez * ez) - p.rad;
      if (lejos > d + p.k) continue;
      const di = distanciaPrim(p, x, y, z);
      const k = p.k;
      if (k <= 0) { if (di < d) d = di; continue; }
      const h = Math.max(k - Math.abs(d - di), 0) / k;
      d = Math.min(d, di) - h * h * k * 0.25;
    }
    return d;
  };
}

// ------------------------------------------------------------------
//  Mallado por «surface nets»
// ------------------------------------------------------------------
const ESQ = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const ARISTAS = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/**
 * @param {(x:number,y:number,z:number)=>number} f  campo con signo (negativo dentro)
 * @param {number[]} min  esquina mínima de la caja
 * @param {number[]} max  esquina máxima
 * @param {number} paso   tamaño de celda
 * @returns {THREE.BufferGeometry}
 */
export function mallar(f, min, max, paso) {
  const nx = Math.ceil((max[0] - min[0]) / paso) + 1;
  const ny = Math.ceil((max[1] - min[1]) / paso) + 1;
  const nz = Math.ceil((max[2] - min[2]) / paso) + 1;
  const campo = new Float32Array(nx * ny * nz);
  const id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) {
    const z = min[2] + k * paso;
    for (let j = 0; j < ny; j++) {
      const y = min[1] + j * paso;
      for (let i = 0; i < nx; i++) campo[id(i, j, k)] = f(min[0] + i * paso, y, z);
    }
  }

  const cx = nx - 1, cy = ny - 1;
  const celda = new Int32Array(cx * cy * (nz - 1)).fill(-1);
  const cid = (i, j, k) => i + cx * (j + cy * k);
  const pos = [];
  const v = new Float32Array(8);

  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mascara = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = campo[id(i + ESQ[c][0], j + ESQ[c][1], k + ESQ[c][2])];
          if (v[c] < 0) mascara |= 1 << c;
        }
        if (mascara === 0 || mascara === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of ARISTAS) {
          if ((v[a] < 0) === (v[b] < 0)) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += ESQ[a][0] + t * (ESQ[b][0] - ESQ[a][0]);
          sy += ESQ[a][1] + t * (ESQ[b][1] - ESQ[a][1]);
          sz += ESQ[a][2] + t * (ESQ[b][2] - ESQ[a][2]);
          n++;
        }
        celda[cid(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (i + sx / n) * paso, min[1] + (j + sy / n) * paso, min[2] + (k + sz / n) * paso);
      }
    }
  }

  const ind = [];
  const quad = (a, b, c, d, dentro) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (dentro) ind.push(a, b, c, a, c, d);
    else ind.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const dentro = campo[id(i, j, k)] < 0;
        if (dentro !== (campo[id(i + 1, j, k)] < 0))
          quad(celda[cid(i, j - 1, k - 1)], celda[cid(i, j, k - 1)], celda[cid(i, j, k)], celda[cid(i, j - 1, k)], dentro);
        if (dentro !== (campo[id(i, j + 1, k)] < 0))
          quad(celda[cid(i - 1, j, k - 1)], celda[cid(i - 1, j, k)], celda[cid(i, j, k)], celda[cid(i, j, k - 1)], dentro);
        if (dentro !== (campo[id(i, j, k + 1)] < 0))
          quad(celda[cid(i - 1, j - 1, k)], celda[cid(i, j - 1, k)], celda[cid(i, j, k)], celda[cid(i - 1, j, k)], dentro);
      }
    }
  }

  // normales a partir del gradiente del campo
  const nor = new Float32Array(pos.length);
  const h = paso * 0.5;
  for (let q = 0; q < pos.length; q += 3) {
    const x = pos[q], y = pos[q + 1], z = pos[q + 2];
    let gx = f(x + h, y, z) - f(x - h, y, z);
    let gy = f(x, y + h, z) - f(x, y - h, z);
    let gz = f(x, y, z + h) - f(x, y, z - h);
    const l = Math.hypot(gx, gy, gz) || 1;
    nor[q] = gx / l; nor[q + 1] = gy / l; nor[q + 2] = gz / l;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(ind);
  return g;
}
