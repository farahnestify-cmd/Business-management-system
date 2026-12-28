<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\BootstrapController;
use App\Http\Controllers\Api\DataController;
use App\Http\Controllers\Api\ExpenseController;
use App\Http\Controllers\Api\HistoryController;
use App\Http\Controllers\Api\OfferSetController;
use App\Http\Controllers\Api\PayrollController;
use App\Http\Controllers\Api\PrintJobController;
use App\Http\Controllers\Api\AdvanceController;
use App\Http\Controllers\Api\ContactTypeController;
use App\Http\Controllers\Api\CoverSizesController;
use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\ProjectController;
use App\Http\Controllers\Api\PurchaseOrderController;
use App\Http\Controllers\Api\RecordController;
use App\Http\Controllers\Api\SalesController;
use App\Http\Controllers\Api\ServiceRequestController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\AppController;
use App\Http\Controllers\AuthController;
use Illuminate\Support\Facades\Route;

Route::get('/login', [AuthController::class, 'show'])->name('login');
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

Route::middleware('auth')->group(function () {
    Route::get('/', AppController::class)->name('app');

    // JSON API used by public/assets/js/app.js (session cookie + CSRF header).
    Route::prefix('api')->middleware('history')->group(function () {
        Route::get('bootstrap', BootstrapController::class);
        Route::post('history/undo', [HistoryController::class, 'undo']);
        Route::post('history/redo', [HistoryController::class, 'redo']);
        Route::get('brand/{which}', [SettingsController::class, 'image'])->whereIn('which', ['logo', 'hero']);
        Route::get('images/base/{id}/type/{code}/{i}', [RecordController::class, 'typeImage'])->whereNumber('id')->whereNumber('i');
        Route::get('images/{kind}/{id}', [RecordController::class, 'image'])->whereIn('kind', ['product', 'base', 'cover'])->whereNumber('id');

        // Each change needs the right to change that area (see App\Support\Permissions).
        Route::middleware('perm:sales,2')->group(function () {
            Route::post('transactions', [SalesController::class, 'store']);
            Route::post('transactions/{transaction}/payments', [SalesController::class, 'pay']);
            Route::put('transactions/{transaction}', [SalesController::class, 'update']);
            Route::post('transactions/{transaction}/advance', [SalesController::class, 'advance']);
            Route::post('transactions/{transaction}/deliver', [SalesController::class, 'deliver']);
            Route::post('transactions/{transaction}/returns', [SalesController::class, 'returnItem']);
            Route::post('transactions/{transaction}/extra', [SalesController::class, 'deliverExtra']);
            Route::post('transactions/{transaction}/colours', [SalesController::class, 'chooseColours']);
            Route::post('transactions/{transaction}/milestones/{milestone}/pay', [SalesController::class, 'payMilestone']);
            Route::post('transactions/{transaction}/refunds', [SalesController::class, 'refund']);
            Route::post('transactions/{transaction}/revise', [SalesController::class, 'revise']);
            Route::put('transactions/{transaction}/schedule', [SalesController::class, 'schedule']);
            Route::post('transactions/{transaction}/reopen', [SalesController::class, 'reopen']);
            Route::post('transactions/{transaction}/recolour', [SalesController::class, 'recolour']);
            Route::put('transactions/{transaction}/warranty', [SalesController::class, 'warranty']);
            Route::post('transactions/{transaction}/print_jobs', [PrintJobController::class, 'generate']);
            Route::put('print_jobs/{printJob}', [PrintJobController::class, 'update']);
            Route::post('print_jobs/move', [PrintJobController::class, 'move']);
            Route::delete('print_jobs/{printJob}', [PrintJobController::class, 'destroy']);
            Route::post('offer_sets', [OfferSetController::class, 'store']);
            Route::put('offer_sets/{offerSet}', [OfferSetController::class, 'update']);
            Route::delete('offer_sets/{offerSet}', [OfferSetController::class, 'destroy']);
        });
        Route::middleware('perm:service,2')->group(function () {
            Route::post('service_requests', [ServiceRequestController::class, 'store']);
            Route::put('service_requests/{serviceRequest}', [ServiceRequestController::class, 'update']);
            Route::delete('service_requests/{serviceRequest}', [ServiceRequestController::class, 'destroy']);
        });
        Route::middleware('perm:projects,2')->group(function () {
            Route::post('transactions/{transaction}/project', [ProjectController::class, 'linkOffer']);
            Route::post('projects', [ProjectController::class, 'store']);
            Route::put('projects/{project}', [ProjectController::class, 'update']);
            Route::delete('projects/{project}', [ProjectController::class, 'destroy']);
        });

        Route::post('account/password', [AccountController::class, 'password']);
        Route::put('payments/{payment}/cheque', [SalesController::class, 'cheque']);
        Route::post('undo/{token}', [DataController::class, 'undo'])->where('token', '[A-Za-z0-9]{32}');

        Route::post('stock_order', [RecordController::class, 'arrange'])->middleware('perm:inventory,2');
        Route::post('cover_sizes', [CoverSizesController::class, 'save'])->middleware('perm:inventory,2');
        Route::put('contact_types', [ContactTypeController::class, 'save'])->middleware('perm:contacts,2');
        // Money paid before its deal is in the system, kept on the client.
        Route::post('advances', [AdvanceController::class, 'store'])->middleware('perm:money,2');
        Route::delete('advances/{advance}', [AdvanceController::class, 'destroy'])->middleware('perm:money,2');
        Route::put('advances/{advance}/cheque', [AdvanceController::class, 'cheque'])->middleware('perm:money,2');
        Route::post('advances/{advance}/apply', [AdvanceController::class, 'apply'])->middleware('perm:sales,2');
        Route::middleware('perm:settings,2')->group(function () {
            Route::put('settings', [SettingsController::class, 'update']);
            Route::put('brand/{which}', [SettingsController::class, 'saveImage'])->whereIn('which', ['logo', 'hero']);
            Route::delete('brand/{which}', [SettingsController::class, 'removeImage'])->whereIn('which', ['logo', 'hero']);
        });
        Route::middleware('perm:purchasing,2')->group(function () {
            Route::post('purchase_orders', [PurchaseOrderController::class, 'store']);
            Route::put('purchase_orders/{purchaseOrder}', [PurchaseOrderController::class, 'update']);
            Route::post('purchase_orders/{purchaseOrder}/receive', [PurchaseOrderController::class, 'receive']);
            Route::delete('purchase_orders/{purchaseOrder}', [PurchaseOrderController::class, 'destroy']);
        });
        Route::middleware('perm:money,2')->group(function () {
            Route::post('expenses', [ExpenseController::class, 'store']);
            Route::put('expenses/{expense}', [ExpenseController::class, 'update']);
            Route::delete('expenses/{expense}', [ExpenseController::class, 'destroy']);
            Route::delete('payments/{payment}', [SalesController::class, 'destroyPayment']);
        });
        Route::middleware('perm:team,2')->group(function () {
            Route::post('payroll_payments', [PayrollController::class, 'store']);
            Route::delete('payroll_payments/{payrollPayment}', [PayrollController::class, 'destroy']);
        });

        // A downloaded document is also kept in the client's folder on the main computer.
        Route::post('documents', [DocumentController::class, 'store'])->middleware('perm:sales,1');

        // Accounts, backups and the bin: the owner only.
        Route::middleware('owner')->group(function () {
            Route::get('backup', [DataController::class, 'backup']);
            Route::get('backups', [DataController::class, 'backups']);
            Route::post('backups', [DataController::class, 'backupNow']);
            Route::put('backups/settings', [DataController::class, 'backupSettings']);
            Route::put('documents/folder', [DocumentController::class, 'setFolder']);
            Route::put('backups/mail', [DataController::class, 'backupMail']);
            Route::post('backups/mail/send', [DataController::class, 'emailBackupNow']);
            Route::post('backups/mail/pending', [DataController::class, 'emailPending']);
            Route::get('backups/{name}', [DataController::class, 'downloadBackup'])->where('name', '[A-Za-z0-9._-]+');
            Route::post('restore', [DataController::class, 'restore']);
            Route::post('restore/piece', [DataController::class, 'restorePiece']);
            Route::post('restore/finish', [DataController::class, 'restoreAssembled']);
            Route::post('sales/clear', [DataController::class, 'clearSales']);
            Route::post('deleted/{deletedRecord}/restore', [DataController::class, 'restoreDeleted']);
            Route::delete('deleted/{deletedRecord}', [DataController::class, 'forget']);
            Route::delete('deleted', [DataController::class, 'emptyBin']);
            Route::post('users', [AccountController::class, 'store']);
            Route::put('users/{user}', [AccountController::class, 'update']);
            Route::delete('users/{user}', [AccountController::class, 'destroy']);
        });

        $records = ['clients', 'products', 'bases', 'covers', 'suppliers', 'employees', 'services', 'price_tiers', 'currencies', 'cover_types', 'product_categories'];
        Route::post('{collection}', [RecordController::class, 'store'])->whereIn('collection', $records);
        Route::put('{collection}/{id}', [RecordController::class, 'update'])->whereIn('collection', $records)->whereNumber('id');
        Route::delete('{collection}/{id}', [RecordController::class, 'destroy'])->whereIn('collection', $records)->whereNumber('id');
    });
});
