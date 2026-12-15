/*
 * Texturas procedurales (generadas en <canvas>, sin imágenes externas).
 */
import * as THREE from 'three';

function lienzo(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function aTextura(canvas, { srgb = false, repetir = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Metal cepillado: vetas horizontales (rugosidad + relieve). */
export function texturaCepillado() {
  const [c, g] = lienzo(1024, 1024);
  g.fillStyle = '#8a8a8a';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) {
    const y = Math.random() * 1024;
    const x = Math.random() * 1024 - 200;
    const largo = 150 + Math.random() * 700;
    const v = Math.floor(110 + Math.random() * 60);
    g.strokeStyle = `rgba(${v},${v},${v},${0.18 + Math.random() * 0.3})`;
    g.lineWidth = 0.6 + Math.random() * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + largo, y + (Math.random() - 0.5) * 2);
    g.stroke();
  }
  return aTextura(c, { repetir: true });
}

/**
 * Letras grabadas en el frente de la base.
 * Devuelve { mapa, relieve } para un plano de proporción 5:1.
 */
export function texturaGrabado(texto) {
  const W = 2048, H = 410;
  const fuente = `500 190px "Cinzel", "Trajan Pro", "Times New Roman", serif`;

  const dibujar = (g, color, dx, dy) => {
    g.font = fuente;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = '6px';
    g.fillStyle = color;
    g.fillText(texto, W / 2 + dx, H / 2 + dy);
  };

  // Color: borde inferior iluminado, borde superior en sombra, fondo del surco gris
  const [c1, g1] = lienzo(W, H);
  dibujar(g1, 'rgba(255,255,255,0.95)', 0, 4);
  dibujar(g1, 'rgba(60,63,70,1)', 0, -3);
  dibujar(g1, 'rgba(128,132,140,1)', 0, 0);

  // Relieve: blanco = superficie, negro = surco (suavizado)
  const [c2, g2] = lienzo(W, H);
  g2.fillStyle = '#fff';
  g2.fillRect(0, 0, W, H);
  g2.filter = 'blur(2px)';
  dibujar(g2, '#000', 0, 0);

  const mapa = aTextura(c1, { srgb: true });
  const relieve = aTextura(c2);
  return { mapa, relieve };
}

/** Volutas y arabescos para el friso y las molduras del carrusel. */
export function texturaOrnamento() {
  const [c, g] = lienzo(1024, 256);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 1024, 256);
  g.lineCap = 'round';
  const modulo = 128;
  for (let m = 0; m < 8; m++) {
    const cx = m * modulo + modulo / 2;
    // marco del medallón
    g.strokeStyle = '#e8e8e8';
    g.lineWidth = 7;
    g.beginPath();
    g.ellipse(cx, 128, 34, 46, 0, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(cx, 128, 24, 34, 0, 0, Math.PI * 2);
    g.stroke();
    // volutas a ambos lados
    for (const lado of [-1, 1]) {
      g.lineWidth = 5;
      g.beginPath();
      for (let k = 0; k <= 40; k++) {
        const a = k / 40 * Math.PI * 3.2;
        const r = 26 - k * 0.55;
        const x = cx + lado * (52 + Math.cos(a) * r * 0.7);
        const y = 128 + Math.sin(a) * r;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cx + lado * 36, 70);
      g.quadraticCurveTo(cx + lado * 64, 40, cx + lado * 62, 90);
      g.moveTo(cx + lado * 36, 186);
      g.quadraticCurveTo(cx + lado * 64, 216, cx + lado * 62, 166);
      g.stroke();
    }
    // perlas
    g.fillStyle = '#f0f0f0';
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.arc(m * modulo + 8 + k * 22, 18, 5, 0, Math.PI * 2);
      g.arc(m * modulo + 8 + k * 22, 238, 5, 0, Math.PI * 2);
      g.fill();
    }
  }
  return aTextura(c, { repetir: true });
}

/**
 * Un panel barroco del friso (se repite entre cada par de barras).
 * Claro = relieve. El borde inferior acompaña el arco del friso.
 * @param {number} arcoRel  altura del arco respecto a la altura del friso
 */
