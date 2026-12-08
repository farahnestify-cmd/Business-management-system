<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProductCategory extends Model
{
    use Concerns;

    protected $guarded = [];

    public function toApi(): array
    {
        return [
            'id' => self::sid($this->id),
            'name' => $this->name,
            'products' => Product::where('category', $this->name)->count(),
        ];
    }
}
