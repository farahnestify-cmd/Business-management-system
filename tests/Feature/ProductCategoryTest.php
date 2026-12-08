<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductCategoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_categories_can_be_added_renamed_and_deleted(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        // The old fixed list is there to start with.
        $this->assertContains('Door Lock', array_column($this->getJson('/api/bootstrap')->json('categories'), 'name'));

        $id = $this->postJson('/api/product_categories', ['name' => 'Sensors'])->assertCreated()->json('id');
        $this->postJson('/api/product_categories', ['name' => ' sensors '])->assertStatus(422);
        $p = Product::create(['name' => 'Motion', 'category' => 'Sensors']);

        // Renaming takes the products along.
        $this->putJson("/api/product_categories/$id", ['name' => 'Motion sensors'])->assertOk();
        $this->assertSame('Motion sensors', $p->fresh()->category);
        $this->assertSame(1, collect($this->getJson('/api/bootstrap')->json('categories'))->firstWhere('name', 'Motion sensors')['products']);

        // Not while products are in it.
        $this->deleteJson("/api/product_categories/$id")->assertStatus(409);
        $p->update(['category' => 'Other']);
        $this->deleteJson("/api/product_categories/$id")->assertOk();
        $this->assertNull(ProductCategory::find($id));

        // A rename is one step back with undo, products included.
        $door = ProductCategory::where('name', 'Door Lock')->first();
        $lock = Product::create(['name' => 'Lock', 'category' => 'Door Lock']);
        $this->putJson("/api/product_categories/{$door->id}", ['name' => 'Locks'])->assertOk();
        $this->postJson('/api/history/undo')->assertOk()->assertJsonPath('message', 'Undone: Rename category');
        $this->assertSame('Door Lock', $lock->fresh()->category);
        $this->assertSame('Door Lock', $door->fresh()->name);

        // Sales can see them but not change them.
        $this->actingAs(User::create(['name' => 'S', 'email' => 's@example.com', 'password' => 'secret123', 'role' => 'staff']));
        $this->postJson('/api/product_categories', ['name' => 'X'])->assertForbidden();
    }
}
