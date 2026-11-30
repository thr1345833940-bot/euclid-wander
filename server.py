#!/usr/bin/env python3
"""Local-only static server for 星海漫游. Python 3, no third-party packages."""
import argparse
import functools
import http.server
import json
import pathlib
import threading
import urllib.request
from urllib.parse import parse_qs, urlsplit
import webbrowser

from backend.catalog_service import CatalogServiceError, query_region

WEB_ROOT = pathlib.Path(__file__).resolve().parent / 'docs'


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.json': 'application/json',
                      '.svg': 'image/svg+xml', '.wasm': 'application/wasm'}

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/catalog':
            self.catalog_query()
            return
        if path == '/health':
            body = json.dumps({'ok': True, 'app': 'euclid-wander', 'version': 2}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def catalog_query(self):
        try:
            parameters = parse_qs(urlsplit(self.path).query)
            values = {key: parameters[key][0] for key in ('ra', 'dec', 'radius')}
            result = query_region(**values, limit=parameters.get('limit', ['180'])[0])
            status = 200
        except (ValueError, KeyError):
            result = {'error': '请提供有效的赤经、赤纬与查询半径（最大 1.5°），结果数量最多 300。'}
            status = 400
        except CatalogServiceError as exc:
            result = {'error': str(exc)}
            status = 503
        body = json.dumps(result, ensure_ascii=False, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def log_message(self, fmt, *args):
        if str(args[1]) not in ('200', '304'):
            super().log_message(fmt, *args)


def main():
    parser = argparse.ArgumentParser(description='星海漫游 · 本地天文浏览器')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--open', action='store_true', help='启动后打开浏览器')
    args = parser.parse_args()
    handler = functools.partial(Handler, directory=str(WEB_ROOT))
    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', args.port), handler)
    except OSError as exc:
        if args.open:
            try:
                url = f'http://127.0.0.1:{args.port}'
                with urllib.request.urlopen(url + '/health', timeout=2) as response:
                    existing = json.load(response)
                if isinstance(existing, dict) and existing.get('app') == 'euclid-wander':
                    print(f'星海漫游已经在运行：{url}', flush=True)
                    webbrowser.open(url)
                    return 0
            except (OSError, ValueError):
                pass
        print(f'无法使用端口 {args.port}：{exc}\n可换一个端口：python3 server.py --port 8766 --open', flush=True)
        return 1
    url = f'http://127.0.0.1:{server.server_port}'
    print(f'星海漫游已启动：{url}\n保持此终端打开。按 Ctrl+C 停止服务。', flush=True)
    if args.open:
        threading.Timer(0.5, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n星海漫游已关闭。')
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
