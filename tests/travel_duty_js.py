"""Use the runner's Node.js for the travel calculator tests when QuickJS is absent."""
import json
import subprocess
import weakref

try:
    from quickjs import Context, JSException
except ModuleNotFoundError as exc:
    if exc.name != "quickjs":
        raise

    class JSException(Exception):
        pass

    # Keep a distinct JS context per simulated page, including listeners and form state.
    _RUNNER = """
    const vm = require("node:vm");
    const page = vm.createContext({});
    require("node:readline").createInterface({input: process.stdin}).on("line", line => {
      try {
        const value = vm.runInContext(JSON.parse(line), page, {timeout: 5000});
        // Only scalar results cross the pipe. Objects are explicitly stringified by tests.
        const scalar = ["boolean", "number", "string"].includes(typeof value);
        console.log(JSON.stringify({value: scalar ? value : null}));
      } catch (e) {
        console.log(JSON.stringify({error: String(e)}));
      }
    });
    """

    def _close(proc):
        proc.stdin.close()
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
        finally:
            proc.stdout.close()

    class Context:
        def __init__(self):
            self.proc = subprocess.Popen(
                ["node", "-e", _RUNNER], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                encoding="utf-8", bufsize=1,
            )
            weakref.finalize(self, _close, self.proc)

        def eval(self, source):
            self.proc.stdin.write(json.dumps(source) + "\n")
            reply = self.proc.stdout.readline()
            if not reply:
                raise RuntimeError("Node.js stopped before returning a test result")
            result = json.loads(reply)
            if "error" in result:
                raise JSException(result["error"])
            return result["value"]