export function texturaFrisoBarroco(arcoRel = 0.2) {
  const W = 1024, H = 456;
  const [c, g] = lienzo(W, H);
  g.fillStyle = '#767676';
  g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.shadowColor = '#ffffff';

  const trazo = (ancho, color, desenfoque, fn) => {
    g.save();
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = ancho;
    g.shadowBlur = desenfoque;
    g.beginPath();
    fn();
    g.stroke();
    g.restore();
  };

  // moldura superior
  trazo(18, '#d8d8d8', 6, () => { g.moveTo(0, 22); g.lineTo(W, 22); });
  trazo(6, '#bdbdbd', 3, () => { g.moveTo(0, 48); g.lineTo(W, 48); });

  // cordón que sigue el arco inferior
  const yArco = (f) => H - 26 - arcoRel * H * Math.sin(Math.PI * f);
  trazo(14, '#d0d0d0', 6, () => {
    for (let i = 0; i <= 64; i++) {
      const f = i / 64;
      i ? g.lineTo(f * W, yArco(f)) : g.moveTo(0, yArco(0));
    }
  });

  const cx = W / 2, cy = H * 0.43;
  // medallón ovalado central con perlas
  trazo(16, '#f2f2f2', 8, () => g.ellipse(cx, cy, 66, 84, 0, 0, Math.PI * 2));
  trazo(6, '#cfcfcf', 4, () => g.ellipse(cx, cy, 46, 62, 0, 0, Math.PI * 2));
  g.save();
  g.fillStyle = '#a8a8a8';
  g.beginPath();
  g.ellipse(cx, cy, 40, 56, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // remate superior (concha) e inferior
  trazo(9, '#e8e8e8', 5, () => {
    for (let k = -3; k <= 3; k++) {
      g.moveTo(cx, cy - 86);
      g.lineTo(cx + k * 16, cy - 128 + Math.abs(k) * 6);
    }
  });
  trazo(10, '#e0e0e0', 5, () => {
    g.moveTo(cx - 34, cy + 92);
    g.quadraticCurveTo(cx, cy + 130, cx + 34, cy + 92);
  });

  // volutas en C y hojas de acanto a ambos lados
  for (const s of [-1, 1]) {
    // voluta grande
    trazo(12, '#efefef', 7, () => {
      for (let k = 0; k <= 60; k++) {
        const a = (k / 60) * Math.PI * 3.1;
        const r = 54 - k * 0.75;
        const x = cx + s * (150 + Math.cos(a) * r);
        const y = cy - 8 + Math.sin(a) * r * 0.9;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
    });
    // brazo que une medallón y voluta
    trazo(11, '#e6e6e6', 6, () => {
      g.moveTo(cx + s * 70, cy - 30);
      g.bezierCurveTo(cx + s * 110, cy - 110, cx + s * 190, cy - 100, cx + s * 205, cy - 30);
      g.moveTo(cx + s * 70, cy + 30);
      g.bezierCurveTo(cx + s * 120, cy + 100, cx + s * 210, cy + 80, cx + s * 220, cy + 20);
    });
    // hojas de acanto
    for (let k = 0; k < 5; k++) {
      const bx = cx + s * (230 + k * 46);
      const by = cy - 10 + (k % 2 ? 18 : -18);
      trazo(9, '#dedede', 5, () => {
        g.moveTo(bx - s * 30, by + 22);
        g.quadraticCurveTo(bx + s * 6, by - 46, bx + s * 34, by - 8);
        g.quadraticCurveTo(bx + s * 10, by - 2, bx - s * 4, by + 16);
      });
    }
    // roseta en el extremo (sobre la barra)
    const rx = s < 0 ? 0 : W, ry = H * 0.36;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      trazo(10, '#ececec', 5, () => {
        g.moveTo(rx + Math.cos(a) * 12, ry + Math.sin(a) * 12);
        g.lineTo(rx + Math.cos(a) * 34, ry + Math.sin(a) * 34);
      });
    }
    trazo(10, '#f4f4f4', 5, () => g.arc(rx, ry, 12, 0, Math.PI * 2));
  }

  const t = aTextura(c, { repetir: true });
  return t;
}

/**
 * Cara de la cartela hexagonal del frente con el texto.
 * @returns {{mapa: THREE.Texture, relieve: THREE.Texture}}
 */
export function texturaCartela(perimetro) {
  const S = 768;
  const [c, g] = lienzo(S, S);
  g.fillStyle = '#9a9a9a';
  g.fillRect(0, 0, S, S);
  const camino = (escala) => {
    g.beginPath();
    perimetro.forEach(([x, y], i) => {
      const px = S / 2 + x * escala, py = S / 2 - y * escala;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    });
    g.closePath();
  };
  g.lineJoin = 'round';
  g.shadowColor = '#ffffff';
  // marcos concéntricos
  g.shadowBlur = 8;
  g.strokeStyle = '#f0f0f0';
  g.lineWidth = 22;
  camino(300);
  g.stroke();
  g.lineWidth = 8;
  g.strokeStyle = '#d6d6d6';
  camino(250);
  g.stroke();
  // perlas en el marco
  g.fillStyle = '#ececec';
  for (let i = 0; i < perimetro.length; i += 3) {
    const [x, y] = perimetro[i];
    g.beginPath();
    g.arc(S / 2 + x * 275, S / 2 - y * 275, 7, 0, Math.PI * 2);
    g.fill();
  }
  // texto en tres líneas
  g.shadowBlur = 4;
  g.fillStyle = '#f6f6f6';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '600 96px "Cinzel", "Times New Roman", serif';
  g.fillText('MERRY', S / 2, S / 2 - 100);
  g.font = '600 84px "Cinzel", "Times New Roman", serif';
  g.fillText('GO', S / 2, S / 2 + 2);
  g.font = '600 96px "Cinzel", "Times New Roman", serif';
  g.fillText('ROUND', S / 2, S / 2 + 104);
  const relieve = aTextura(c);
  const mapa = aTextura(c, { srgb: true });
  return { mapa, relieve };
}

/** Estrías verticales (columna central). */
export function texturaEstrias() {
  const [c, g] = lienzo(512, 16);
  const img = g.createImageData(512, 16);
  for (let x = 0; x < 512; x++) {
    const v = Math.round(128 + 110 * Math.cos((x / 512) * Math.PI * 2 * 16));
    for (let y = 0; y < 16; y++) {
      const i = (y * 512 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return aTextura(c, { repetir: true });
}

/** Purpurina asentada (para el suelo interior del globo). */
export function texturaPurpurina() {
  const [c, g] = lienzo(1024, 1024);
  g.fillStyle = '#b9bcc2';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26000; i++) {
    const v = 150 + Math.random() * 105;
    const tinte = Math.random();
    const r = v + (tinte < 0.1 ? 30 : 0), gg = v + (tinte > 0.9 ? 25 : 0), b = v + 10;
    g.fillStyle = `rgb(${Math.min(255, r)},${Math.min(255, gg)},${Math.min(255, b)})`;
    const s = Math.random() < 0.85 ? 1.5 : 3;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, s, s);
  }
  return aTextura(c, { srgb: true, repetir: true });
}

/** Pizarra oscura para la bandeja. */
export function texturaPizarra() {
  const [c, g] = lienzo(1024, 1024);
  g.fillStyle = '#3a3d43';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) {
    const v = 40 + Math.random() * 40;
    g.fillStyle = `rgba(${v},${v + 2},${v + 6},${Math.random() * 0.5})`;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 18, 1 + Math.random() * 2);
  }
  return aTextura(c, { srgb: true, repetir: true });
}

/** Fondo: degradado nocturno. */
export function texturaFondo() {
  const [c, g] = lienzo(64, 1024);
  const grad = g.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, '#0b0d13');
  grad.addColorStop(0.55, '#141721');
  grad.addColorStop(1, '#07080b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 1024);
  return aTextura(c, { srgb: true });
}

/** Sprite circular suave (copos del fondo). */
export function texturaCopo() {
  const [c, g] = lienzo(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return aTextura(c, { srgb: true });
}
