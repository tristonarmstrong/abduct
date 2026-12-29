"""A mock of the DeepSeek API. A test gives a function that makes each answer from the request."""
import json, os, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def call(name, **args):
    return (name, json.dumps(args))


def say(*calls, text="", think="I think about it."):
    return {"calls": calls, "text": text, "think": think}


def keys_in_processes(key):
    """The processes that show `key` in their arguments or in their environment."""
    if sys.platform == "darwin":
        # macOS has no /proc. It hides the environment of its own programs, but `ps` shows the other ones.
        lines = subprocess.run(["/bin/ps", "-axwwE", "-o", "pid=,command="], capture_output=True, text=True, errors="replace").stdout.splitlines()
        return [line[:80] for line in lines if key in line]
    found = []
    for pid in filter(str.isdigit, os.listdir("/proc")):
        for part in ("cmdline", "environ"):
            try:
                if key.encode() in open(f"/proc/{pid}/{part}", "rb").read():
                    found.append((pid, part, open(f"/proc/{pid}/cmdline", "rb").read()[:80]))
            except OSError:
                pass
    return found


def tools(body):
    return [t["function"]["name"] for t in body.get("tools", [])]


def is_review(body):
    return "done" not in tools(body) and not is_shots(body)


def is_shots(body):
    """The agent that takes the screenshots."""
    return "finish" in tools(body)


class MockModel:
    def __init__(self, answer, key="sk-test-0123456789"):
        self.answer, self.key, self.requests, self.leaks = answer, key, [], []
        self.gone, self.problem = threading.Event(), ""
        mock = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):
                pass

            def do_POST(self):
                mock.serve(self)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.url = f"http://127.0.0.1:{self.server.server_port}/chat/completions"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()

    def work(self):
        """The requests of the agent, without the requests of the reviewer."""
        return [r for r in self.requests if "done" in tools(r)]

    def reviews(self):
        return [r for r in self.requests if is_review(r)]

    def shot(self):
        return [r for r in self.requests if is_shots(r)]

    def serve(self, h):
        body = json.loads(h.rfile.read(int(h.headers["Content-Length"])))
        given = h.headers.get("Authorization", "")
        self.leaks += keys_in_processes(given.removeprefix("Bearer "))
        if given != f"Bearer {self.key}":
            return self.error(h, 401, "Authentication Fails")
        self.requests.append(body)
        turn = sum(1 for m in body["messages"] if m["role"] == "assistant")
        for m in body["messages"]:
            assert m["role"] != "assistant" or isinstance(m.get("reasoning_content"), str), "reasoning_content is missing"
        try:
            got = self.shots(turn, body) if is_shots(body) else self.test(turn, body) if "verdict" in tools(body) else self.review(body) if is_review(body) else self.answer(turn, body)
        except Exception as e:
            self.problem = f"the mock has no answer for turn {turn}: {e!r}. Last message: {body['messages'][-1]['content']}"
            return self.error(h, 400, self.problem)
        if isinstance(got, int):
            return self.error(h, got, "The server is busy")
        self.stream(h, got)

    def test(self, turn, body):
        """The reviewer with tools."""
        return say(call("verdict", ok=True, problems=[]))

    def shots(self, turn, body):
        return say(call("finish", visible=False))

    def review(self, body):
        """The reviewer that sees only the diff."""
        return say(text='{"ok": true, "problems": []}')

    def error(self, h, status, message):
        data = json.dumps({"error": {"message": message}}).encode()
        h.send_response(status)
        h.send_header("Content-Length", str(len(data)))
        h.end_headers()
        h.wfile.write(data)

    def stream(self, h, got):
        h.send_response(200)
        h.send_header("Content-Type", "text/event-stream")
        h.send_header("Connection", "close")
        h.end_headers()
        frames = [": keep-alive\n\n"]

        def delta(d, finish=None, usage=None):
            frames.append("data: " + json.dumps({"choices": [{"index": 0, "delta": d, "finish_reason": finish}], "usage": usage}) + "\n\n")

        delta({"role": "assistant", "content": None, "reasoning_content": ""})
        for part in pieces(got["think"], 6):
            delta({"reasoning_content": part})
        for part in pieces(got["text"], 5):
            delta({"content": part})
        for i, (name, args) in enumerate(got["calls"]):
            delta({"tool_calls": [{"index": i, "id": f"call_{len(self.requests)}_{i}", "type": "function", "function": {"name": name, "arguments": ""}}]})
            for part in pieces(args, 9):
                delta({"tool_calls": [{"index": i, "function": {"arguments": part}}]})
        frames.append(": keep-alive\n\n")
        usage = got.get("usage") or {"prompt_tokens": 1000, "completion_tokens": 100, "prompt_cache_hit_tokens": 600, "prompt_cache_miss_tokens": 400}
        delta({}, got.get("finish") or ("tool_calls" if got["calls"] else "stop"), usage)
        if not got.get("hang"):
            frames.append("data: [DONE]\n\n")
        raw = "".join(frames).encode()
        try:
            # 37 bytes at a time: frames and characters are split.
            for i in range(0, len(raw), 37):
                h.wfile.write(raw[i:i + 37])
                h.wfile.flush()
                time.sleep(0.0005)
            while got.get("hang"):
                h.wfile.write(b": keep-alive\n\n")
                h.wfile.flush()
                time.sleep(0.1)
        except OSError:
            self.gone.set()


def pieces(s, n):
    return [s[i:i + n] for i in range(0, len(s), n)]
