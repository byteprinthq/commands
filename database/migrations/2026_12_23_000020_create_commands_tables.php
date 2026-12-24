<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('commands_buttons', function (Blueprint $table): void {
            $table->id();
            $table->string('scope', 8);
            $table->unsignedInteger('server_id')->nullable();
            $table->unsignedInteger('user_id')->nullable();
            $table->unsignedInteger('egg_id')->nullable();
            $table->string('name', 60);
            $table->string('icon', 50)->nullable();
            $table->string('tone', 10);
            $table->string('section', 40)->nullable();
            $table->boolean('ask');
            $table->json('steps');
            $table->json('fields');
            $table->unsignedInteger('position');
            $table->timestamps();
            $table->index(['server_id', 'scope', 'position']);
            $table->index(['egg_id', 'position']);
            $table->foreign('server_id')->references('id')->on('servers')->cascadeOnDelete();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('egg_id')->references('id')->on('eggs')->cascadeOnDelete();
        });
        Schema::create('commands_runs', function (Blueprint $table): void {
            $table->id();
            $table->unsignedInteger('server_id');
            $table->unsignedInteger('user_id')->nullable();
            $table->string('user_name');
            $table->string('name', 60);
            $table->json('lines');
            $table->unsignedInteger('next');
            $table->string('status', 10);
            $table->string('note', 191)->nullable();
            // UTC, and no "timestamp", which some databases change by themselves.
            $table->dateTime('due_at')->nullable();
            $table->timestamps();
            $table->index(['server_id', 'status']);
            $table->foreign('server_id')->references('id')->on('servers')->cascadeOnDelete();
            $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('commands_runs');
        Schema::dropIfExists('commands_buttons');
    }
};
