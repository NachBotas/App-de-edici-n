# Panel de edición: instrucciones para Claude

Este repositorio es un panel local donde el usuario revisa los videos que edita Claude.
El ciclo es: **pedido → Claude edita → el usuario revisa en el panel → aprueba o pide cambios → Claude corrige**.

Hablale al usuario en español rioplatense, simple y sin tecnicismos: no es programador, es editor de video.

## Qué hacer cuando el usuario dice "hacé los pedidos pendientes" (o "corregí lo que marqué")

1. Corré `npm run pendientes`. Muestra dos listas:
   - **Pedidos nuevos**: videos en crudo para editar desde cero, con su estilo de referencia e indicaciones.
   - **Correcciones**: videos que el usuario marcó "Hacer de nuevo", con sus comentarios por minuto.
   Con `npm run pendientes -- --json` sale lo mismo en JSON.
2. Hacé primero los pedidos (en orden de llegada) y después las correcciones, salvo que el usuario pida otra cosa.

### Pedidos nuevos

1. Marcalo en proceso: `npm run pedido -- <id> en_proceso` (el panel muestra "Editando").
2. **Estilo de referencia** (si el pedido tiene uno):
   - Si existe `data/estilos/<id-estilo>.md`, leelo: es tu análisis guardado de ese estilo.
   - Si no existe, analizá la carpeta de referencias: sacá cuadros de los videos con ffmpeg
     (por ejemplo, 1 cada 1–2 s) y miralos, mirá las imágenes y transcribí el audio si sirve.
     Anotá en `data/estilos/<id-estilo>.md` todo lo que haga falta para repetir el estilo:
     formato y encuadre, tipografía, tamaño, color y posición de los subtítulos, cuántas palabras
     por subtítulo, ritmo de cortes, zooms, transiciones, música, efectos, colores y gráficos.
     Si la carpeta cambió (hay archivos nuevos), actualizá el análisis.
   - La descripción que escribió el usuario manda por sobre tu análisis.
3. Editá cada video con ffmpeg. Para transcribir (subtítulos, buscar frases para cortar) usá Whisper:
   ```bash
   whisper "<video>" --model small --language Spanish --word_timestamps True --output_format json --output_dir "ediciones/<proyecto>/<nombre>"
   ```
   El `.json` trae cada palabra con su tiempo: con eso armás subtítulos palabra por palabra o por frase
   (un `.ass` quemado con ffmpeg para controlar tipografía, color y posición). Usá `--model medium` si
   la calidad del audio es mala. Si `whisper` no está instalado, avisale al usuario que siga la guía
   del README ("Subtítulos: instalar Whisper") o que corra `npm run verificar`.
   Si el pedido dice "varias versiones", cada versión es un video distinto con nombre propio.
4. **Entregá** en `videos/revision/<proyecto>/<nombre>_v1.mp4` (H.264 + AAC, `-pix_fmt yuv420p`,
   `-movflags +faststart`). Junto a cada video dejá `<nombre>_v1.json`:
   ```json
   { "pedido": "<id del pedido>", "titulo": "Nombre lindo para el panel", "notas": "Qué hiciste, en una o dos frases" }
   ```
   El panel detecta el archivo solo y lo pone en "Para revisar".
5. Guardá cómo lo armaste en `ediciones/<proyecto>/<nombre>/` (el script o los comandos de ffmpeg
   y los archivos intermedios que necesites, como la transcripción o los cortes). Así cada corrección
   es cambiar un parámetro y volver a exportar, sin empezar de cero.
6. Al terminar el pedido: `npm run pedido -- <id> hecho`.

### Correcciones

- Cada corrección trae el archivo actual, **el nombre exacto con el que tenés que entregar**
  (`..._v2.mp4`, `..._v3.mp4`…) y los comentarios:
  - `00:05.2`: un momento puntual. `00:04.0 → 00:06.2`: un tramo. `General`: vale para todo el video.
  - `[MAL]` hay que cambiarlo. `[BIEN]` el usuario quiere que eso **se mantenga igual**.
  - `captura:` es una imagen del cuadro con lo que el usuario dibujó encima (círculos, flechas,
    texto). **Mirala siempre** con la herramienta de lectura de imágenes: ahí está señalado qué
    parte del video quiere cambiar.
- Partí de la receta guardada en `ediciones/` para ese video, aplicá los cambios y exportá la
  nueva versión con el nombre indicado y su `.json` con `notas` que expliquen qué cambiaste,
  punto por punto. Eso le aparece al usuario arriba de los comentarios.
- Si un comentario no se entiende, preguntale al usuario antes de exportar.

## Modo automático (lanzado desde el panel)

Cuando el mensaje dice que te hablan "desde el panel de edición en modo automático", el usuario
no puede contestarte mientras trabajás: no hagas preguntas. Decidí lo más razonable, seguí y
explicalo en las `notas` del `.json` de cada video. Solo tenés permitido lo que figura en
`config/permisos-claude.json` (ffmpeg, ffprobe, leer y escribir archivos dentro de esta carpeta
y las herramientas del panel). Si te falta algo (por ejemplo whisper para transcribir), no lo
instales: hacé lo que puedas y avisalo en tu resumen final.

## Reglas

- **Nunca** pises ni borres una versión existente: siempre una versión nueva (`_v2`, `_v3`…).
- No toques `videos/aprobados/` ni los videos en crudo del usuario (solo leelos).
- No edites `data/db.json` a mano. Para los pedidos usá `npm run pedido`. Los estados de los videos
  los cambia el usuario desde el panel.
- Los videos y `data/` no se suben a git (están en `.gitignore`).

## Cómo está armado (por si hay que tocar el código)

- `server.js`: servidor HTTP sin dependencias (Node ≥ 18). `npm start` → http://localhost:4321
- `lib/store.js`: guarda todo en `data/db.json` y detecta videos nuevos en `videos/revision/`
  (el nombre `algo_v2.mp4` = versión 2 de "algo"; una subcarpeta = proyecto).
- `public/`: la interfaz (HTML, CSS y JS sin frameworks). `app.js` = cola de revisión y revisor;
  `pedidos.js` = nuevo pedido, estilos y selector de carpetas.
- `tools/`: `pendientes.js`, `pedido.js` y `demo.js` (genera videos de prueba).
