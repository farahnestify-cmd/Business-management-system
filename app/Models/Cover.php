<?php

namespace App\Models;

class Cover extends StockItem
{
    public function toApi(): array
    {
        return $this->common() + [
            'line' => (string) $this->line,
            'color' => (string) $this->color,
            'finish' => $this->finish,
            'priceAddOn' => (float) $this->price_add_on,
            'design' => (string) $this->design,   // empty: a blank cover; otherwise a ready printed design
            'size' => (string) $this->size,       // 120, 147…: the bases it fits (empty: any)
        ];
    }

    /** The cover's size and the base's agree (either one without a size fits all). */
    public function fits(?Base $base): bool
    {
        $size = trim((string) $this->size);
        if ($size === '' || ! $base) {
            return true;
        }
        $sizes = self::query()->whereNotNull('size')->where('size', '!=', '')->distinct()->pluck('size')->all();
        $baseSize = Base::sizeOf($base, $sizes);

        return $baseSize === null || $baseSize === $size;
    }
}
