# Panel de edición

Un panel en tu compu para trabajar con Claude como si fuera tu editor:

1. **Nuevo pedido**: elegís la carpeta con los videos en crudo (todos o algunos), un estilo de referencia, la sesión de Claude (nueva o una anterior) y escribís o dictás qué querés.
2. Apretás **Mandar a Claude**: arranca solo, ves en vivo lo que va haciendo y los videos te aparecen en **Revisión**.
3. **Revisás**: pausás en el momento justo, dibujás encima, comentás por minuto o por tramo, y marcás ✓ Bien / ✗ Mal.
4. **Aprobado** o **Hacer de nuevo**. Claude lee tus comentarios y te devuelve la v2.
5. Los aprobados se copian a `videos/aprobados/`, listos para subir.

En **Estilos** guardás carpetas de referencias ("Anuncios Cyber", "Podcast", "Reels rápidos"…) y las cambiás en cada pedido.

---

## La forma fácil (doble clic)

1. **Una sola vez**: doble clic en `INSTALAR (Mac).command` o `INSTALAR (Windows).bat`. Instala todo solo y al final te pide iniciar sesión en Claude.
2. **Cada vez que lo uses**:
   - **Mac**: doble clic en la app **Panel de edición**. Abre el panel en el navegador sin ventanas negras. Se apaga con el botón **Apagar** del panel. La app tiene que quedar dentro de esta carpeta.
   - **Windows**: doble clic en `ABRIR PANEL (Windows).bat`.

Si la compu no te deja abrir el archivo, mirá `LEEME PRIMERO.txt`.

Lo que sigue es la instalación paso a paso, por si preferís hacerla a mano.

## Instalación a mano (una sola vez)

Necesitás tres cosas en tu compu: **Node.js**, **ffmpeg** y **Claude Code**.

### Mac

1. Instalá Node.js desde https://nodejs.org (botón "LTS").
2. Abrí la app **Terminal** y pegá esto para instalar Homebrew (si no lo tenés):
   ```bash
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```
3. Instalá ffmpeg:
   ```bash
   brew install ffmpeg
   ```

### Windows

1. Instalá Node.js desde https://nodejs.org (botón "LTS").
2. Abrí **PowerShell** e instalá ffmpeg:
   ```bash
   winget install ffmpeg
   ```

### Bajar el panel

Descomprimí el archivo `panel-de-edicion.zip` donde quieras (por ejemplo en Documentos). Queda una carpeta `panel-de-edicion`.

Para abrir la Terminal **dentro de esa carpeta**:
- **Mac**: abrí Terminal, escribí `cd ` (con un espacio al final), arrastrá la carpeta a la ventana y apretá Enter.
- **Windows**: abrí la carpeta en el Explorador, hacé clic en la barra de dirección de arriba, escribí `powershell` y apretá Enter.

Todos los comandos de esta guía se escriben ahí.

> ¿Tenés acceso al repositorio de GitHub? También podés bajarlo con
> `git clone -b claude/awesome-ritchie-kkyd36 https://github.com/NachBotas/App-de-edici-n.git`

### Claude Code

Instalá Claude Code para la terminal (instrucciones en https://claude.com/claude-code) e iniciá sesión una vez con tu cuenta de Claude, escribiendo `claude` en la Terminal. El panel lo usa para editar en automático con **tu plan de Claude**: no hace falta clave de API ni se paga nada aparte.

Claude lee el archivo `CLAUDE.md` de esta carpeta y ya sabe cómo funciona todo el circuito.

### Subtítulos: instalar Whisper

Whisper es un programa gratis que escucha el video y escribe lo que se dice, con el tiempo exacto de cada palabra. Claude lo usa para hacer subtítulos y para encontrar dónde cortar. Corre en tu compu, sin pagar nada. Es opcional: sin Whisper el panel funciona igual, pero Claude no puede hacer subtítulos.

**Mac** (con Homebrew, que ya instalaste para ffmpeg):

```bash
brew install openai-whisper
```

**Windows**:

1. Instalá Python desde https://www.python.org/downloads/. En la primera pantalla del instalador **tildá "Add python.exe to PATH"** antes de tocar "Install Now".
2. Cerrá y volvé a abrir PowerShell, y escribí:
   ```bash
   pip install -U openai-whisper
   ```

La instalación tarda unos minutos. La primera vez que Claude transcriba, Whisper baja su "modelo de idioma" (unos 500 MB); después ya no hace falta internet para transcribir.

### Revisar que esté todo

```bash
npm run verificar
```

Te dice qué está instalado y, si falta algo, cómo instalarlo.

---

## Uso diario

Prendé el panel (dejá esa ventana abierta mientras trabajás):

```bash
npm start
```

Abrí http://localhost:4321 en el navegador.

- **Mandar trabajo**: armá un **Nuevo pedido**, elegí la sesión y apretá **Mandar a Claude**.
- **Correcciones**: cuando marques videos con **Hacer de nuevo**, en Revisión aparece **Mandar correcciones a Claude**.
- **Sesión nueva o anterior**: con una sesión anterior, Claude sigue la conversación donde la dejó y se acuerda de lo que hablaron (ideal para un mismo cliente o estilo). Ponele nombre a las sesiones nuevas para encontrarlas fácil.
- Mientras trabaja, abajo a la derecha ves qué está haciendo y lo podés **frenar**.

Cuando Claude trabaja en automático solo puede usar ffmpeg y las herramientas del panel. Trabaja en esta carpeta y lee las carpetas de crudos y referencias que elegiste (tiene indicado no modificar tus crudos). Todo lo demás se le niega solo. La lista de permisos está en `config/permisos-claude.json`.

Si preferís hacerlo a mano, abrí Claude Code en esta carpeta y decile *"Hacé los pedidos pendientes del panel"* o *"Corregí lo que marqué en el panel"*.

¿Querés probarlo sin videos propios? Corré `npm run demo` y aparecen videos de prueba.

## Pasárselo a otra persona

Cualquiera puede instalarlo siguiendo esta misma guía. Cada persona usa **su propia cuenta de Claude** y tiene sus propios videos, comentarios y estilos: no se comparte nada entre compus.

### Atajos del revisor

| Tecla | Qué hace |
|---|---|
| Espacio | Play / pausa |
| ← → | Un cuadro atrás / adelante (Shift: 1 segundo) |
| I / O | Marcar entrada / salida de un tramo |
| C | Escribir comentario |
| V E R A P T | Cursor, círculo, rectángulo, flecha, lápiz, texto |
| Ctrl + Enter | Enviar comentario |

El botón 🎤 dicta por voz (en Chrome o Edge).

---

## Carpetas

```
videos/
  crudos/      ← podés dejar acá tus crudos (o usar cualquier carpeta de tu compu)
  revision/    ← acá deja Claude los videos editados (una subcarpeta por proyecto)
  aprobados/   ← copia de lo que aprobaste
ediciones/     ← cómo armó Claude cada video (para corregir rápido)
data/          ← comentarios, estados y análisis de estilos
```

Tus videos y comentarios **no se suben a GitHub**: quedan solo en tu compu.
