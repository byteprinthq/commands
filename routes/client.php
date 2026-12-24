<?php

declare(strict_types=1);

use ConsoleTools\RunsController;
use Illuminate\Support\Facades\Route;

// /api/client/extensions/commands. Beside the server's own routes on purpose: the extension Plans can close those, and what is already on its
// way has to be stoppable all the same. Each action checks the right on that server itself.
Route::get('/servers/{uuid}/runs', [RunsController::class, 'waiting'])->whereUuid('uuid');
Route::post('/servers/{uuid}/runs/{run}/stop', [RunsController::class, 'halt'])->whereUuid('uuid')->whereNumber('run');
