/*
 * Nieve y purpurina dentro del globo.
 * Cada partícula sigue a un fluido (agua) que se agita al mover el globo:
 *  - remolino: rotación de gran escala generada por las sacudidas y giros
 *  - turbulencia: campo sin divergencia que decae con el tiempo
 *  - gravedad: cada copo cae a su velocidad terminal y se asienta
 *    sobre la plataforma, la cubierta del carrusel o su techo.
 * Unidades: cm y segundos, en el marco local de la esfera.
 */
import * as THREE from 'three';
import { texturaCopo } from './texturas.js';

const VERT = /* glsl */`
  attribute float tam;
  attribute float fase;
  attribute float iris;
  uniform float uEscala;
  varying float vFase;
  varying float vIris;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(tam * uEscala / max(-mv.z, 0.5), 1.5, 64.0);
    vFase = fase;
    vIris = iris;
  }
`;

const FRAG_BRILLO = /* glsl */`
  uniform float uTiempo;
  varying float vFase;
  varying float vIris;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float a = vFase * 6.2831 + uTiempo * (0.5 + fract(vFase * 7.0) * 1.6);
    float c = cos(a), s = sin(a);
    vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    float d = max(abs(q.x) * 0.866 + abs(q.y) * 0.5, abs(q.y));   // escama hexagonal
    float forma = smoothstep(0.46, 0.3, d);
    if (forma <= 0.01) discard;
    // destello cuando la escama «mira» a la cámara
    float o = sin(uTiempo * (1.2 + fract(vFase * 13.0) * 4.5) + vFase * 40.0);
    float destello = pow(max(o, 0.0), 22.0);
    vec3 iris = 0.55 + 0.45 * cos(6.2831 * (vFase * 3.0 + uTiempo * 0.05 + vec3(0.0, 0.33, 0.67)));
    // escamas plateadas finas y escamas holográficas (arcoíris al destellar)
    vec3 base = mix(vec3(0.2, 0.21, 0.23), vec3(0.26, 0.27, 0.3), vIris);
    vec3 tinte = mix(vec3(1.0), iris, 0.2 + 0.7 * vIris);
    vec3 col = base + destello * tinte * 10.0;
    gl_FragColor = vec4(col, forma);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const tmp = new THREE.Vector3();

/** Campo de velocidad sin divergencia (cada componente depende de las otras dos coordenadas). */
function campo(x, y, z, t, out) {
  out.x = Math.sin(1.3 * y + 0.9 * t + 1.7) + Math.sin(0.8 * z - 0.7 * t)
        + 0.45 * Math.sin(2.9 * y - 1.9 * t + 0.4 * z);
  out.y = Math.sin(1.1 * z + 1.1 * t + 0.3) + Math.sin(0.9 * x + 0.6 * t)
        + 0.45 * Math.sin(3.1 * x + 1.7 * t - 0.3 * z);
  out.z = Math.sin(1.2 * x - 0.8 * t + 2.1) + Math.sin(0.7 * y + 1.3 * t)
        + 0.45 * Math.sin(2.7 * x - 2.1 * t + 0.5 * y);
  // nota: los términos de segunda octava mezclan dos coordenadas, pero ninguna
  // depende de la propia componente, así que la divergencia sigue siendo 0.
  return out;
}

export class NieveGlobo {
  constructor(col, { finos = 4200, holograficos = 1000 } = {}) {
    this.col = col;
    this.n = finos + holograficos;
    const n = this.n;

    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.reposo = new Uint8Array(n);
    this.caida = new Float32Array(n);
    this.tau = new Float32Array(n);
    this.fase = new Float32Array(n);
    this.tam = new Float32Array(n);
    this.iris = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const holo = i >= finos;
      this.fase[i] = Math.random();
      this.tam[i] = holo ? 0.032 + Math.random() * 0.025 : 0.018 + Math.random() * 0.022;
      this.caida[i] = holo ? 0.35 + Math.random() * 0.5 : 0.22 + Math.random() * 0.45;
      this.tau[i] = 0.15 + Math.random() * 0.2;
      this.iris[i] = holo ? 0.7 + Math.random() * 0.3 : Math.random() * 0.25;
      this._colocarAlAzar(i);
    }

    // estado del fluido
    this.remolino = new THREE.Vector3(0.25, 0.9, 0.1);
    this.turb = 1.4;
    this.t = 0;

    this.uniforms = { uEscala: { value: 800 }, uTiempo: { value: 0 } };
    this.objeto = new THREE.Group();
    this.objeto.add(this._crearPuntos());
  }

  _crearPuntos() {
    const g = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.pos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr);
    g.setAttribute('tam', new THREE.BufferAttribute(this.tam, 1));
    g.setAttribute('fase', new THREE.BufferAttribute(this.fase, 1));
    g.setAttribute('iris', new THREE.BufferAttribute(this.iris, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG_BRILLO,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 2;
    return p;
  }

  _dentroDeSolido(x, y, z) {
    const c = this.col;
    const rr = Math.hypot(x, z);
    if (y < c.sueloY(rr)) return true;
    if (rr < c.radioTecho && y > c.techoInfY && y < c.techoY(x, z)) return true;
    return false;
  }

  _colocarAlAzar(i) {
    const R = this.col.radio;
    let x, y, z;
    do {
      x = (Math.random() * 2 - 1) * R;
      y = (Math.random() * 2 - 1) * R;
      z = (Math.random() * 2 - 1) * R;
    } while (x * x + y * y + z * z > R * R || this._dentroDeSolido(x, y, z));
    this.pos.set([x, y, z], i * 3);
  }

  /** Impulso directo (botón «Agitar», doble clic…). */
  agitar(fuerza = 1) {
    this.turb = Math.min(4, this.turb + 2.2 * fuerza);
    tmp.set(Math.random() - 0.5, Math.random() * 0.6 + 0.4, Math.random() - 0.5).normalize();
    this.remolino.addScaledVector(tmp, 1.6 * fuerza);
    this.reposo.fill(0);
  }

  setEscalaPixel(px) { this.uniforms.uEscala.value = px; }

  /**
   * @param {number} dt
   * @param {{acel: THREE.Vector3, rot: THREE.Vector3, grav: THREE.Vector3}} e  (marco local)
   */
  actualizar(dt, e) {
    if (dt <= 0) return;
    const pasos = dt > 1 / 50 ? 2 : 1;
    const h = dt / pasos;
    for (let s = 0; s < pasos; s++) this._paso(h, e);
    this.uniforms.uTiempo.value = this.t;
    for (const p of this.objeto.children) p.geometry.attributes.position.needsUpdate = true;
  }

  _paso(dt, { acel, rot, grav }) {
    const t = (this.t += dt);
    const c = this.col;
    const R = c.radio, R2 = R * R;

    // un valor no finito contaminaría toda la purpurina para siempre
    const rem = this.remolino;
    if (!Number.isFinite(this.turb)) this.turb = 0;
    if (!Number.isFinite(rem.x + rem.y + rem.z)) rem.set(0, 0, 0);

    // --- el fluido reacciona al movimiento del recipiente ---
    const aMag = acel.length();
    const wMag = rot.length();
    this.turb = Math.min(4, this.turb + (aMag * 0.0032 + wMag * 0.35) * dt);
    this.turb *= Math.exp(-dt / 2.2);
    // sacudir lateralmente crea un remolino que «rueda» perpendicular al empuje
    this.remolino.x += (acel.z) * 0.0016 * dt;
    this.remolino.z += (-acel.x) * 0.0016 * dt;
    this.remolino.y += (acel.x * 0.4 - acel.z * 0.3) * 0.0012 * dt;
    // girar el globo deja el agua atrás: en el marco local gira al revés
    this.remolino.addScaledVector(rot, -0.9 * dt * 2.5);
    this.remolino.multiplyScalar(Math.exp(-dt / 2.6));
    if (this.remolino.length() > 2.6) this.remolino.setLength(2.6);

    const turbU = this.turb * 1.5;
    const rx = this.remolino.x, ry = this.remolino.y, rz = this.remolino.z;
    const gx = grav.x, gy = grav.y, gz = grav.z;
    const derecho = gy < -0.72;               // globo más o menos vertical
    const ax = -acel.x * 0.18, ay = -acel.y * 0.18, az = -acel.z * 0.18;
    const activo = turbU > 0.04 || (rx * rx + ry * ry + rz * rz) > 0.003;
    const P = this.pos, V = this.vel;
    const u = tmp;
    const BANDA = 0.9;
    const BANDA2 = (R - BANDA) * (R - BANDA);

    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      let x = P[k], y = P[k + 1], z = P[k + 2];

      // velocidad del fluido en este punto
      if (activo) {
        campo(x, y, z, t, u);
        u.x = u.x * turbU + (ry * z - rz * y);
        u.y = u.y * turbU + (rz * x - rx * z);
        u.z = u.z * turbU + (rx * y - ry * x);
        // junto al vidrio el agua no puede atravesarlo: se anula la componente hacia fuera
        const r2c = x * x + y * y + z * z;
        if (r2c > BANDA2) {
          const r = Math.sqrt(r2c);
          const un = (u.x * x + u.y * y + u.z * z) / r;
          if (un > 0) {
            const f = Math.min(1, (r - (R - BANDA)) / BANDA) * un / r;
            u.x -= f * x; u.y -= f * y; u.z -= f * z;
          }
        }
      } else {
        u.set(0, 0, 0);
      }

      if (this.reposo[i]) {
        if (!derecho) { this.reposo[i] = 0; continue; }
        const u2 = u.x * u.x + u.y * u.y + u.z * u.z;
        const umbral = 0.55 + this.fase[i] * 1.6;
        if (u2 < umbral * umbral) continue;
        this.reposo[i] = 0;
        V[k] = u.x; V[k + 1] = u.y + 0.5; V[k + 2] = u.z;
      }

      const ph = this.fase[i] * 40;
      const aleteo = 0.1 + this.iris[i] * 0.08;
      const fx = u.x + Math.sin(t * 2.3 + ph) * aleteo;
      const fz = u.z + Math.cos(t * 1.9 + ph * 1.3) * aleteo;
      const inv = 1 / this.tau[i];
      const vt = this.caida[i];

      let vx = V[k], vy = V[k + 1], vz = V[k + 2];
      vx += ((fx + gx * vt - vx) * inv + ax) * dt;
      vy += ((u.y + gy * vt - vy) * inv + ay) * dt;
      vz += ((fz + gz * vt - vz) * inv + az) * dt;

      const xPrev = x, yPrev = y, zPrev = z;
      x += vx * dt; y += vy * dt; z += vz * dt;

      // pared de vidrio
      const r2 = x * x + y * y + z * z;
      if (r2 > R2) {
        const r = Math.sqrt(r2);
        const nx = x / r, ny = y / r, nz = z / r;
        x = nx * R; y = ny * R; z = nz * R;
        const vn = vx * nx + vy * ny + vz * nz;
        if (vn > 0) { vx -= 1.5 * vn * nx; vy -= 1.5 * vn * ny; vz -= 1.5 * vn * nz; }
        vx *= 0.85; vy *= 0.85; vz *= 0.85;
      }

      const rr = Math.hypot(x, z);
      // suelo (plataforma o cubierta del carrusel)
      const suelo = c.sueloY(rr);
      if (y < suelo) {
        y = suelo;
        if (derecho && vx * vx + vy * vy + vz * vz < 9) {
          this.reposo[i] = 1;
          vx = vy = vz = 0;
        } else if (vy < 0) {
          vy = -vy * 0.2;
        }
      }

      // techo y friso del carrusel (sólido entre techoInfY y la superficie del techo)
      if (rr < c.radioTecho && y > c.techoInfY) {
        const techo = c.techoY(x, z);
        if (y < techo) {
          if (c.techoY(xPrev, zPrev) === -Infinity) {
            // entró por el costado: se queda fuera del friso
            x = xPrev; z = zPrev;
            vx *= -0.2; vz *= -0.2;
          } else if (yPrev <= c.techoInfY + 0.02) {
            y = c.techoInfY - 0.01;
            if (vy > 0) vy = -vy * 0.3;
          } else {
            y = techo;
            if (derecho && vx * vx + vy * vy + vz * vz < 9) {
              this.reposo[i] = 1;
              vx = vy = vz = 0;
            } else if (vy < 0) {
              vy = -vy * 0.2;
            }
          }
        }
      }

      // salvaguarda: si algo salió mal (NaN, se escapó del vidrio), se recoloca
      if (!(x * x + y * y + z * z < R2 * 1.05) || !(vx * vx + vy * vy + vz * vz < 2500)) {
        this._colocarAlAzar(i);
        V[k] = V[k + 1] = V[k + 2] = 0;
        this.reposo[i] = 0;
        continue;
      }

      P[k] = x; P[k + 1] = y; P[k + 2] = z;
      V[k] = vx; V[k + 1] = vy; V[k + 2] = vz;
    }
  }
}

/** Nieve lenta en el fondo de la escena (fuera del globo). */
export class NieveAmbiente {
  constructor(cantidad = 650) {
    this.n = cantidad;
    this.pos = new Float32Array(cantidad * 3);
    this.vel = new Float32Array(cantidad);
    this.fase = new Float32Array(cantidad);
    for (let i = 0; i < cantidad; i++) {
      this.pos[i * 3] = (Math.random() * 2 - 1) * 60;
      this.pos[i * 3 + 1] = Math.random() * 50 - 2;
      this.pos[i * 3 + 2] = -70 + Math.random() * 74;
      this.vel[i] = 1.6 + Math.random() * 2.6;
      this.fase[i] = Math.random() * 100;
    }
    const g = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.pos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr);
    const m = new THREE.PointsMaterial({
      size: 0.55, map: texturaCopo(), transparent: true, opacity: 0.55,
      depthWrite: false, sizeAttenuation: true, color: 0xdfe6f5
    });
    this.objeto = new THREE.Points(g, m);
    this.objeto.frustumCulled = false;
  }

  actualizar(dt, t) {
    const P = this.pos;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      P[k] += Math.sin(t * 0.4 + this.fase[i]) * 0.35 * dt;
      P[k + 1] -= this.vel[i] * dt;
      P[k + 2] += Math.cos(t * 0.3 + this.fase[i]) * 0.2 * dt;
      if (P[k + 1] < -2) {
        P[k + 1] = 48;
        P[k] = (Math.random() * 2 - 1) * 60;
      }
    }
    this.objeto.geometry.attributes.position.needsUpdate = true;
  }
}
