import http.server
import json
import os
import socket
import threading
import time
import urllib.parse
import urllib.request

PORT = 8788
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ADRIANA_DIR = os.path.abspath(os.path.join(BASE_DIR, '..', 'adriana'))

STATE_LOCK = threading.Lock()
ACTIVE_EMERGENCY = None
CONNECTED_CLIENTS = {}  # cid -> last_seen_ts


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return '192.168.211.80'


LAN_IP = get_lan_ip()


def count_live_clients():
    now = time.time()
    stale = [k for k, ts in CONNECTED_CLIENTS.items() if now - ts > 12]
    for k in stale:
        CONNECTED_CLIENTS.pop(k, None)
    return len(CONNECTED_CLIENTS)


class BrigadaHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def translate_path(self, path):
        parsed = urllib.parse.urlparse(path).path
        if parsed == '/adriana' or parsed.startswith('/adriana/'):
            rel = parsed[len('/adriana'):].lstrip('/')
            if not rel:
                rel = 'index.html'
            return os.path.join(ADRIANA_DIR, rel.replace('/', os.sep))
        return super().translate_path(path)

    def log_message(self, format, *args):
        # Silencia logs repetitivos de polling para manter o log limpo
        if args and '/api/emergency/state' in str(args[0]):
            return
        super().log_message(format, *args)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/adriana':
            self.send_response(301)
            self.send_header('Location', '/adriana/')
            self.end_headers()
            return
        if parsed.path == '/api/emergency/state':
            qs = urllib.parse.parse_qs(parsed.query)
            cid = (qs.get('cid') or ['anon'])[0][:40]
            with STATE_LOCK:
                CONNECTED_CLIENTS[cid] = time.time()
                live_count = count_live_clients()
                payload = {
                    'active': ACTIVE_EMERGENCY,
                    'connectedDevices': live_count,
                    'lanUrl': f'http://{LAN_IP}:{PORT}/'
                }
            self._send_json(200, payload)
            return

        super().do_GET()

    def do_POST(self):
        global ACTIVE_EMERGENCY
        length = int(self.headers.get('Content-Length', 0))
        raw = self.rfile.read(length) if length > 0 else b'{}'

        if self.path == '/api/emergency/trigger':
            try:
                data = json.loads(raw.decode('utf-8'))
                with STATE_LOCK:
                    ACTIVE_EMERGENCY = {
                        'id': data.get('id') or f'emg-{int(time.time() * 1000)}',
                        'mode': data.get('mode', 'SIMULADO'),
                        'type': data.get('type', 'INCENDIO'),
                        'typeLabel': data.get('typeLabel', 'INCÊNDIO'),
                        'sectorId': data.get('sectorId', 'sec-aba'),
                        'sectorName': data.get('sectorName', 'Abastecimento'),
                        'nearestExit': data.get('nearestExit', 'Saída S3'),
                        'sound': data.get('sound', 'cbm_truck'),
                        'startedAt': int(time.time() * 1000)
                    }
                    live_count = count_live_clients()
                self._send_json(200, {'ok': True, 'active': ACTIVE_EMERGENCY, 'connectedDevices': live_count})
            except Exception as exc:
                self._send_json(400, {'ok': False, 'error': str(exc)})
            return

        if self.path == '/api/emergency/stop':
            with STATE_LOCK:
                ACTIVE_EMERGENCY = None
            self._send_json(200, {'ok': True})
            return

        if self.path == '/api/push-ntfy':
            try:
                data = json.loads(raw.decode('utf-8'))
                channel = str(data.get('channel', '')).strip()
                title = str(data.get('title', 'ALERTA BRIGADA EXPRESSO PLANALTO')).strip()
                message = str(data.get('message', 'Alerta de emergencia!')).strip()

                if not channel:
                    self._send_json(400, {'ok': False, 'error': 'Canal vazio'})
                    return

                qs = urllib.parse.urlencode({
                    'title': title,
                    'priority': 'urgent',
                    'tags': 'rotating_light,fire_engine'
                })
                url = f'https://ntfy.sh/{urllib.parse.quote(channel)}?{qs}'
                req = urllib.request.Request(
                    url,
                    data=message.encode('utf-8'),
                    method='POST',
                    headers={'User-Agent': 'BrigadaExpressoPlanalto/1.0'}
                )
                with urllib.request.urlopen(req, timeout=10) as resp:
                    status = resp.getcode()
                    body = resp.read().decode('utf-8', errors='replace')
                    self._send_json(200, {'ok': True, 'status': status, 'ntfy': body})
            except Exception as exc:
                self._send_json(502, {'ok': False, 'error': str(exc)})
            return

        self.send_error(404, 'Not Found')

    def _send_json(self, code, payload):
        encoded = json.dumps(payload).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


if __name__ == '__main__':
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    with http.server.ThreadingHTTPServer(('0.0.0.0', PORT), BrigadaHandler) as httpd:
        print(f'Brigada de Incendio live on http://127.0.0.1:{PORT}/ and http://{LAN_IP}:{PORT}/')
        httpd.serve_forever()
