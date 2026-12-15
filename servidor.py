"""
Servidor local para la simulación del Snow Globe Music Box.
Uso:  python servidor.py [puerto]
Abre http://localhost:8080 en el navegador. Ctrl+C para detenerlo.
"""
import http.server
import os
import sys
import threading
import webbrowser

CARPETA = os.path.dirname(os.path.abspath(__file__))
PUERTO = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ABRIR = "--sin-navegador" not in sys.argv


class Manejador(http.server.SimpleHTTPRequestHandler):
    # Tipos MIME fijos: en Windows el registro a veces sirve .js como text/plain
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".ogg": "audio/ogg",
        ".wav": "audio/wav",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=CARPETA, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, formato, *args):
        pass


def main():
    servidor = None
    puerto = PUERTO
    for intento in range(10):
        try:
            servidor = http.server.ThreadingHTTPServer(("127.0.0.1", puerto), Manejador)
            break
        except OSError:
            puerto += 1
    if servidor is None:
        print("No se encontró un puerto libre.")
        sys.exit(1)

    url = f"http://localhost:{puerto}/"
    print(f"Snow Globe Music Box en {url}")
    print("Deja esta ventana abierta mientras lo usas. Ctrl+C para detener.")
    if ABRIR:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()


if __name__ == "__main__":
    main()
