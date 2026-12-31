"""Only serve the two locally built Editor sites on loopback for their test runs."""
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import sys,threading,subprocess
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
for kind in sys.argv[1:]:
    assert kind in ('before','after') and Path(kind,'index.html').is_file()
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=kind)) as http:
        t=threading.Thread(target=http.serve_forever,daemon=True)
        t.start()
        try:
            subprocess.run(['node','editor-check.cjs',f'http://127.0.0.1:{http.server_port}/',kind,'capture'],check=True)
        finally:
            http.shutdown()
            t.join()
