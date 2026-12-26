<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('commands_links', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 60);
            $table->string('icon', 50)->nullable();
            $table->string('url', 500);
            // Null: every game.
            $table->json('eggs')->nullable();
            $table->unsignedInteger('position');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('commands_links');
    }
};
