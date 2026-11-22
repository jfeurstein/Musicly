# Musicly

Aplicación de escritorio para **Linux** diseñada para practicar mecanografía al ritmo de canciones de YouTube usando subtítulos sincronizados y respaldo automático con **LRCLIB**.

## Características

- **Logo e identidad propios**: Teclado con clave de sol arriba e interfaz moderna para Linux.
- **Dos temas completos**:
  - **Tema oscuro**: Primario `#0F172A`, Secundario `#94A3B8`, Terciario `#10B981`.
  - **Tema blanco**: Primario `#F3F4F6`, Secundario `#4B5563`, Terciario `#2563EB`.
- **Animaciones táctiles**: Botones que crecen al pasar el cursor y se hunden suavemente al hacer clic, transiciones entre versos y cursor animado.
- **Limpieza inteligente de letras**: Ignora notas musicales (`♪`, `♫`, `♬`), ruidos de fondo y ecos entre paréntesis o corchetes `(...)` / `[...]`, respetando siempre mayúsculas, apóstrofes, acentos, comas, puntos y signos.
- **YouTube + LRCLIB listos en paralelo**: Al pegar un enlace de YouTube se cargan los subtítulos del video y al mismo tiempo se busca la letra sincronizada en **LRCLIB** usando el título de la canción, activándola automáticamente si el video no cuenta con subtítulos o permitiéndote alternar entre ambas fuentes con un clic.
- **Modo Karaoke**: Espera al final de cada frase, pausa automáticamente el video si aún no terminas de escribirla y reanuda automáticamente en cuanto completas la última letra.
- **Saltar intros y pausas largas**: Botón flotante (`Tab`) y modo de salto automático para omitir intros o silencios largos entre versos.
- **Barra horizontal inferior**: Acceso rápido con iconos para seleccionar video, reiniciar canción, cambiar fuente de letra (YouTube / LRCLIB), saltar intros, personalizar fuente y tamaño, cambiar idioma (ES / EN), cambiar tema y ajustar velocidad/opciones.

## Requisitos en Linux

- **Node.js 20+** y **npm**
- *(Opcional)* `yt-dlp` instalado en el sistema como extractor adicional de subtítulos de YouTube.

## Instalación y ejecución

```bash
npm install
npm start
```

> **Nota para npm 12+**: Si npm bloquea el script `postinstall` de Electron, aprueba la descarga del binario con:
> ```bash
> npm install-scripts approve electron
> npm rebuild electron
> ```
> También puedes ejecutar la interfaz local directamente en tu navegador con:
> ```bash
> npm run web
> ```

### Instalar acceso directo en el menú de aplicaciones de Linux

```bash
chmod +x scripts/install-desktop.sh
./scripts/install-desktop.sh
```

### Empaquetar para Linux (`.AppImage` y `.deb`)

```bash
npm run build:linux
```

## Pruebas

```bash
npm test
```
