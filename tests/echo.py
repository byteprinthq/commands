"""Pretended game server for the tests: writes down every line it hears, and can talk a lot."""
import asyncio, sys, time

heard = open("/home/container/heard.txt", "a", buffering=1)


def say(text, level="INFO"):
    print(f"[{time.strftime('%H:%M:%S')}] [Server thread/{level}]: {text}", flush=True)


async def flood(count, seconds):
    start = time.monotonic()
    for n in range(count):
        say(f"\x1b[3{n % 7 + 1}mline {n}\x1b[0m of {count}, Alma moved to x={n % 911} z={n % 577}", "WARN" if n % 50 == 0 else "ERROR" if n % 333 == 0 else "INFO")
        if n % 100 == 99:
            await asyncio.sleep(max(0, start + (n + 1) * seconds / count - time.monotonic()))
    say(f"flood over after {time.monotonic() - start:.1f} s")


async def main():
    say("Starting")
    say('Done (1.0s)! For help, type "help"')
    say("Alma joined the game")
    say("Benno joined the game")
    loop, queue = asyncio.get_running_loop(), asyncio.Queue()
    loop.add_reader(sys.stdin, lambda: queue.put_nowait(sys.stdin.readline()))
    while line := await queue.get():
        line = line.rstrip("\n")
        heard.write(f"{time.time():.1f} {line}\n")
        word, *rest = line.split() or [""]
        if word == "stop":
            say("Stopping the server")
            sys.exit(0)
        if word == "flood":
            asyncio.create_task(flood(int(rest[0]), float(rest[1])))
        else:
            say(f"heard {line}")


asyncio.run(main())
