<?php

namespace App\Http\Middleware;

use App\Support\History;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Turns every successful change request into one step of the person's undo/redo
 * history. Reading, backups, restoring a backup, accounts and undo/redo itself
 * are not steps.
 */
class RecordHistory
{
    private const SKIP = ['api/history/*', 'api/restore', 'api/restore/*', 'api/sales/clear', 'api/backups', 'api/backups/*', 'api/users', 'api/users/*', 'api/account/*'];

    /** What the step is called on the Undo/Redo buttons, by method and first part of the address. */
    private const LABELS = [
        'POST transactions' => 'New offer or sales order', 'PUT transactions' => 'Edit offer', 'POST payments' => 'Payment',
        'POST advance' => 'Stage change', 'POST deliver' => 'Delivery', 'POST returns' => 'Return',
        'POST extra' => 'Extra items', 'POST colours' => 'Cover colours', 'POST pay' => 'Payment stage paid',
        'POST refunds' => 'Refund', 'PUT schedule' => 'Payment schedule', 'POST reopen' => 'Back to quotation', 'POST recolour' => 'Change colours', 'POST revise' => 'New version of an offer',
        'POST service_requests' => 'New service request', 'PUT service_requests' => 'Edit service request', 'DELETE service_requests' => 'Delete service request',
        'POST print_jobs' => 'Print list', 'PUT print_jobs' => 'Print list line', 'POST move' => 'Print list', 'DELETE print_jobs' => 'Print list line',
        'POST stock_order' => 'Stock order', 'POST cover_sizes' => 'Edit cover', 'PUT contact_types' => 'Contact types', 'POST advances' => 'Advance payment', 'DELETE advances' => 'Delete advance payment', 'POST apply' => 'Advance put on a deal', 'PUT cheque' => 'Cheque', 'PUT warranty' => 'Warranty',
        'POST product_categories' => 'New category', 'PUT product_categories' => 'Rename category', 'DELETE product_categories' => 'Delete category',
        'POST projects' => 'New project', 'PUT projects' => 'Edit project', 'DELETE projects' => 'Delete project',
        'POST project' => 'Offer linked to a project',
        'POST clients' => 'New contact', 'PUT clients' => 'Edit contact', 'DELETE clients' => 'Delete contact',
        'POST products' => 'New product', 'PUT products' => 'Edit product', 'DELETE products' => 'Delete product',
        'POST bases' => 'New base', 'PUT bases' => 'Edit base', 'DELETE bases' => 'Delete base',
        'POST covers' => 'New cover', 'PUT covers' => 'Edit cover', 'DELETE covers' => 'Delete cover',
        'POST services' => 'New service', 'PUT services' => 'Edit service', 'DELETE services' => 'Delete service',
        'POST suppliers' => 'New supplier', 'PUT suppliers' => 'Edit supplier', 'DELETE suppliers' => 'Delete supplier',
        'POST employees' => 'New team member', 'PUT employees' => 'Edit team member', 'DELETE employees' => 'Delete team member',
        'POST price_tiers' => 'New price tier', 'PUT price_tiers' => 'Edit price tier', 'DELETE price_tiers' => 'Delete price tier',
        'POST currencies' => 'New currency', 'PUT currencies' => 'Edit currency', 'DELETE currencies' => 'Delete currency',
        'POST cover_types' => 'New cover type', 'PUT cover_types' => 'Edit cover type', 'DELETE cover_types' => 'Delete cover type',
        'POST offer_sets' => 'New offer set', 'PUT offer_sets' => 'Edit offer set', 'DELETE offer_sets' => 'Delete offer set',
        'POST purchase_orders' => 'New purchase order', 'PUT purchase_orders' => 'Edit purchase order', 'POST receive' => 'Order received',
        'DELETE purchase_orders' => 'Delete purchase order', 'POST expenses' => 'New expense', 'PUT expenses' => 'Edit expense',
        'DELETE expenses' => 'Delete expense', 'DELETE payments' => 'Delete payment', 'POST payroll_payments' => 'Salary paid',
        'DELETE payroll_payments' => 'Delete salary payment', 'PUT settings' => 'Company settings', 'PUT brand' => 'Picture',
        'DELETE brand' => 'Remove picture', 'POST deleted' => 'Restore from the bin', 'DELETE deleted' => 'Delete forever',
        'POST undo' => 'Undo', 'PUT backups' => 'Backup setting',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if ($request->isMethodSafe() || ! $request->user() || $request->is(...self::SKIP)) {
            return $next($request);
        }
        History::begin();
        try {
            $response = $next($request);
        } catch (\Throwable $e) {
            History::abort();
            throw $e;
        }
        if ($response->getStatusCode() < 400) {
            History::commit($request->user()->id, $this->label($request));
        } else {
            History::abort();
        }

        return $response;
    }

    private function label(Request $request): string
    {
        $parts = explode('/', trim(substr($request->path(), 4), '/')); // after "api/"
        $method = $request->method();
        // The last word naming an action wins: transactions/5/deliver -> "POST deliver".
        foreach (array_reverse($parts) as $p) {
            if (! ctype_digit($p) && isset(self::LABELS[$method.' '.$p])) {
                return self::LABELS[$method.' '.$p];
            }
        }

        return 'Change';
    }
}
