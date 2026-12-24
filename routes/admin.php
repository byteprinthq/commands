<?php

declare(strict_types=1);

use ConsoleTools\CommandsController;
use Illuminate\Support\Facades\Route;

// /api/admin/extensions/commands, only for administrators: commands that every server of an egg gets.
Route::get('/eggs/{egg:id}', [CommandsController::class, 'eggIndex']);
Route::post('/eggs/{egg:id}', [CommandsController::class, 'eggAdd']);
Route::put('/eggs/{egg:id}/order', [CommandsController::class, 'eggOrder']);
Route::put('/eggs/{egg:id}/{command}', [CommandsController::class, 'eggChange'])->whereNumber('command');
Route::delete('/eggs/{egg:id}/{command}', [CommandsController::class, 'eggRemove'])->whereNumber('command');
