# Musicly

Aplicación web para practicar mecanografía al ritmo de canciones de YouTube usando subtítulos sincronizados y respaldo automático con **LRCLIB**.

- **Página web en línea (GitHub Pages)**: https://jfeurstein.github.io/Musicly/
- **Modo local sin dependencias** (incluye extracción directa de subtítulos de YouTube + LRCLIB): solo requiere Node.js, **sin Electron ni `npm install`**.

## Características

- **Logo e identidad propios**: Teclado con clave de sol arriba e interfaz adaptable.
- **Dos temas completos**:
  - **Tema oscuro**: Primario `#0F172A`, Secundario `#94A3B8`, Terciario `#10B981`.
  - **Tema blanco**: Primario `#F3F4F6`, Secundario `#4B5563`, Terciario `#2563EB`.
- **Animaciones táctiles**: Botones que crecen al pasar el cursor y se hunden al hacer clic, transiciones entre frases y cursor animado.
- **Limpieza inteligente de letras**: Ignora notas musicales (`♪`, `♫`, `♬`), ruidos de fondo y ecos entre paréntesis o corchetes `(...)` / `[...]`, respetando mayúsculas, apóstrofes, acentos, comas y puntos.
- **Subtítulos de YouTube + LRCLIB**: Busca automáticamente en **LRCLIB** con el título de YouTube (y extrae subtítulos directos de YouTube al ejecutar localmente), además de permitir importar archivos `.lrc`, `.srt` o `.vtt`.
- **Modo Karaoke**: Pausa automáticamente al terminar cada frase hasta que termines de escribirla y reanuda automáticamente al completarla.
- **Saltar intros y pausas largas**: Botón flotante (`Tab`) y opción de salto automático.
- **Barra horizontal inferior**: Accesos rápidos para seleccionar video, reiniciar canción, cambiar fuente de letra, saltar intros, personalizar fuente y tamaño, cambiar idioma (`ES` / `EN`), cambiar tema y ajustar velocidad/opciones.

## Uso

### Opción 1: Abrir directamente en la web (sin instalar nada)

Abre **https://jfeurstein.github.io/Musicly/** en cualquier navegador.

### Opción 2: Ejecutar localmente en Linux (0 dependencias, incluye subtítulos directos de YouTube)

```bash
git clone https://github.com/jfeurstein/Musicly.git
cd Musicly
npm start
```

Esto inicia el servidor local con Node.js (sin instalar paquetes) y abre automáticamente Musicly en tu navegador.

### Acceso directo en el menú de aplicaciones de Linux (opcional)

```bash
./scripts/install-desktop.sh
```

## Pruebas

```bash
npm test
```
