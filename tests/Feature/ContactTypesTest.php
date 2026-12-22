<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\CompanySetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ContactTypesTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_company_adds_its_own_contact_types(): void
    {
        $this->actingAs(User::create(['name' => 'O', 'email' => 'o@example.com', 'password' => 'secret123', 'role' => 'owner']));
        $this->putJson('/api/contact_types', ['types' => [['name' => 'Contractor', 'basis' => 'Dealer'], ['name' => 'Designer', 'basis' => 'End user']]])->assertOk();
        $this->assertSame(['End User', 'Dealer', 'Partner', 'Contractor', 'Designer'], array_column(CompanySetting::contactTypes(), 'name'));
        $this->assertSame('Dealer', CompanySetting::priceClass('Contractor'));
        $this->putJson('/api/contact_types', ['types' => [['name' => 'dealer', 'basis' => 'Dealer']]])->assertStatus(422);   // taken

        $id = $this->postJson('/api/clients', ['name' => 'Build Co', 'type' => 'Contractor', 'region' => 'West Bank'])->assertCreated()->json('id');
        $this->postJson('/api/clients', ['name' => 'X', 'type' => 'Astronaut', 'region' => 'West Bank'])->assertStatus(422);

        // In use: it cannot go, but a rename takes its contacts along.
        $this->putJson('/api/contact_types', ['types' => [['name' => 'Designer', 'basis' => 'End user', 'was' => 'Designer']]])->assertStatus(422);
        $this->putJson('/api/contact_types', ['types' => [['name' => 'Builder', 'basis' => 'Dealer', 'was' => 'Contractor']]])->assertOk();
        $this->assertSame('Builder', Client::find($id)->type);
    }
}
