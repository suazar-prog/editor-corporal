# Editor corporal de vídeo

App web instalable para retocar la forma del cuerpo y la definición muscular en un vídeo. El vídeo se procesa en el propio dispositivo y no se sube a ningún servidor.

- `index.html`: interfaz
- `engine.js`: relieves de músculo, sombreadores WebGL y seguimiento de movimiento
- `body.js`: reconoce el esqueleto y pega cada edición a su parte del cuerpo
- `pose/`: detector de pose incluido (ver `LICENCIAS.md`)
- `hero.js` y `hero/`: portada con el cuerpo iluminado en tiempo real (ver `LICENCIA.md`)
- `wait.js`: pantalla de carga
- `foto.js` y `foto-ui.js`: foto con IA. La foto se envía a OpenAI con la clave del usuario, que se guarda solo en su móvil; la app encaja el cuerpo nuevo sobre la foto original y conserva su cara y su fondo. Para el pelo solo se envía un primer plano de la cabeza y solo se pega el pelo nuevo. También hay una vía gratuita que pasa la foto por la app de ChatGPT del usuario y encaja el resultado al volver. No hay ninguna clave en este repositorio.
- `app.js`: herramientas, historial de deshacer y exportación
- `sw.js`, `manifest.webmanifest`: instalación y uso sin conexión

No necesita compilación. Se publica con GitHub Pages desde la rama `main`, carpeta raíz.
