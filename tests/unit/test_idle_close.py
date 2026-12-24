"""r-improve-1219 P1: an idle keep-alive connection is closed with a reset (no TIME_WAIT left on the server's side), a connection
that is in use is not, and a burst of connections waits in the listen queue instead of being dropped."""
import os
import socket
import sys
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from api import http as AH   # noqa: E402

REQ = b"GET /ping HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"


class Ping(AH.H):
    def do_GET(self):
        self._send(200, "ok" if self.path == "/ping" else "x" * int(self.path[1:]), "text/plain")


class IdleClose(unittest.TestCase):
    def setUp(self):
        p = mock.patch.object(AH, "KEEPALIVE_IDLE", 0.4)
        p.start()
        self.addCleanup(p.stop)
        self.srv = AH.QuietServer(("127.0.0.1", 0), Ping)
        threading.Thread(target=self.srv.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)

    def ask(self, s, req=REQ):
        s.sendall(req)
        buf = b""
        while not buf.endswith(b"\r\n\r\nok"):
            got = s.recv(4096)
            self.assertTrue(got, buf)
            buf += got

    def conn(self):
        s = socket.create_connection(self.srv.server_address, timeout=5)
        self.addCleanup(s.close)
        return s

    def test_idle_connection_is_reset(self):
        s = self.conn()
        self.ask(s)
        self.ask(s)   # the connection is kept between requests
        with self.assertRaises(ConnectionResetError):
            s.recv(1)
        self.assertEqual(self.srv._idle, set())

    def test_connection_close_ends_with_a_normal_close(self):
        s = self.conn()
        self.ask(s, REQ.replace(b"\r\n\r\n", b"\r\nConnection: close\r\n\r\n"))
        self.assertEqual(s.recv(1), b"")

    def test_half_a_request_line_is_not_answered(self):
        s = self.conn()
        s.sendall(b"GET /pi")
        with self.assertRaises(ConnectionResetError):
            s.recv(1)

    def test_a_slow_reader_still_gets_the_whole_answer(self):
        """The server is done writing and the connection counts as idle, but the last part still waits in its send buffer."""
        left = []
        real = self.srv.idle_close
        self.srv.idle_close = lambda r: (left.append(AH._unsent(r)), real(r))
        for n in range(200_000, 700_000, 50_000):
            s = socket.socket()
            self.addCleanup(s.close)
            s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 8192)
            s.settimeout(5)
            s.connect(self.srv.server_address)
            s.sendall(b"GET /%d HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n" % n)
            k = len(left)
            for _ in range(40):   # until the server gave the connection up (or is still writing: then there is nothing to test)
                if len(left) > k:
                    break
                time.sleep(0.05)
            if len(left) == k or not left[-1]:
                continue
            got = b""
            while True:
                x = s.recv(65536)
                if not x:
                    break
                got += x
            self.assertEqual(len(got.partition(b"\r\n\r\n")[2]), n)
            return
        self.skipTest("no size left bytes in the send buffer on this system")

    def test_listen_queue(self):
        self.assertGreaterEqual(self.srv.request_queue_size, 128)


if __name__ == "__main__":
    unittest.main()
