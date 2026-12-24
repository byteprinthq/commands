<?php

declare(strict_types=1);

namespace ConsoleTools;

use Carbon\CarbonInterface;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Cache;
use Pterodactyl\Exceptions\Http\Connection\DaemonConnectionException;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Facades\Daemon;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

/**
 * Several commands with pauses, on their way. The queue brings one after the other, so the page may be closed.
 *
 * @property int $id
 * @property int $server_id
 * @property int|null $user_id
 * @property string $user_name
 * @property string $name
 * @property list<array{run: string, wait: int}> $lines
 * @property int $next the command that comes next
 * @property string $status running, done, stopped or failed
 * @property string|null $note
 * @property CarbonInterface|null $due_at
 * @property-read Server|null $server
 * @property-read User|null $user
 */
final class Run extends Model
{
    protected $table = 'commands_runs';

    protected $guarded = [];

    protected $casts = ['lines' => 'array', 'next' => 'integer', 'due_at' => 'datetime', 'server_id' => 'integer', 'user_id' => 'integer'];

    /** @return BelongsTo<Server, $this> */
    public function server(): BelongsTo
    {
        return $this->belongsTo(Server::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return array<string, mixed> */
    public function told(): array
    {
        return ['id' => $this->id, 'name' => $this->name, 'by' => $this->user_name, 'next' => $this->next, 'count' => count($this->lines), 'line' => $this->lines[$this->next]['run'] ?? null,
            'status' => $this->status, 'note' => $this->note, 'due' => $this->due_at?->toIso8601ZuluString(), 'left' => $this->due_at === null ? null : (int) max(0, ceil(now()->diffInSeconds($this->due_at, false)))];
    }

    /** When a pause ends. The table knows whole seconds, and a pause is never shorter than asked for. */
    public static function due(int $wait): CarbonInterface
    {
        return now()->addSeconds($wait)->ceilSecond();
    }

    /** One command to the server, with its line in the activity log. `$shown` is the same without secrets. */
    public static function send(Server $server, User $user, string $command, ?string $shown = null): void
    {
        try {
            Daemon::server($server)->commands($command);
        } catch (DaemonConnectionException $problem) {
            throw $problem->getStatusCode() === 502 ? new Refused('offline') : new Refused('node', 502);
        }
        Activity::event('server:console.command')->subject($server)->actor($user)->property('command', $shown ?? $command)->log();
    }

    /**
     * Sending and stopping one run never happen at the same moment.
     *
     * @template T
     *
     * @param  Closure(): T  $do
     * @return T
     */
    public static function alone(int $id, Closure $do): mixed
    {
        return Cache::lock("commands:run:$id", 40)->block(30, $do);
    }

    /** What the queue lost is not sent late, and old ones are forgotten after a week. */
    public static function tidy(): void
    {
        self::query()->where('status', 'running')->where('due_at', '<', now()->subMinutes(5))->update(['status' => 'failed', 'note' => 'late', 'due_at' => null]);
        self::query()->where('status', '!=', 'running')->where('updated_at', '<', now()->subWeek())->delete();
    }
}
