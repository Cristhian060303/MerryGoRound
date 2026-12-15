/*
 * MELODÍA DE LA CAJA MUSICAL
 * ---------------------------------------------------------------
 * La melodía que trae este archivo es ORIGINAL (un vals de carrusel
 * de ejemplo) y NO es la canción «Merry Go Round».
 *
 * Para usar la melodía real tienes dos caminos:
 *   1) Lo más fiel: graba tu caja musical (o usa un audio que tengas)
 *      y cárgalo en Ajustes → «Cargar audio…», o guárdalo como
 *      audio/merry-go-round.mp3 (ver audio/LEEME.txt).
 *   2) Transcribir las notas aquí abajo (si tienes la partitura o la
 *      sacas de oído). La caja las tocará con su sonido sintetizado.
 *
 * FORMATO
 *   - Cada voz es un texto con notas separadas por espacios.
 *   - NOTA/duración  → la duración va en pulsos (negra = 1).
 *     Sin «/duración» la nota dura 1 pulso.   Ej:  E5/2  C#4/0.5  G4
 *   - «r» es un silencio:  r/2
 *   - Acordes con «+»:  E4+G4+B4/2
 *   - «|» es una barra de compás; solo ayuda a leer, se ignora.
 *   - Todas las voces suenan a la vez y deberían durar lo mismo.
 */

export const MELODIA = {
  nombre: 'Vals del carrusel (melodía original de ejemplo)',
  bpm: 116,            // pulsos por minuto (24 pulsos ≈ 12 s, como la caja real)
  voces: [
    // Melodía principal
    `E5/2 B4 | C5 E5 G5 | F#5/2 D5 | E5 D5 B4 |
     E5 G5 B5 | A5/2 G5/0.5 F#5/0.5 | F#5 A5 D#5 | E5/3`,

    // Bajos (tiempo fuerte de cada compás)
    `E3/3 | C3/3 | D3/3 | B2/3 |
     E3/3 | A2/3 | B2/3 | E3/3`,

    // Acompañamiento de vals (tiempos 2 y 3)
    `r G4+B4 G4+B4 | r E4+G4 E4+G4 | r F#4+A4 F#4+A4 | r D4+F#4 D4+F#4 |
     r G4+B4 G4+B4 | r C4+E4 C4+E4 | r D#4+A4 D#4+A4 | r G4 B4`
  ],
  volumenes: [1.0, 0.62, 0.42]
};

const SEMITONOS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Convierte "C#4" / "Bb3" en número MIDI (A4 = 69). */
export function notaAMidi(nombre) {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(nombre.trim());
  if (!m) throw new Error(`Nota no válida: «${nombre}»`);
  let s = SEMITONOS[m[1].toUpperCase()];
  if (m[2] === '#') s += 1;
  if (m[2] === 'b') s -= 1;
  return 12 * (parseInt(m[3], 10) + 1) + s;
}

/**
 * Convierte la definición de texto en una lista de eventos ordenados.
 * @returns {{eventos: {pulso:number, midi:number, vel:number}[], duracion:number, bpm:number}}
 */
export function parsearMelodia(def) {
  const eventos = [];
  let duracion = 0;

  def.voces.forEach((voz, i) => {
    const vol = def.volumenes?.[i] ?? 1;
    let pulso = 0;
    for (const token of voz.split(/\s+/)) {
      if (!token || token === '|') continue;
      const [cuerpo, durTxt] = token.split('/');
      const dur = durTxt ? parseFloat(durTxt) : 1;
      if (!(dur > 0)) throw new Error(`Duración no válida en «${token}»`);
      if (cuerpo.toLowerCase() !== 'r') {
        const notas = cuerpo.split('+');
        notas.forEach((n, k) => {
          // en acordes, las notas de abajo un poco más suaves
          const vel = vol * (notas.length > 1 ? 0.8 + 0.2 * (k / (notas.length - 1)) : 1);
          eventos.push({ pulso, midi: notaAMidi(n), vel });
        });
      }
      pulso += dur;
    }
    duracion = Math.max(duracion, pulso);
  });

  eventos.sort((a, b) => a.pulso - b.pulso || a.midi - b.midi);
  return { eventos, duracion, bpm: def.bpm };
}
