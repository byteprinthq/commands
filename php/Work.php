<?php

declare(strict_types=1);

namespace ConsoleTools;

use Carbon\CarbonInterface;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

/** The next command of a run, and those that follow within a few seconds. */
final class Work implements ShouldQueue
{
    use Queueable;

    /** A pause up to this long is waited for here. */
    private const int SHORT = 5;

    /** The panel's worker stops a job after a minute. */
    private const int SPAN = 30;

    /** A command that went out twice cannot be taken back. */
    public int $tries = 1;

    public int $timeout = 55;

    public function __construct(private readonly int $run, private readonly int $next)
    {
        $this->onQueue('high');
    }

    public function handle(): void
    {
        gc_collect_cycles(); // What the jobs before left lying. PHP itself waits with that until the worker is nearly full.
        $until = microtime(true) + self::SPAN;
        self::until(Run::query()->find($this->run)?->due_at);
        for ($next = $this->next; ; $next++) {
            // Whoever turns the number sends the command; a second job finds another number.
            if (Run::query()->whereKey($this->run)->where('status', 'running')->where('next', $next)->update(['next' => $next + 1]) === 0) {
                return;
            }
            $run = Run::query()->with(['server', 'user'])->findOrFail($this->run);
            try {
                $this->allowed($run);
                // Somebody may have stopped it since the number was turned.
                $sent = Run::alone($run->id, function () use ($run, $next): bool {
                    if (! Run::query()->whereKey($run->id)->where('status', 'running')->exists()) {
                        return false;
                    }
                    Run::send($run->server, $run->user, $run->lines[$next]['run']);

                    return true;
                });
                if (! $sent) {
                    return;
                }
            } catch (Throwable $problem) {
                self::end($run, 'failed', $problem instanceof Refused ? $problem->getMessage() : 'node');

                return;
            }
            if (! isset($run->lines[$next + 1])) {
                self::end($run, 'done');

                return;
            }
            $wait = $run->lines[$next + 1]['wait'];
            $due = Run::due($wait);
            if (Run::query()->whereKey($run->id)->where('status', 'running')->update(['due_at' => $due]) === 0) {
                return;
            }
            if ($wait > self::SHORT || microtime(true) + $wait > $until) {
                self::later($this->run, $next + 1, $wait);

                return;
            }
            $wait > 0 ? self::until($due) : usleep(200_000);
        }
    }

    /** The queue looks only every few seconds. So the job comes early and waits here for the right moment. */
    public static function later(int $run, int $next, int $wait): void
    {
        self::dispatch($run, $next)->delay(max(0, $wait - self::SHORT));
    }

    private static function until(?CarbonInterface $due): void
    {
        $left = $due === null ? 0 : min(self::SHORT + 1, $due->getTimestamp() - microtime(true));
        $left > 0 && usleep((int) ($left * 1_000_000));
    }

    /** The person may have lost the right while the commands were waiting. */
    private function allowed(Run $run): void
    {
        if ($run->user === null || $run->server === null || ! $run->user->can('control.console', $run->server)) {
            throw new Refused('right');
        }
        if ($run->server->status !== null) {
            throw new Refused('offline');
        }
    }

    private static function end(Run $run, string $status, ?string $note = null): void
    {
        Run::query()->whereKey($run->id)->where('status', 'running')->update(['status' => $status, 'note' => $note, 'due_at' => null]);
    }
}
