# Panel de edición

Un panel en tu compu para trabajar con Claude como si fuera tu editor:

1. **Nuevo pedido**: elegís la carpeta con los videos en crudo (todos o algunos), un estilo de referencia y escribís o dictás qué querés.
2. **Claude edita** y los videos te aparecen solos en **Revisión**.
3. **Revisás**: pausás en el momento justo, dibujás encima, comentás por minuto o por tramo, y marcás ✓ Bien / ✗ Mal.
4. **Aprobado** o **Hacer de nuevo**. Claude lee tus comentarios y te devuelve la v2.
5. Los aprobados se copian a `videos/aprobados/`, listos para subir.

En **Estilos** guardás carpetas de referencias ("Anuncios Cyber", "Podcast", "Reels rápidos"…) y las cambiás en cada pedido.

---

## Instalación (una sola vez)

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

En la Terminal (o PowerShell):

```bash
git clone https://github.com/NachBotas/App-de-edici-n.git
```

```bash
cd App-de-edici-n
```

Si no tenés `git`, en GitHub tocá **Code → Download ZIP** y descomprimilo.

### Claude Code

Instalá Claude Code (la app de escritorio de Claude, pestaña **Code**, o la terminal) y abrilo **en la carpeta `App-de-edici-n`**. Claude lee el archivo `CLAUDE.md` y ya sabe cómo funciona todo el circuito.

---

## Uso diario

Prendé el panel (dejá esa ventana abierta mientras trabajás):

```bash
npm start
```

Abrí http://localhost:4321 en el navegador.

Para mandar trabajo, armá un **Nuevo pedido** en el panel y después decile a Claude:

> Hacé los pedidos pendientes del panel

Cuando marques videos con **Hacer de nuevo**, decile:

> Corregí lo que marqué en el panel

¿Querés probarlo sin videos propios? Corré `npm run demo` y aparecen videos de prueba.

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
