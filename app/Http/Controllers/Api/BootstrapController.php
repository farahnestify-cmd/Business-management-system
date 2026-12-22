<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Base;
use App\Models\Client;
use App\Models\CompanySetting;
use App\Models\Cover;
use App\Models\CoverType;
use App\Models\Currency;
use App\Models\DeletedRecord;
use App\Models\Delivery;
use App\Models\Employee;
use App\Models\Expense;
use App\Models\OfferSet;
use App\Models\PayrollPayment;
use App\Models\PriceTier;
use App\Models\PrintJob;
use App\Models\Project;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\PurchaseOrder;
use App\Models\Service;
use App\Models\ServiceRequest;
use App\Models\Supplier;
use App\Models\Transaction;
use App\Models\User;
use App\Support\Backups;
use App\Support\Permissions;
use Illuminate\Http\Request;

/**
 * Everything the single-page frontend needs in one response. The browser
 * does the reporting maths, the same way the original app did.
 */
class BootstrapController extends Controller
{
    public function __invoke(Request $request)
    {
        $user = $request->user();
        $owner = $user->isOwner();
        $costs = $user->seesCosts();
        // An area the account may not see is not sent at all.
        $see = fn (string ...$areas) => collect($areas)->contains(fn ($a) => $user->hasAccess($a, 1));
        $api = fn ($rows) => $rows->map->toApi()->values();
        // Without the right to see costs, cost prices never leave the server: they arrive as zero.
        $stock = fn ($rows) => $rows->map(fn ($m) => $costs ? $m->toApi() : array_merge($m->toApi(), ['cost' => 0, 'baseCost' => 0]))->values();
        // An area kept to one region sends only that region's records.
        $region = fn ($q, string $area) => ($r = $user->regionFor($area)) ? $q->where('region', $r) : $q;
        $deals = ! $see('sales', 'projects', 'contacts', 'money', 'reports') ? collect() : $region(Transaction::with(['items', 'payments', 'milestones.payment', 'creator', 'canceller']), 'sales')->when($user->ownOnly('sales'), fn ($q) => $q->ownedBy($user->id))->orderByDesc('created_at')->orderByDesc('id')->get()
            ->map(function ($t) use ($costs) {
                $row = $t->toApi();
                if (! $costs) {
                    $row['lineItems'] = array_map(fn ($li) => array_merge($li, ['costSnapshot' => 0]), $row['lineItems']);
                }

                return $row;
            })->values();
        // Kept to its own offers: what hangs off offers follows them (null: no such limit).
        $dealIds = $user->ownOnly('sales') ? ($deals->pluck('id')->map(fn ($id) => (int) $id)->all() ?: [0]) : null;

        // The owner's visit is what makes an automatic backup when one is due.
        $autoBackup = null;
        if ($owner) {
            try {
                Backups::runIfDue();
            } catch (\Throwable $e) {
                report($e); // a full disk must not keep anyone out of the system
            }
            $autoBackup = Backups::latestAuto();
        }

        return response()->json([
            'user' => $user->toApi(),
            'history' => HistoryController::state($user->id)['history'],
            'autoBackup' => $autoBackup,
            // The newest automatic backup still to be emailed; the browser asks for it to go once it has loaded.
            'backupMailPending' => $owner && \App\Support\BackupMailer::pending() !== null,
            'settings' => CompanySetting::current()->toApi(),
            'clients' => $see('contacts', 'sales', 'projects', 'money', 'reports') ? $api($region(Client::query(), 'contacts')->when($user->ownOnly('contacts'), fn ($q) => $q->where('created_by', $user->id))->orderBy('name')->get()) : [],
            'products' => $see('inventory', 'sales', 'purchasing', 'money', 'reports') ? $stock(Product::orderBy('position')->orderBy('name')->get()) : [],
            'bases' => $see('inventory', 'sales', 'purchasing', 'money', 'reports') ? $stock(Base::orderBy('position')->orderBy('line')->orderBy('name')->get()) : [],
            'covers' => $see('inventory', 'sales', 'purchasing', 'money', 'reports') ? $stock(Cover::orderBy('position')->orderBy('line')->orderBy('name')->get()) : [],
            'categories' => $api(ProductCategory::orderBy('name')->get()),
            'transactions' => $deals,
            'printJobs' => $see('sales', 'inventory') ? $api(PrintJob::when($dealIds, fn ($q, $ids) => $q->whereIn('transaction_id', $ids))->orderBy('id')->get()) : [],
            'advances' => $see('money', 'sales') ? $api(\App\Models\ClientAdvance::orderByDesc('date')->orderByDesc('id')->get()) : [],
            'serviceRequests' => $see('service') ? $api(ServiceRequest::with('creator')->when($dealIds, fn ($q, $ids) => $q->whereIn('transaction_id', $ids))->orderByDesc('opened_on')->orderByDesc('id')->get()) : [],
            'projects' => $see('projects') ? $api($region(Project::query(), 'projects')->when($user->ownOnly('projects'), fn ($q) => $q->where('created_by', $user->id))->orderByDesc('id')->get()) : [],
            'services' => $api(Service::orderBy('name')->get()),
            'sets' => $see('sales', 'inventory') ? $api(OfferSet::orderBy('name')->get()) : [],
            'tiers' => $api(PriceTier::orderBy('name')->get()),
            'coverTypes' => $api(CoverType::orderBy('code')->get()),
            'currencies' => $api(Currency::orderBy('code')->get()),
            'deliveries' => $see('sales', 'inventory', 'service') ? $api(Delivery::with(['line', 'user'])
                ->when($user->regionFor('sales'), fn ($q, $r) => $q->whereHas('line.transaction', fn ($t) => $t->where('region', $r)))
                ->when($dealIds, fn ($q, $ids) => $q->whereHas('line', fn ($l) => $l->whereIn('transaction_id', $ids)))
                ->orderByDesc('delivered_on')->orderByDesc('id')->get()) : [],
            'expenses' => $see('money', 'reports') ? $api(Expense::orderByDesc('date')->orderByDesc('id')->get()) : [],
            'suppliers' => $see('purchasing') ? $api(Supplier::orderBy('name')->get()) : [],
            'orders' => $see('purchasing', 'money') ? $api(PurchaseOrder::with('lines')->orderByDesc('ordered_date')->orderByDesc('id')->get()) : [],
            'employees' => $see('team') ? $api(Employee::orderBy('name')->get()) : [],
            'payroll' => $see('team', 'money', 'reports') ? $api(PayrollPayment::orderByDesc('paid_date')->get()) : [],
            // Accounts and the bin are the owner's.
            'users' => $owner ? $api(User::orderBy('name')->get()) : [],
            'permissionAreas' => $owner ? ['areas' => collect(Permissions::AREAS)->map(fn ($a, $k) => ['key' => $k, 'label' => $a[0], 'levels' => $a[1]])->values(),
                'presets' => Permissions::PRESETS, 'regional' => Permissions::REGIONAL, 'ownable' => Permissions::OWNABLE] : null,
            'trash' => $owner ? $api(DeletedRecord::with('user')->latest('id')->limit(300)->get()) : [],
        ]);
    }
}
