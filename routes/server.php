<?php

declare(strict_types=1);

use ConsoleTools\CommandsController;
use ConsoleTools\RunsController;
use Illuminate\Support\Facades\Route;

// /api/client/servers/{server}/extensions/commands. The panel lets every person of a server through: each action checks its own right.
Route::get('/', [CommandsController::class, 'index']);
Route::post('/', [CommandsController::class, 'add']);
Route::put('/order', [CommandsController::class, 'order']);
Route::get('/runs', [RunsController::class, 'index']);
Route::get('/small', [CommandsController::class, 'small']);
Route::post('/runs/{run}/stop', [RunsController::class, 'stop'])->whereNumber('run');
Route::put('/{command}', [CommandsController::class, 'change'])->whereNumber('command');
Route::delete('/{command}', [CommandsController::class, 'remove'])->whereNumber('command');
Route::post('/{command}/run', [RunsController::class, 'start'])->whereNumber('command');
