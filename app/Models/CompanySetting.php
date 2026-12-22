<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CompanySetting extends Model
{
    protected $guarded = [];

    public const WARRANTY_TERMS = "This certificate covers the items listed against manufacturing defects for the period stated, from the date of delivery. "
        ."A faulty item is repaired or replaced by nestify at no charge. "
        ."The warranty does not cover misuse, physical or water damage, power surges, or installation and repairs by anyone other than nestify. "
        ."Keep this certificate and quote its number with any service request.";

    public const DEFAULTS = [
        'name' => 'nestify',
        'tagline' => 'where your home gets a brain.',
        'vat_pct' => 0,
        'validity_days' => 14,
        'overdue_days' => 14,
        'stale_days' => 21,
        'variance_flag' => 15,
        'auto_backup_days' => 14,
        'warranty_months' => 36,
        'terms_warranty' => self::WARRANTY_TERMS,
        'terms_quotation' => 'All prices in USD. This quotation is valid for {validity} days from the date above. A down payment confirms the order and reserves the stock listed.',
        'terms_agreement' => 'This agreement confirms the scope and prices listed above. The balance falls due on delivery unless a date is stated. nestify remains the owner of the goods until payment is received in full.',
        'terms_invoice' => 'Payment due on receipt. Please quote the reference number above with your transfer.',
        'intro_text' => self::INTRO,
        'offer_notes' => self::NOTES,
        'cover_note' => 'welcome to smarter living.',
    ];

    /** The opening page of the Full quotation, until the company writes its own. */
    public const INTRO = 'Thank you for considering nestify. Below is your personalized price offer, designed to meet your needs with the highest standards of quality and innovation. This offer includes premium devices supporting ZigBee.';

    public const NOTES = "Prices are in USD and exclude VAT.\nDelivery time: within 2–4 weeks from approval of the quotation.\nThe quotation does not include electrical wiring or connection works.\nThree-year warranty on all switches.";

    /** The fixed contact types; each prices from the dealer or the end-user column. */
    public const BASE_TYPES = [['name' => 'End User', 'basis' => 'End user', 'fixed' => true], ['name' => 'Dealer', 'basis' => 'Dealer', 'fixed' => true],
        ['name' => 'Partner', 'basis' => 'End user', 'fixed' => true]];

    /** Every contact type: the fixed three, then the ones the company added. */
    public static function contactTypes(): array
    {
        $extra = json_decode((string) self::current()->contact_types, true);

        return array_merge(self::BASE_TYPES, array_map(fn ($t) => ['name' => $t['name'], 'basis' => $t['basis'], 'fixed' => false], is_array($extra) ? $extra : []));
    }

    /** The price column a contact type uses: "Dealer" or "End User". */
    public static function priceClass(?string $type): string
    {
        foreach (self::contactTypes() as $t) {
            if ($t['name'] === $type) {
                return $t['basis'] === 'Dealer' ? 'Dealer' : 'End User';
            }
        }

        return 'End User';
    }

    public static function current(): self
    {
        return static::query()->first() ?? static::create(self::DEFAULTS);
    }

    public function toApi(): array
    {
        return [
            'name' => $this->name,
            'tagline' => (string) $this->tagline,
            'phone' => (string) $this->phone,
            'email' => (string) $this->email,
            'website' => (string) $this->website,
            'address' => (string) $this->address,
            'vatPct' => (float) $this->vat_pct,
            'validityDays' => (int) $this->validity_days,
            'overdueDays' => (int) $this->overdue_days,
            'staleDays' => (int) $this->stale_days,
            'varianceFlag' => (float) $this->variance_flag,
            'termsQuotation' => (string) $this->terms_quotation,
            'termsAgreement' => (string) $this->terms_agreement,
            'termsInvoice' => (string) $this->terms_invoice,
            'termsWarranty' => (string) ($this->terms_warranty ?? self::WARRANTY_TERMS),
            'introText' => (string) $this->intro_text,
            'offerNotes' => (string) $this->offer_notes,
            'coverNote' => (string) $this->cover_note,
            'autoBackupDays' => (int) $this->auto_backup_days,
            'contactTypes' => self::contactTypes(),
            'documentsFolder' => \App\Http\Controllers\Api\DocumentController::folder(),
            'documentsFolderSet' => (string) $this->documents_folder,
            'warrantyMonths' => (int) ($this->warranty_months ?? 36),
            // Images are served by their own route; the version makes a new upload show at once.
            'logo' => $this->logo_data ? url('/api/brand/logo').'?v='.substr(md5($this->logo_data), 0, 10) : '',
            'hero' => $this->hero_data ? url('/api/brand/hero').'?v='.substr(md5($this->hero_data), 0, 10) : '',
        ];
    }
}
