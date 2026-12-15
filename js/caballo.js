/*
 * Caballo de carrusel esculpido con SDF (pose de galope «encabritado»,
 * como los del globo original): cuello arqueado, crin en mechones,
 * patas delanteras flexionadas en el aire, traseras estiradas, silla y manta.
 * Mira hacia +x, arriba es +y. Largo ≈ 1.55 unidades.
 */
import { elipsoide as E, capsula as C, cadena, unir, mallar } from './sdf.js';

function primitivasCaballo() {
  const p = [];
  // tronco
  p.push(E([0, 0, 0], [0.4, 0.19, 0.155], 0.1));
  p.push(E([0.29, 0.03, 0], [0.19, 0.215, 0.16], 0.1));
  p.push(E([-0.3, 0.04, 0], [0.21, 0.2, 0.165], 0.1));
  for (const s of [1, -1]) {
    p.push(E([0.3, -0.01, 0.06 * s], [0.13, 0.15, 0.08], 0.06));      // paletas
    p.push(E([-0.33, -0.06, 0.07 * s], [0.15, 0.17, 0.085], 0.06));   // muslos
  }

  // cuello arqueado y cabeza inclinada
  p.push(...cadena([[0.33, 0.08, 0], [0.43, 0.3, 0], [0.48, 0.5, 0]], [0.15, 0.11, 0.085], 0.08));
  p.push(C([0.49, 0.58, 0], [0.72, 0.4, 0], 0.082, 0.052, 0.05));
  p.push(E([0.53, 0.52, 0], [0.085, 0.075, 0.066], 0.05));           // quijada
  p.push(E([0.715, 0.39, 0], [0.06, 0.055, 0.05], 0.04));            // hocico
  for (const s of [1, -1]) {
    p.push(C([0.475, 0.63, 0.035 * s], [0.45, 0.735, 0.046 * s], 0.026, 0.006, 0.015));  // orejas
    p.push(E([0.6, 0.53, 0.05 * s], [0.025, 0.022, 0.012], 0.02));                       // ojos
  }
  p.push(C([0.5, 0.655, 0], [0.585, 0.6, 0], 0.03, 0.012, 0.02));    // copete

  // crin: cresta + mechones ondulados hacia atrás
  p.push(C([0.24, 0.18, 0], [0.43, 0.63, 0], 0.045, 0.04, 0.04));
  const cresta = [[0.25, 0.2], [0.28, 0.29], [0.31, 0.37], [0.34, 0.46], [0.37, 0.54], [0.41, 0.61]];
  cresta.forEach(([x, y], i) => {
    const z = (i % 2 ? 1 : -1) * 0.03;
    const largo = 1 - i * 0.08;
    p.push(...cadena(
      [[x, y, z], [x - 0.08 * largo, y + 0.01, z * 1.3], [x - 0.15 * largo, y - 0.06 * largo, z * 1.7]],
      [0.05, 0.034, 0.012], 0.03));
  });

  // cola al viento
  p.push(...cadena(
    [[-0.47, 0.13, 0], [-0.6, 0.12, 0], [-0.69, 0.0, 0], [-0.7, -0.18, 0], [-0.64, -0.36, 0]],
    [0.06, 0.07, 0.065, 0.05, 0.022], 0.05));
  p.push(...cadena([[-0.6, 0.1, 0.03], [-0.73, -0.05, 0.045], [-0.77, -0.26, 0.03]], [0.04, 0.034, 0.012], 0.04));
  p.push(...cadena([[-0.62, 0.06, -0.03], [-0.72, -0.12, -0.04], [-0.71, -0.32, -0.02]], [0.04, 0.032, 0.012], 0.04));

  // patas delanteras (en el aire, flexionadas)
  const pata = (hombro, rodilla, menudillo, casco, z, rSup) => {
    const a = [hombro[0], hombro[1], z], b = [rodilla[0], rodilla[1], z];
    const c = [menudillo[0], menudillo[1], z], d = [casco[0], casco[1], z];
    p.push(C(a, b, rSup, 0.05, 0.04));
    p.push(E(b, [0.05, 0.05, 0.045], 0.03));
    p.push(C(b, c, 0.047, 0.035, 0.03));
    p.push(C(c, d, 0.036, 0.043, 0.02));
  };
  pata([0.32, -0.08], [0.5, -0.2], [0.43, -0.38], [0.49, -0.44], 0.075, 0.075);
  pata([0.31, -0.06], [0.53, -0.12], [0.49, -0.31], [0.55, -0.36], -0.075, 0.075);
  // traseras (estiradas hacia atrás)
  pata([-0.3, -0.12], [-0.45, -0.33], [-0.5, -0.55], [-0.47, -0.62], 0.08, 0.09);
  pata([-0.28, -0.12], [-0.38, -0.35], [-0.37, -0.57], [-0.33, -0.63], -0.08, 0.09);

  // silla de montar con perilla y borrén, y manta
  p.push(E([-0.01, 0.06, 0], [0.25, 0.15, 0.173], 0.005));
  p.push(E([-0.02, 0.165, 0], [0.17, 0.05, 0.165], 0.02));
  p.push(E([-0.15, 0.2, 0], [0.05, 0.06, 0.12], 0.03));
  p.push(E([0.12, 0.2, 0], [0.045, 0.05, 0.09], 0.03));
  // pechera y cabezada (detalles finos)
  p.push(C([0.42, 0.02, 0.15], [0.47, 0.12, 0], 0.016, 0.016, 0.01));
  p.push(C([0.42, 0.02, -0.15], [0.47, 0.12, 0], 0.016, 0.016, 0.01));
  p.push(C([0.66, 0.47, 0.055], [0.66, 0.47, -0.055], 0.014, 0.014, 0.008));
  return p;
}

let cache = null;

/** Geometría del caballo (se calcula una sola vez). */
export function geometriaCaballo(paso = 0.0145) {
  if (cache) return cache;
  const f = unir(primitivasCaballo());
  cache = mallar(f, [-0.86, -0.72, -0.27], [0.86, 0.82, 0.27], paso);
  return cache;
}
