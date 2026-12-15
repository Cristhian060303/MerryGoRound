# Merry Go Round · Snow Globe Music Box — simulación 3D

Simulación web interactiva del globo de nieve con caja musical «Merry Go Round»
(base plateada cepillada, carrusel plateado dentro del vidrio con purpurina y llave mariposa debajo).
Las proporciones se midieron en las fotos del producto: el globo es 1,2 veces más ancho que la base.

## Cómo abrirlo

1. Haz doble clic en **`iniciar.bat`** (necesita Python o Node.js instalado).
2. Se abre `http://localhost:8080` en tu navegador.

> Abrir `index.html` directamente no funciona: los navegadores bloquean los módulos
> JavaScript en páginas `file://`. Se necesita conexión a internet la primera vez
> (Three.js y las fuentes se cargan desde CDN).

## Qué se puede hacer

| Acción | Cómo |
|---|---|
| Dar cuerda | Gira la llave de la barra inferior **en sentido horario** (arrastrando en círculo), mantenla pulsada, usa la rueda del ratón sobre ella o mantén la tecla **C** |
| Agitar el globo | Arrastra el globo con el ratón o el dedo, pulsa **Agitar**, haz doble clic sobre él, pulsa **Espacio** o sacude el móvil |
| Ver la llave real | **Ver la llave** (tecla **V**): voltea el globo para ver la base por debajo |
| Girar la vista | Arrastra el fondo |
| Acercar / alejar | Botones **+** y **−** de la derecha (mantener pulsado = continuo), teclas **+** / **−**, rueda del ratón o pellizco (también empezando sobre el globo) |
| Silenciar | **Sonido** (tecla **M**) |

La caja se comporta como una de verdad: 8 vueltas de llave dan unos 2 minutos de música,
el trinquete hace clic al dar cuerda, tiene tope, y al final la melodía se frena hasta pararse
(el tono se mantiene; solo baja el tempo).

## La melodía

Suena la **grabación real de la caja** (`audio/merry-go-round.wav`): un ciclo exacto de 13,48 s
recortado de tu grabación, unido sin cortes, sin el ruido grave de fondo y normalizado
(detalles en `audio/LEEME.txt`).

- A velocidad normal se reproduce en bucle exacto a la muestra (Web Audio).
- Al acabarse la cuerda, la grabación se divide en cada nota y los trozos se van espaciando:
  las notas llegan más tarde pero **conservan su tono**, como en una caja de verdad.
- En *Ajustes → Melodía* puedes cambiar a la caja sintetizada (un vals original de ejemplo,
  editable en `js/melodia.js`) o cargar otro audio.

El audio de la canción tiene derechos de autor: es para uso personal; no lo publiques sin permiso.

## Estructura

```
index.html          interfaz y mapa de importación (Three.js 0.170 desde CDN)
css/estilos.css     estilos
js/main.js          escena, luces, cámara, física de sacudir/voltear, mecanismo de cuerda, bucle
js/globo.js         modelo 3D (base, vidrio, techo ondulado, friso barroco, cartela, columna, llave)
js/caballo.js       caballos esculpidos (campos de distancia)
js/sdf.js           modelado orgánico: primitivas SDF + mallado «surface nets»
js/nieve.js         simulación de nieve y purpurina (fluido + gravedad + asentamiento)
js/cajaMusical.js   sonido: síntesis de caja musical, reverberación, trinquete, audio externo
js/melodia.js       melodía editable
js/interfaz.js      llave interactiva, botones, ajustes, atajos, arrastrar y soltar
js/texturas.js      texturas procedurales (metal cepillado, grabado, ornamentos…)
js/almacen.js       guarda el audio cargado (IndexedDB)
servidor.py         servidor local con tipos MIME correctos
iniciar.bat         lanzador para Windows
```

En la consola del navegador está `window.snowGlobe` para experimentar
(p. ej. `snowGlobe.darCuerda(50)` o `snowGlobe.agitar(2)`).
