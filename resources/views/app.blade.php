<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="csrf-token" content="{{ csrf_token() }}">
<meta name="base-url" content="{{ url('/') }}">
<title>Nestify Desk</title>
<link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
<link rel="stylesheet" href="{{ asset('assets/css/app.css') }}?v={{ filemtime(public_path('assets/css/app.css')) }}">
</head>
<body>
<div id="app">
  <aside id="rail">
    <div class="wordmark rail-brand">
      <div class="rail-mark" role="img" aria-label="nestify"></div>
      <b id="brand-mark" class="sr-only">Nestify</b>
      <span id="brand-sub" class="sr-only">Operations</span>
    </div>
    <nav id="nav">
      <button class="nav-btn" data-view="today" aria-current="true">
        <svg viewBox="0 0 20 20"><path d="M3 11l3.5 0 2-5 3 10 2-5H17"/></svg><span class="label">Today</span><span class="nav-count" id="nav-count-today"></span>
      </button>
      <button class="nav-btn" data-view="sales" data-need="sales">
        <svg viewBox="0 0 20 20"><path d="M5 2.5h7l3.5 3.5v11H5z"/><path d="M11.5 2.5v4h4"/><path d="M8 10.5h5M8 13.5h3.5"/></svg><span class="label">Sales</span><span class="nav-count" id="nav-count-sales"></span>
      </button>
      <button class="nav-btn" data-view="projects" data-need="projects">
        <svg viewBox="0 0 20 20"><path d="M3.5 17V8.5L10 3.5l6.5 5V17z"/><path d="M8 17v-4.5h4V17"/></svg><span class="label">Projects</span><span class="nav-count" id="nav-count-projects"></span>
      </button>
      <button class="nav-btn" data-view="inventory" data-need="inventory">
        <svg viewBox="0 0 20 20"><path d="M3 6.5L10 3l7 3.5v7L10 17l-7-3.5z"/><path d="M3 6.5L10 10l7-3.5M10 10v7"/></svg><span class="label">Inventory</span><span class="nav-count" id="nav-count-inventory"></span>
      </button>
      <button class="nav-btn" data-view="contacts" data-need="contacts">
        <svg viewBox="0 0 20 20"><circle cx="7.5" cy="7" r="2.6"/><path d="M3 16c0-2.5 2-4.2 4.5-4.2S12 13.5 12 16"/><path d="M13 5.2a2.6 2.6 0 010 4.6M14.5 15.6c0-2 .8-3.2 2.5-3.6"/></svg><span class="label">Contacts</span><span class="nav-count" id="nav-count-contacts"></span>
      </button>
      <button class="nav-btn" data-view="warranty" data-need="service">
        <svg viewBox="0 0 20 20"><path d="M10 2.5l6 2.3v4.6c0 3.7-2.5 6.6-6 8.1-3.5-1.5-6-4.4-6-8.1V4.8z"/><path d="M7.3 10l1.9 1.9 3.6-3.8"/></svg><span class="label">Warranty</span><span class="nav-count" id="nav-count-warranty"></span>
      </button>
      <button class="nav-btn" data-view="money" data-need="money">
        <svg viewBox="0 0 20 20"><path d="M3 6.5h14v9H3z"/><path d="M3 9.5h14"/><circle cx="13.5" cy="12.8" r="1.1"/></svg><span class="label">Money</span><span class="nav-count" id="nav-count-money"></span>
      </button>
      <button class="nav-btn" data-view="reports" data-need="reports">
        <svg viewBox="0 0 20 20"><path d="M4 16V9M8.7 16V5M13.3 16v-5M18 16H2"/></svg><span class="label">Reports</span><span class="nav-count"></span>
      </button>
      <button class="nav-btn" data-view="team" data-need="team">
        <svg viewBox="0 0 20 20"><circle cx="10" cy="6.5" r="3"/><path d="M4.5 16.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/></svg><span class="label">Team</span><span class="nav-count" id="nav-count-team"></span>
      </button>
    </nav>
    <div class="rail-foot">
      <button type="button" data-view="settings" id="settings-link">Company settings</button>
      <button type="button" id="theme-toggle">Switch appearance</button>
      <div class="row"><span id="sync-dot"></span><span id="sync-label">Connecting</span></div>
      <div class="row"><span id="ref-hint" class="mono tiny"></span></div>
      <div class="row"><span id="who" class="tiny"></span></div>
      <form method="POST" action="{{ route('logout') }}">@csrf<button type="submit">Sign out</button></form>
    </div>
  </aside>

  <div id="content">
    <header id="topbar">
      <h1 id="view-title">Today</h1>
      <div id="search-wrap">
        <svg viewBox="0 0 20 20"><circle cx="9" cy="9" r="5.5"/><path d="M13.2 13.2L17 17"/></svg>
        <input id="search" type="search" name="nestify-find" placeholder="Search anything  ⌘K" autocomplete="off" data-lpignore="true">
      </div>
      <button class="btn quiet hist" id="hist-undo" type="button" aria-label="Undo" title="Nothing to undo" disabled>
        <svg viewBox="0 0 20 20"><path d="M7.5 5L3.5 9l4 4"/><path d="M4 9h8a4.5 4.5 0 010 9h-2"/></svg>
      </button>
      <button class="btn quiet hist" id="hist-redo" type="button" aria-label="Redo" title="Nothing to redo" disabled>
        <svg viewBox="0 0 20 20"><path d="M12.5 5l4 4-4 4"/><path d="M16 9H8a4.5 4.5 0 000 9h2"/></svg>
      </button>
      <button class="btn quiet attn" id="attn" type="button" aria-label="Needs your attention" title="Needs your attention">
        <svg viewBox="0 0 20 20"><path d="M10 2.5l8 14H2z"/><path d="M10 8v4M10 14.2v.3"/></svg>
        <span class="bell-count" id="attn-count" hidden></span>
      </button>
      <button class="btn quiet bell" id="bell" type="button" aria-label="Notifications" title="Notifications">
        <svg viewBox="0 0 20 20"><path d="M5 14V9a5 5 0 0110 0v5l1.5 1.5h-13z"/><path d="M8.3 17.5a1.8 1.8 0 003.4 0"/></svg>
        <span class="bell-count" id="bell-count" hidden></span>
      </button>
      <button class="btn" id="second-action" type="button" hidden>Record a payment</button>
      <button class="btn primary" id="primary-action" type="button">New offer</button>
    </header>

    <main>
      <!-- ============ TODAY ============ -->

      <!-- ============ TODAY: the way into every page ============ -->
      <section class="view" id="view-today">
        <div class="home-hero">
          <div class="home-mark" role="img" aria-label="nestify"></div>
          <p class="home-greet" id="home-greet"></p>
        </div>
        <div class="home-grid" id="home-grid"></div>
      </section>

      <!-- ============ SALES ============ -->
      <section class="view" id="view-sales" hidden>
        <div class="section">
          <div class="section-head">
            <div class="segmented" id="sales-filter">
              <button type="button" data-f="open" aria-pressed="true">Open</button>
              <button type="button" data-f="all">All</button>
              <button type="button" data-f="orders">Sales orders</button>
              <button type="button" data-f="Quotation">Quotations</button>
              <button type="button" data-f="Agreement">Agreements</button>
              <button type="button" data-f="Invoiced">Invoiced</button>
              <button type="button" data-f="Delivered">Delivered</button>
              <button type="button" data-f="Handover" title="Deals whose project is handed over">Handover</button>
              <button type="button" data-f="Cancelled">Cancelled</button>
            </div>
            <div style="display:flex; gap:8px; align-items:center"><span class="tiny faint" id="sales-count"></span>
              <button class="btn sm" type="button" id="so-new" data-need="sales:2" title="Sold and delivered straight away, no quotation">New sales order</button></div>
          </div>
          <div class="tbl-tools">
            <input type="search" data-sf="q" placeholder="Search reference, client, site, item…" autocomplete="off">
            <select data-sf="client" aria-label="Client"></select>
            <select data-sf="ctype" aria-label="Client type"></select>
            <select data-sf="region" aria-label="Region"><option value="">All regions</option><option>West Bank</option><option>48 Region</option></select>
            <select data-sf="seller" aria-label="Sold by"></select>
            <select data-sf="month" aria-label="Month"></select>
            <button class="btn sm" type="button" data-who="office" aria-pressed="false" title="Written from the office (owner and admin accounts)">Office</button>
            <button class="btn sm" type="button" data-who="fromsales" aria-pressed="false" title="Written by a sales person (sales accounts)">Sales person</button>
            <button class="btn quiet sm" type="button" id="sf-clear" hidden>Clear filters</button>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr>
              <th>Reference</th><th>Client</th><th>Stage</th><th class="num">Total</th><th class="num">Balance</th><th>Age</th><th class="num c-cost">Margin</th>
            </tr></thead>
            <tbody id="sales-body"></tbody>
          </table></div></div>
        </div>
      </section>

      <!-- ============ INVENTORY ============ -->
      <section class="view" id="view-inventory" hidden>
        <div class="figures two" id="inv-figs"></div>
        <div class="segmented" id="inv-tabs">
          <button type="button" data-t="stock" aria-pressed="true">Stock</button>
          <button type="button" data-t="orders" data-need="purchasing">Purchase orders</button>
          <button type="button" data-t="suppliers" data-need="purchasing">Suppliers</button>
          <button type="button" data-t="deliver">To deliver</button>
          <button type="button" data-t="printing">Printing</button>
          <button type="button" data-t="services">Services</button>
          <button type="button" data-t="sets">Offer sets</button>
        </div>

        <div id="inv-pane-stock">
          <div class="section">
            <div class="section-head">
              <div><h2>Finished products</h2><p class="sub">Sold as one piece — door locks, DNAKE units, WiFi switches, accessories.</p></div>
              <div style="display:flex; gap:8px"><button class="btn quiet sm" type="button" data-add="categories" data-need="inventory:2">Categories</button>
              <button class="btn sm" type="button" data-add="product" data-need="inventory:2">Add product</button></div>
            </div>
            <div class="tbl-tools"><input type="search" data-ff="products" data-k="q" placeholder="Search products…" autocomplete="off"><select data-ff="products" data-k="g" aria-label="Category"></select><select data-ff="products" data-k="s" aria-label="Stock"><option value="">Any stock level</option><option value="low">Below reorder point</option><option value="out">Out of stock</option></select><span class="tiny faint" data-fcount="products"></span></div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Product</th><th>Category</th><th class="num c-cost">Cost</th><th class="num">On hand</th><th class="num">Reserved</th><th class="num">Incoming</th><th class="num">Available</th><th>Status</th></tr></thead>
              <tbody id="inv-products"></tbody>
            </table></div></div>
            <div class="pager" data-pager="products" hidden></div>
          </div>
          <div class="section" style="margin-top:26px">
            <div class="section-head">
              <div><h2>Bases</h2><p class="sub">The functional unit — unlasered, no finish. One base pairs with any cover in its line.</p></div>
              <button class="btn sm" type="button" data-add="base" data-need="inventory:2">Add base</button>
            </div>
            <div class="tbl-tools"><input type="search" data-ff="bases" data-k="q" placeholder="Search bases…" autocomplete="off"><select data-ff="bases" data-k="g" aria-label="Line"></select><select data-ff="bases" data-k="s" aria-label="Stock"><option value="">Any stock level</option><option value="low">Below reorder point</option><option value="out">Out of stock</option></select><span class="tiny faint" data-fcount="bases"></span></div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Base</th><th>Line</th><th class="num c-cost">Cost</th><th class="num">On hand</th><th class="num">Reserved</th><th class="num">Incoming</th><th class="num">Available</th><th>Status</th></tr></thead>
              <tbody id="inv-bases"></tbody>
            </table></div></div>
            <div class="pager" data-pager="bases" hidden></div>
          </div>
          <div class="section" style="margin-top:26px">
            <div class="section-head">
              <div><h2>Cover types</h2><p class="sub">An offer names the base and a cover type (Q, S…), priced as the base plus the type's add-on. The colours are chosen once the client agrees.</p></div>
              <button class="btn sm" type="button" data-add="ctype" data-need="inventory:2">Add cover type</button>
            </div>
            <div class="tbl-tools"><input type="search" data-ff="ctypes" data-k="q" placeholder="Search cover types…" autocomplete="off"><span class="tiny faint" data-fcount="ctypes"></span></div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Type</th><th>Name</th><th class="num">Adds for an end user</th><th class="num">Adds for a dealer</th><th class="num">Covers</th></tr></thead>
              <tbody id="inv-ctypes"></tbody>
            </table></div></div>
          </div>
          <div class="section" style="margin-top:26px">
            <div class="section-head">
              <div><h2>Covers</h2><p class="sub">Colour and finish faceplates, counted separately from the bases they clip onto.</p></div>
              <button class="btn sm" type="button" data-add="cover" data-need="inventory:2">Add cover</button>
            </div>
            <div class="tbl-tools"><input type="search" data-ff="covers" data-k="q" placeholder="Search covers…" autocomplete="off"><select data-ff="covers" data-k="g" aria-label="Type"></select><select data-ff="covers" data-k="z" aria-label="Size" hidden></select><select data-ff="covers" data-k="s" aria-label="Stock"><option value="">Any stock level</option><option value="low">Below reorder point</option><option value="out">Out of stock</option></select><span class="tiny faint" data-fcount="covers"></span></div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Cover</th><th>Type</th><th>Size</th><th>Finish</th><th class="num c-cost">Cost</th><th class="num">On hand</th><th class="num">Reserved</th><th class="num">Available</th><th>Status</th></tr></thead>
              <tbody id="inv-covers"></tbody>
            </table></div></div>
            <div class="pager" data-pager="covers" hidden></div>
          </div>
        </div>

        <div id="inv-pane-orders" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Purchase orders</h2><p class="sub">What you have ordered from suppliers. Receiving an order adds the stock and books the cost in one step.</p></div>
              <button class="btn sm primary" type="button" id="po-new">New purchase order</button>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Order</th><th>Supplier</th><th>Stage</th><th>Ordered</th><th>Expected</th><th class="num">Items</th><th class="num">Cost</th></tr></thead>
              <tbody id="po-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="inv-pane-services" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Labour and services</h2><p class="sub">Installation, programming, site visits… charged per hour, visit or point. They go on offers like items but carry no stock and no cost of goods.</p></div>
              <button class="btn sm" type="button" data-add="service" data-need="inventory:2">Add service</button>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Service</th><th>Charged per</th><th class="num">Rate</th><th class="num">On deals</th><th>Status</th></tr></thead>
              <tbody id="svc-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="inv-pane-sets" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Offer sets</h2><p class="sub">The rows you start an offer from — the usual switches, a partner's usual order. Save one from any offer with “Save as a set”; pick it from “Start from a set…” on the next.</p></div>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Set</th><th class="num">Rows</th><th>What is in it</th><th class="num">Used</th></tr></thead>
              <tbody id="sets-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="inv-pane-printing" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Covers to print</h2><p class="sub">Covers are kept blank and printed with each client's icons. Every agreed deal's covers: on the print list (write the icons), to print, printed, with the client. A blank cover is held when it is sent to print and leaves the shelf when it is printed. Deliveries take only the bases.</p></div>
              <div class="segmented" id="pj-filter">
                <button type="button" data-f="list" aria-pressed="true">Print list</button>
                <button type="button" data-f="to_print">To print</button>
                <button type="button" data-f="printed">Printed</button>
                <button type="button" data-f="delivered">With the client</button>
                <button type="button" data-f="wasted">Reprinted</button>
              </div>
            </div>
            <div class="figures" id="pj-figs" style="margin-bottom:14px"></div>
            <div class="tbl-tools">
              <button class="btn sm" type="button" id="pj-sheet">Print the list for the printer</button>
              <button class="btn sm primary" type="button" id="pj-bulk" hidden></button>
              <span class="tiny faint" id="pj-picked"></span>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th style="width:1%"><input type="checkbox" id="pj-all" aria-label="Choose all" style="width:auto"></th><th colspan="2">Client · deal</th><th>Cover</th><th class="num">Qty</th><th>Room · icons</th><th>Step</th></tr></thead>
              <tbody id="pj-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="inv-pane-deliver" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>To deliver</h2><p class="sub">Invoiced items not handed over yet. Whatever is on the shelf can go out with one click; the rest stays here until the stock arrives. Covers go through the print list.</p></div>
              <button class="btn sm primary" type="button" id="deliver-all" hidden>Deliver everything ready</button>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Deal</th><th>Client</th><th>Item</th><th class="num">Ordered</th><th class="num">Delivered</th><th class="num">Still to deliver</th><th>Status</th><th></th></tr></thead>
              <tbody id="deliver-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="inv-pane-suppliers" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Suppliers</h2><p class="sub">Who you buy from, and what you have spent with each.</p></div>
              <button class="btn sm" type="button" data-add="supplier" data-need="purchasing:2">Add supplier</button>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Supplier</th><th>Contact</th><th>Phone</th><th class="num">Orders</th><th class="num">Spent</th></tr></thead>
              <tbody id="sup-body"></tbody>
            </table></div></div>
          </div>
        </div>
      </section>

      <!-- ============ CONTACTS ============ -->
      <section class="view" id="view-projects" hidden>
        <div class="figures three" id="projects-figs"></div>
        <div class="section">
          <div class="section-head">
            <div class="segmented" id="projects-filter">
              <button type="button" data-f="all" aria-pressed="true">All</button>
              <button type="button" data-f="Apartment">Apartments</button>
              <button type="button" data-f="Villa">Villas</button>
              <button type="button" data-f="Building">Buildings</button>
              <button type="button" data-f="Office">Offices</button>
              <button type="button" data-f="Shop">Shops</button>
            </div>
          </div>
          <div class="tbl-tools">
            <input type="search" data-pf="q" placeholder="Search project, number, city, client, notes…" autocomplete="off">
            <select data-pf="region" aria-label="Region"><option value="">West Bank and 48</option><option>West Bank</option><option>48 Region</option></select>
            <select data-pf="city" aria-label="City"></select>
            <select data-pf="stage" aria-label="Stage"><option value="">Any stage</option><option value="none">No offer yet</option><option>Quotation</option><option>Agreement</option><option>Invoiced</option><option>Delivered</option><option>Installation</option><option>Programming</option><option>Support</option><option>Handover</option><option>Cancelled</option></select>
            <span class="tiny faint" id="pf-count"></span>
            <button class="btn quiet sm" type="button" id="pf-clear" hidden>Clear filters</button>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Number</th><th>Project</th><th>Type</th><th>Location</th><th>Client</th><th>Stage</th><th>Notes</th></tr></thead>
            <tbody id="projects-body"></tbody>
          </table></div></div>
        </div>
      </section>

      <!-- ============ WARRANTY: what each client has, until when, and their service requests ============ -->
      <section class="view" id="view-warranty" hidden>
        <div class="figures three" id="wr-figs"></div>
        <div class="section">
          <div class="section-head">
            <div><h2>Service requests</h2><p class="sub">A client calls with a problem: write it down, see if it is under warranty, and follow it to the end.</p></div>
            <div class="segmented" id="sr-filter">
              <button type="button" data-f="active" aria-pressed="true">Open</button>
              <button type="button" data-f="open">New</button>
              <button type="button" data-f="in_progress">In progress</button>
              <button type="button" data-f="done">Done</button>
              <button type="button" data-f="all">All</button>
            </div>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Opened</th><th>Client</th><th>Item</th><th>Problem</th><th>Warranty</th><th>Status</th></tr></thead>
            <tbody id="sr-body"></tbody>
          </table></div></div>
        </div>
        <div class="section">
          <div class="section-head">
            <div><h2>Warranty check</h2><p class="sub">Every offer and sales order that has been delivered, covered from the day of delivery. Search for the client, a phone number, an offer number or an item.</p></div>
          </div>
          <div class="tbl-tools">
            <input type="search" id="wr-q" placeholder="Client, phone, offer number, item…" autocomplete="off" style="max-width:420px">
            <select id="wr-state" aria-label="Warranty"><option value="">Covered or not</option><option value="in">Under warranty</option><option value="soon">Ends within 3 months</option><option value="out">Warranty ended</option></select>
            <span class="tiny faint" id="wr-count"></span>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Client</th><th>Offer</th><th>Delivered</th><th>Covered until</th><th></th></tr></thead>
            <tbody id="wr-body"></tbody>
          </table></div></div>
          <div class="pager" data-pager="warranty" hidden></div>
        </div>
      </section>

      <section class="view" id="view-contacts" hidden>
        <div class="figures two" id="contacts-figs"></div>
        <div class="section">
          <div class="section-head">
            <div class="segmented" id="contacts-filter">
              <button type="button" data-f="all" aria-pressed="true">Everyone</button>
              <button type="button" data-f="Dealer">Dealers</button>
              <button type="button" data-f="Partner">Partners</button>
              <button type="button" data-f="End User">End users</button>
            </div>
            <div style="display:flex; gap:8px"><button class="btn quiet sm" type="button" id="ct-open" data-need="contacts:2">Types</button>
            <button class="btn sm" type="button" data-add="client" data-need="contacts:2">Add contact</button></div>
          </div>
          <div class="tbl-tools">
            <input type="search" data-cf="q" placeholder="Search name, phone, email, notes…" autocomplete="off">
            <select data-cf="region" aria-label="Region"><option value="">All regions</option><option>West Bank</option><option>48 Region</option></select>
            <select data-cf="tier" aria-label="Price tier"></select>
            <select data-cf="title" aria-label="Title"><option value="">Anyone</option><option value="Mr.">Mr.</option><option value="Mrs.">Mrs.</option><option value="Ms.">Ms.</option><option value="none">Companies (no title)</option></select>
            <span class="tiny faint" id="cf-count"></span>
            <button class="btn quiet sm" type="button" id="cf-clear" hidden>Clear filters</button>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Name</th><th>Type</th><th>Region</th><th class="num">Discount</th><th class="num">Deals</th><th class="num">Agreed</th><th class="num">Outstanding</th><th>Last activity</th></tr></thead>
            <tbody id="contacts-body"></tbody>
          </table></div></div>
        </div>
        <div class="section">
          <div class="section-head">
            <div><p class="eyebrow">Price tiers</p><p class="tiny muted">Channels such as Dealer Gold or Partner Silver: the price column a contact is quoted from and the discount that comes with it.</p></div>
            <button class="btn sm" type="button" data-add="tier" data-need="settings:2">Add tier</button>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Tier</th><th>Priced from</th><th class="num">Channel discount</th><th class="num">Contacts</th><th class="num">Billed this year</th><th class="num">Yearly target</th></tr></thead>
            <tbody id="tiers-body"></tbody>
          </table></div></div>
        </div>
      </section>

      <!-- ============ MONEY ============ -->
      <section class="view" id="view-money" hidden>
        <div class="segmented" id="money-tabs">
          <button type="button" data-t="payments" aria-pressed="true">Client payments</button>
          <button type="button" data-t="expenses">Expenses</button>
          <button type="button" data-t="cheques">Cheques</button>
          <button type="button" data-t="ledger">Cash ledger</button>
        </div>

        <div id="money-pane-pl" hidden>
          <div class="split">
            <div class="panel">
              <div class="panel-head"><h3>Net result by month</h3><span class="tiny faint">Sales less cost of goods, expenses and salaries</span></div>
              <div class="chart-wrap" id="net-chart"></div>
              <div class="chart-legend" id="net-legend"></div>
            </div>
            <div class="panel">
              <div class="panel-head"><h3>Where the money goes</h3><span class="tiny faint">This year</span></div>
              <div class="table-wrap"><table><tbody id="cost-split"></tbody></table></div>
            </div>
          </div>
          <div class="section" style="margin-top:22px">
            <div class="section-head">
              <div><h2>Monthly profit and loss</h2><p class="sub">Stock purchases are not counted as an expense here — they reach the accounts as cost of goods when the item is delivered, so nothing is counted twice.</p></div>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Month</th><th class="num">Sales</th><th class="num">Cost of goods</th><th class="num">Gross margin</th><th class="num">Expenses</th><th class="num">Salaries</th><th class="num">Net</th><th class="num">Collected</th></tr></thead>
              <tbody id="pl-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="money-pane-expenses" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Expenses</h2><p class="sub">Everything Nestify spends outside salaries. Stock purchases entered here still restock the item.</p></div>
              <button class="btn sm primary" type="button" data-add="expense" data-need="money:2">Add expense</button>
            </div>
            <div class="tbl-tools">
              <input type="search" data-mf="exp" data-k="q" placeholder="Search description, paid to, notes…" autocomplete="off">
              <select data-mf="exp" data-k="cat" aria-label="Category"></select>
              <select data-mf="exp" data-k="method" aria-label="Method"><option value="">Any method</option><option>Cash</option><option>Bank Transfer</option><option>Cheque</option></select>
              <select data-mf="exp" data-k="month" aria-label="Month"></select>
              <span class="tiny faint" data-mcount="exp"></span>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Paid to</th><th>Method</th><th class="num">Amount</th></tr></thead>
              <tbody id="exp-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="money-pane-cheques" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Cheque book</h2><p class="sub">Every cheque clients gave: in hand until it is deposited at the bank.</p></div>
              <div class="segmented" id="cheque-filter">
                <button type="button" data-f="received" aria-pressed="true">In hand</button>
                <button type="button" data-f="deposited">Deposited</button>
                <button type="button" data-f="all">All</button>
              </div>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Can be cashed</th><th>Client</th><th>Cheque</th><th class="num">Amount</th><th>Stands</th><th></th></tr></thead>
              <tbody id="cheque-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="money-pane-payments">
          <div class="section">
            <div class="section-head">
              <div><h2>Client payments</h2><p class="sub">Record money a client paid: onto one of their offers, agreements or sales orders, or kept on the client's account until the deal is written.</p></div>
            </div>
            <div class="panel-head" style="padding:0 0 8px"><h3>Kept on the client's account</h3><span class="tiny faint">Paid before the deal was in the system — put it on the deal when it is written</span></div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Date</th><th>Client</th><th>For</th><th>Method</th><th>Note</th><th class="num">Amount</th><th>Where it is</th><th></th></tr></thead>
              <tbody id="adv-body"></tbody>
            </table></div></div>
            <div class="panel-head" style="padding:22px 0 8px"><h3>Recent payments on deals</h3><span class="tiny faint">The last 50</span></div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Date</th><th>Client</th><th>Deal</th><th>Method</th><th>Note</th><th class="num">Amount</th></tr></thead>
              <tbody id="cpay-body"></tbody>
            </table></div></div>
          </div>
        </div>

        <div id="money-pane-ledger" hidden>
          <div class="section">
            <div class="section-head">
              <div><h2>Cash ledger</h2><p class="sub">Every movement in and out, newest first — client payments, expenses, purchase orders and salaries in one list.</p></div>
              <div class="segmented" id="ledger-filter">
                <button type="button" data-f="all" aria-pressed="true">All</button>
                <button type="button" data-f="in">In</button>
                <button type="button" data-f="out">Out</button>
              </div>
            </div>
            <div class="tbl-tools">
              <input type="search" data-mf="led" data-k="q" placeholder="Search client, description, reference…" autocomplete="off">
              <select data-mf="led" data-k="kind" aria-label="Kind"><option value="">Every kind</option><option>Client payment</option><option>Refund</option><option>Expense</option><option>Salary</option></select>
              <select data-mf="led" data-k="method" aria-label="Method"><option value="">Any method</option><option>Cash</option><option>Bank Transfer</option><option>Cheque</option></select>
              <select data-mf="led" data-k="month" aria-label="Month"></select>
              <span class="tiny faint" data-mcount="led"></span>
            </div>
            <div class="panel"><div class="table-wrap"><table>
              <thead><tr><th>Date</th><th>Movement</th><th>Reference</th><th>Method</th><th class="num">In</th><th class="num">Out</th></tr></thead>
              <tbody id="ledger-body"></tbody>
            </table></div></div>
          </div>
        </div>
      </section>

      <!-- ============ REPORTS ============ -->
      <section class="view" id="view-reports" hidden>
        <div class="section-head" style="margin-bottom:14px">
          <div class="field" style="min-width:220px; margin:0"><label for="rep-month">Month</label><select id="rep-month"></select></div>
          <button class="btn sm" type="button" id="rep-xlsx">Download this report (Excel)</button>
        </div>
        <div class="tbl-tools">
          <input type="search" data-rf="q" placeholder="Search client, reference, item, description…" autocomplete="off">
          <select data-rf="client" aria-label="Client"></select>
          <span class="tiny faint" id="rf-note"></span>
          <button class="btn quiet sm" type="button" id="rf-clear" hidden>Clear filters</button>
        </div>
        <div class="figures" id="rep-figs"></div>
        <div class="section" id="rep-team-sec">
          <div class="section-head"><div><h2>Team</h2><p class="sub">People on payroll, what they cost a month, and the salaries paid in the month chosen.</p></div></div>
          <div class="figures three" id="rep-team"></div>
        </div>
        <div class="section">
          <div class="section-head"><div><h2>Money in and out</h2><p class="sub">Cash that actually moved this month, in US dollars.</p></div></div>
          <div class="split">
            <div class="panel"><div class="panel-head"><h3>Received</h3><span class="tiny faint" id="rep-in-sum"></span></div>
              <div class="table-wrap"><table><thead><tr><th>Date</th><th>From</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody id="rep-in"></tbody></table></div></div>
            <div class="panel"><div class="panel-head"><h3>Paid out</h3><span class="tiny faint" id="rep-out-sum"></span></div>
              <div class="table-wrap"><table><thead><tr><th>Date</th><th>What</th><th>Kind</th><th class="num">Amount</th></tr></thead><tbody id="rep-out"></tbody></table></div></div>
          </div>
        </div>
        <div class="section">
          <div class="section-head"><div><h2>Due this month</h2><p class="sub">Payment stages, and deal balances without stages, that fall due in the chosen month.</p></div><span class="tiny faint" id="rep-due-sum"></span></div>
          <div class="panel"><div class="table-wrap"><table><thead><tr><th>Due on</th><th>Client</th><th>Reference</th><th>For</th><th>Status</th><th class="num">Amount</th></tr></thead><tbody id="rep-due"></tbody></table></div></div>
        </div>
        <div class="section">
          <div class="section-head"><div><h2>Approved offers</h2><p class="sub">Offers that became an agreement this month.</p></div><span class="tiny faint" id="rep-approved-sum"></span></div>
          <div class="panel"><div class="table-wrap"><table><thead><tr><th>Reference</th><th>Client</th><th>Approved on</th><th>Stage now</th><th class="num">Total</th><th class="num">Still owed</th></tr></thead><tbody id="rep-approved"></tbody></table></div></div>
        </div>
        <div class="section">
          <div class="section-head"><div><h2>Still to collect</h2><p class="sub">What clients owe today on deals that are not cancelled.</p></div><span class="tiny faint" id="rep-owed-sum"></span></div>
          <div class="panel"><div class="table-wrap"><table><thead><tr><th>Reference</th><th>Client</th><th>Stage</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Owed</th></tr></thead><tbody id="rep-owed"></tbody></table></div></div>
        </div>
        <div class="section">
          <div class="section-head"><div><h2>Stock this month</h2><p class="sub">Received from suppliers, returned by clients and delivered out during the month, next to what is on the shelf today.</p></div></div>
          <div class="tbl-tools">
            <select data-rf="kind" aria-label="Kind"><option value="">Products, bases and covers</option><option value="product">Products</option><option value="base">Bases</option><option value="cover">Covers</option></select>
            <select data-rf="moved" aria-label="Movement"><option value="">Every item</option><option value="1">Only items that moved this month</option></select>
          </div>
          <div class="panel"><div class="table-wrap"><table><thead><tr><th>Item</th><th>Kind</th><th class="num">Received</th><th class="num">Returned</th><th class="num">Delivered</th><th class="num">Net change</th><th class="num">On hand now</th></tr></thead><tbody id="rep-stock"></tbody></table></div></div>
        </div>
      </section>

      <!-- ============ TEAM ============ -->
      <section class="view" id="view-team" hidden>
        <div class="section">
          <div class="section-head">
            <div><h2 id="payroll-title">Payroll</h2><p class="sub">Salary data is restricted to the owner by database rules — staff accounts see this page empty, whatever they do.</p></div>
            <button class="btn sm" type="button" data-add="employee" data-need="team:2">Add person</button>
          </div>
          <div class="tbl-tools">
            <input type="search" data-tf="emp" data-k="q" placeholder="Search name, role, notes…" autocomplete="off">
            <select data-tf="emp" data-k="role" aria-label="Role"></select>
            <select data-tf="emp" data-k="status" aria-label="This month"><option value="">Everyone</option><option value="due">Not paid this month</option><option value="paid">Paid this month</option><option value="inactive">Inactive</option></select>
            <span class="tiny faint" data-tcount="emp"></span>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Person</th><th>Role</th><th class="num">Monthly</th><th>This month</th><th></th></tr></thead>
            <tbody id="payroll-body"></tbody>
          </table></div></div>
        </div>
        <div class="section">
          <div class="section-head"><div><h2>Payment history</h2></div></div>
          <div class="tbl-tools">
            <input type="search" data-tf="hist" data-k="q" placeholder="Search person…" autocomplete="off">
            <select data-tf="hist" data-k="month" aria-label="Month"></select>
            <select data-tf="hist" data-k="method" aria-label="Method"><option value="">Any method</option><option>Cash</option><option>Bank Transfer</option><option>Cheque</option></select>
            <span class="tiny faint" data-tcount="hist"></span>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Month</th><th>Person</th><th>Paid on</th><th class="num">Amount</th></tr></thead>
            <tbody id="payhist-body"></tbody>
          </table></div></div>
        </div>
      </section>

      <!-- ============ SETTINGS ============ -->
      <section class="view" id="view-settings" hidden>
        <div class="section" data-need="settings:2">
          <div class="section-head">
            <div><h2>Company</h2><p class="sub">These details head every quotation, agreement and invoice you print.</p></div>
          </div>
          <div class="panel panel-pad">
            <div class="grid g2">
              <div class="field"><label for="s-name">Trading name</label><input id="s-name" type="text" placeholder="Nestify"></div>
              <div class="field"><label for="s-tagline">Line under the name</label><input id="s-tagline" type="text" placeholder="where your home gets a brain."></div>
              <div class="field"><label for="s-phone">Phone</label><input id="s-phone" type="text"></div>
              <div class="field"><label for="s-email">Email</label><input id="s-email" type="text"></div>
              <div class="field"><label for="s-website">Website</label><input id="s-website" type="text"></div>
              <div class="field"><label for="s-address">Address</label><input id="s-address" type="text"></div>
              <div class="field"><label for="s-vat">VAT rate shown on documents (%)</label><input id="s-vat" type="number" step="0.1" min="0" class="mono"></div>
              <div class="field"><label for="s-validity">Quotation valid for (days)</label><input id="s-validity" type="number" step="1" min="1" class="mono"></div>
            </div>
          </div>
        </div>
        <div class="section" data-need="settings:2">
          <div class="section-head"><div><h2>The branded offer</h2><p class="sub">The white cover, the opening page (paragraph, notes and a picture) and the back page of the Full quotation. The Plain version uses none of this; the logo also heads every other document.</p></div></div>
          <div class="panel panel-pad">
            <div class="grid g2">
              <div class="field"><label>Logo</label><div class="brand-box" id="s-logo-box"></div></div>
              <div class="field"><label>Picture under the notes on page 2 (empty = the protocols picture)</label><div class="brand-box" id="s-hero-box"></div></div>
            </div>
            <input type="file" id="s-image-file" accept="image/png,image/jpeg,image/webp" hidden>
            <div class="grid" style="margin-top:14px">
              <div class="field"><label for="s-intro">Opening paragraph</label><textarea id="s-intro" rows="4" placeholder="Thank you for considering Nestify for your smart home…"></textarea></div>
              <div class="field"><label for="s-bullets">What the customer should know — one line each</label><textarea id="s-bullets" rows="5" placeholder="Prices include supply and programming&#10;Installation is scheduled after the deposit"></textarea></div>
              <div class="field"><label for="s-cover-note">Line at the foot of the cover</label><input id="s-cover-note" type="text" placeholder="welcome to smarter living."></div>
            </div>
            <p class="tiny muted" style="margin-top:10px">Text is saved with the Save settings button below; images are saved as soon as you choose them.</p>
          </div>
        </div>
        <div class="section" data-need="settings:2">
          <div class="section-head"><div><h2>Document wording</h2><p class="sub">Shown at the foot of each document type.</p></div></div>
          <div class="panel panel-pad">
            <div class="grid">
              <div class="field"><label for="s-terms-q">Quotation terms</label><textarea id="s-terms-q"></textarea></div>
              <div class="field"><label for="s-terms-a">Agreement terms</label><textarea id="s-terms-a"></textarea></div>
              <div class="field"><label for="s-terms-i">Invoice terms and payment details</label><textarea id="s-terms-i"></textarea></div>
              <div class="field"><label for="s-terms-w">Warranty certificate terms</label><textarea id="s-terms-w"></textarea></div>
            </div>
          </div>
        </div>
        <div class="section" data-need="settings:2">
          <div class="section-head">
            <div><h2>Currencies</h2><p class="sub">The books are kept in US dollars. Add the currencies you quote in and today's rate; each offer keeps the rate it was written at, and every report converts back to dollars.</p></div>
            <button class="btn sm" type="button" id="cur-add">Add currency</button>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Code</th><th>Name</th><th>Symbol</th><th class="num">Units per $1</th><th class="num">Deals</th></tr></thead>
            <tbody id="cur-body"></tbody>
          </table></div></div>
        </div>
        <div class="section" data-need="settings:2">
          <div class="section-head"><div><h2>Thresholds</h2><p class="sub">When Today should start warning you.</p></div></div>
          <div class="panel panel-pad">
            <div class="grid g3">
              <div class="field"><label for="s-overdue">Invoice counts as overdue after (days)</label><input id="s-overdue" type="number" step="1" min="1" class="mono"></div>
              <div class="field"><label for="s-stale">Quotation goes stale after (days)</label><input id="s-stale" type="number" step="1" min="1" class="mono"></div>
              <div class="field"><label for="s-variance">Flag a price this far off the book ($)</label><input id="s-variance" type="number" step="1" min="0" class="mono"></div>
              <div class="field"><label for="s-warranty">Warranty on what is delivered (months)</label><input id="s-warranty" type="number" step="1" min="0" class="mono"></div>
            </div>
            <div style="margin-top:18px; display:flex; gap:10px">
              <button class="btn primary" type="button" id="s-save">Save settings</button>
              <span class="tiny faint" id="s-saved" style="align-self:center"></span>
            </div>
          </div>
        </div>
        <div class="section" id="data-section" hidden>
          <div class="section-head"><div><h2>Your data</h2><p class="sub">Keep a copy somewhere safe — a USB stick or Google Drive. The backup holds every record, including Recently deleted; the spreadsheet is for reading and sharing.</p></div></div>
          <div class="panel panel-pad">
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center">
              <button class="btn primary" type="button" id="data-backup">Back up now</button>
              <button class="btn" type="button" id="data-xlsx">Download as a spreadsheet</button>
              <button class="btn danger" type="button" id="data-restore">Restore from a backup…</button>
              <input type="file" id="data-file" accept=".json,.gz,application/json,application/gzip" hidden>
            </div>
            <div style="margin-top:14px; padding-top:14px; border-top:1px solid var(--line); display:flex; gap:12px; align-items:center; flex-wrap:wrap">
              <button class="btn danger" type="button" id="data-clear-sales">Start sales from scratch…</button>
              <span class="tiny muted">Deletes every offer, agreement, invoice, sales order and project, with their payments, deliveries and cover printing. Clients, stock, expenses and the team stay. A backup is made first.</span>
            </div>
            <p class="tiny muted" style="margin-top:12px">Back up now keeps a full copy on the server and downloads it to this computer. Restoring replaces everything in the system with the file's contents. Accounts and passwords stay as they are, and a copy of the current data is kept on the server first.</p>
            <div class="grid g2" style="margin-top:18px; align-items:end">
              <div class="field"><label for="ab-days">Automatic backup</label>
                <select id="ab-days"><option value="0">Off</option><option value="1">Every day</option><option value="7">Every week</option><option value="14">Every 2 weeks</option><option value="30">Every month</option></select></div>
              <label style="display:flex; gap:8px; align-items:center; text-transform:none; letter-spacing:0; margin:0 0 10px"><input type="checkbox" id="ab-download" style="width:auto"> Download each automatic backup to this computer</label>
            </div>
            <p class="tiny muted" id="ab-status"></p>
            <div class="grid g2" style="margin-top:14px; align-items:end">
              <div class="field"><label for="docs-folder">Downloaded documents are also kept in</label>
                <input id="docs-folder" type="text" class="mono" placeholder="C:\Users\…\Documents\Price offers" autocomplete="off"></div>
              <div><button class="btn" type="button" id="docs-folder-save">Save folder</button></div>
            </div>
            <p class="tiny muted">Every PDF downloaded from the system is also saved on this computer, in a folder per client. Leave it empty for "Price offers" next to the app.</p>
            <div class="table-wrap" style="margin-top:8px"><table>
              <thead><tr><th>Copy kept on the server</th><th>Made</th><th class="num">Size</th><th></th></tr></thead>
              <tbody id="ab-list"></tbody>
            </table></div>
          </div>
          <!-- A copy away from this computer: each automatic backup, by email -->
          <div class="panel panel-pad" style="margin-top:14px">
            <div style="display:flex; justify-content:space-between; gap:12px; align-items:flex-start; flex-wrap:wrap">
              <div><h3 style="font-size:14px">Email the backups</h3>
                <p class="tiny muted" style="margin-top:4px; max-width:620px">Each automatic backup is also sent, compressed, to this address, so the data is safe even if this computer breaks or is lost. Use the details of the mailbox that sends it (your nestify.ps email's mail server, or a Gmail address with an app password).</p></div>
              <label style="display:flex; gap:8px; align-items:center; text-transform:none; letter-spacing:0; margin:0"><input type="checkbox" id="bm-enabled" style="width:auto"> Email each automatic backup</label>
            </div>
            <div class="grid g3" style="margin-top:14px">
              <div class="field"><label for="bm-to">Send to</label><input id="bm-to" type="email" placeholder="support@nestify.ps"></div>
              <div class="field"><label for="bm-host">Mail server (SMTP)</label><input id="bm-host" type="text" placeholder="mail.nestify.ps or smtp.gmail.com"></div>
              <div class="field"><label for="bm-security">Security and port</label>
                <select id="bm-security"><option value="ssl">SSL · port 465</option><option value="tls">TLS · port 587</option></select></div>
              <div class="field"><label for="bm-user">Sending email address</label><input id="bm-user" type="text" autocomplete="off" placeholder="backups@nestify.ps"></div>
              <div class="field"><label for="bm-pass">Its password</label><input id="bm-pass" type="password" autocomplete="new-password"></div>
              <div class="field"><label for="bm-port">Port</label><input id="bm-port" type="number" min="1" max="65535" class="mono"></div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-top:6px">
              <button class="btn primary" type="button" id="bm-save">Save</button>
              <button class="btn" type="button" id="bm-send">Email a backup now</button>
              <span class="tiny muted" id="bm-status"></span>
            </div>
          </div>
        </div>
        <div class="section" id="trash-section" hidden>
          <div class="section-head">
            <div><h2>Recently deleted</h2><p class="sub">Anything removed waits here until you restore it or clear it on purpose.</p></div>
            <button class="btn sm danger" type="button" id="trash-empty">Clear all</button>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Item</th><th>Kind</th><th>Removed</th><th></th></tr></thead>
            <tbody id="trash-body"></tbody>
          </table></div></div>
        </div>
        <div class="section" id="accounts-section" hidden>
          <div class="section-head">
            <div><h2>Accounts</h2><p class="sub">Who can sign in. Staff accounts use everything except payroll and company settings.</p></div>
            <button class="btn sm" type="button" id="acc-add">Add account</button>
          </div>
          <div class="panel"><div class="table-wrap"><table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
            <tbody id="acc-body"></tbody>
          </table></div></div>
        </div>
        <div class="section">
          <div class="section-head"><div><h2>Your password</h2><p class="sub">At least eight characters.</p></div></div>
          <div class="panel panel-pad">
            <div class="grid g3">
              <div class="field"><label for="pw-current">Current password</label><input id="pw-current" type="password" autocomplete="current-password"></div>
              <div class="field"><label for="pw-new">New password</label><input id="pw-new" type="password" autocomplete="new-password"></div>
              <div class="field"><label>&nbsp;</label><button class="btn" type="button" id="pw-save">Change password</button></div>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</div>

<!-- ============ OVERLAYS ============ -->
<div class="overlay" id="composer" hidden>
  <div class="sheet">
    <div class="sheet-head">
      <h3 id="of-title">New price offer</h3>
      <div style="display:flex; gap:8px">
        <button class="btn quiet sm" type="button" id="of-full" title="Use the full height of the screen">Full view</button>
        <button class="btn quiet sm" type="button" id="of-cancel">Discard</button>
        <button class="btn primary sm" type="button" id="of-save">Save quotation</button>
      </div>
    </div>
    <div class="sheet-body">
      <div class="grid g5">
        <div class="field"><label for="of-client">Client</label><div style="display:flex; gap:6px">
          <select id="of-sal" style="width:78px; flex:none" aria-label="Title" title="How the offer addresses the client"><option value="">—</option><option>Mr.</option><option>Mrs.</option><option>Ms.</option></select>
          <select id="of-client" hidden></select>
          <div style="position:relative; flex:1; min-width:0"><input id="of-client-q" autocomplete="off" placeholder="Type to search…" style="width:100%" aria-label="Client">
          <div id="of-client-list" class="pick-list" style="right:auto; min-width:280px" hidden></div></div></div></div>
        <div class="field"><label for="of-region">Region</label><select id="of-region"><option value="West Bank">West Bank</option><option value="48 Region">48 Region</option></select></div>
        <div class="field"><label for="of-date">Date</label><input id="of-date" type="date" class="mono"></div>
        <div class="field"><label for="of-cur">Quote in</label><div style="display:flex; gap:6px"><select id="of-cur" style="flex:1"></select>
          <input id="of-rate" type="number" step="0.0001" min="0" class="mono" style="width:96px" title="Units per $1 on this offer" hidden></div>
          <div class="tiny faint" id="of-rate-note" hidden></div></div>
        <div class="field"><label>Reference</label><div class="mono" id="of-ref" style="font-size:17px; padding-top:6px; letter-spacing:-0.02em">—</div></div>
      </div>
      <div class="grid g2">
        <div class="field"><label>Deal type</label><div class="choice" id="of-type">
          <label><input type="radio" name="oftype" value="Direct" checked><span>Direct project</span></label>
          <label><input type="radio" name="oftype" value="Partner"><span>Partner</span></label>
        </div>
          <div id="of-engineer-wrap" hidden style="margin-top:8px"><label for="of-engineer">Responsible engineer (optional)</label>
            <input id="of-engineer" type="text" placeholder="The partner's engineer on this job" autocomplete="off"></div></div>
        <div class="field"><label>Programming</label><div class="choice" id="of-service">
          <label><input type="radio" name="ofservice" value="With Programming" checked><span>Included</span></label>
          <label><input type="radio" name="ofservice" value="Without Programming"><span>Supply only</span></label>
        </div></div>
      </div>

      <div class="grid g2">
        <div class="field"><label for="of-site">Site or project</label><input id="of-site" type="text" placeholder="Villa 12, Rawabi"></div>
        <div class="field"><label for="of-table-title">Heading over the items table (printed)</label><input id="of-table-title" type="text" placeholder="Curved tempered glass &amp; aluminium frame — Matte / Glossy finish"></div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Items</h3>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
            <select id="of-set" style="max-width:220px; height:32px; padding:4px 8px; font-size:13px"></select>
            <button class="btn quiet sm" type="button" id="of-set-save">Save as a set</button>
            <select id="of-ctype-all" style="max-width:200px; height:32px; padding:4px 8px; font-size:13px" hidden aria-label="Cover type for every base"></select>
            <button class="btn quiet sm" type="button" id="of-clear-empty">Remove empty rows</button>
          </div></div>
        <div class="panel-pad" id="of-lines"></div>
        <div class="panel-pad" style="padding-top:0"><button class="btn sm" type="button" id="of-add">+ Add line</button></div>
        <div class="panel-pad" style="padding-top:0"><div class="totals" id="of-totals"></div></div>
      </div>

      <div class="grid g2">
        <div class="field"><label for="of-disc-pick">Discount on the total</label>
          <div style="display:flex; gap:6px"><select id="of-disc-pick" style="flex:1"></select>
            <input id="of-disc" type="number" step="0.1" min="0" max="95" class="mono" style="width:84px" value="0" title="Discount (%)" aria-label="Discount (%)"></div>
          <div class="tiny faint" id="of-disc-note"></div></div>
        <div class="field"><label for="of-seller">Sold by</label><input id="of-seller" type="text" list="seller-list" placeholder="Who is handling this" autocomplete="off"><datalist id="seller-list"></datalist></div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Payment schedule</h3>
          <div style="display:flex; gap:8px">
            <button class="btn sm" type="button" id="of-ms-standard">Standard 40 / 50 / 10</button>
            <button class="btn sm" type="button" id="of-ms-add">Add stage</button>
          </div>
        </div>
        <div class="panel-pad" id="of-milestones"></div>
      </div>

      <div id="of-advances" hidden></div>
      <div class="grid g3">
        <div class="field" id="of-paid-wrap"><label for="of-paid">Paid now</label><input id="of-paid" type="number" min="0" step="1" value="0" class="mono"></div>
        <div class="field" id="of-method-wrap"><label for="of-method">Method</label><select id="of-method"><option>Cash</option><option>Bank Transfer</option><option>Cheque</option></select></div>
        <div class="field of-cq" hidden><label for="of-cq-no">Cheque number</label><input id="of-cq-no" type="text" class="mono"></div>
        <div class="field of-cq" hidden><label for="of-cq-bank">Bank</label><input id="of-cq-bank" type="text"></div>
        <div class="field of-cq" hidden><label for="of-cq-due">Can be cashed on</label><input id="of-cq-due" type="date" class="mono"></div>
        <div class="field"><label for="of-due">Balance due by</label><input id="of-due" type="date" class="mono"></div>
        <div class="field"><label for="of-warranty">Warranty (months)</label><input id="of-warranty" type="number" min="0" step="1" class="mono"></div>
      </div>
      <div class="field"><label for="of-notes">Notes on the offer</label><input id="of-notes" type="text" placeholder="Scope, floors covered, delivery expectations…"></div>
    </div>
  </div>
</div>

<div class="overlay" id="drawer-overlay" hidden>
  <div class="sheet drawer" id="drawer">
    <div class="drawer-grip" id="drawer-grip" title="Drag to make the panel wider or narrower" aria-hidden="true"></div>
    <div class="sheet-head"><h3 id="drawer-title">Record</h3>
      <div style="display:flex; gap:4px"><button class="btn quiet sm" type="button" id="drawer-wide" title="Full width">Expand</button><button class="btn quiet sm" type="button" id="drawer-close">Close</button></div></div>
    <div class="sheet-body" id="drawer-body"></div>
  </div>
</div>

<div class="overlay" id="form-overlay" hidden>
  <div class="sheet">
    <div class="sheet-head"><h3 id="form-title">Edit</h3><button class="btn quiet sm" type="button" id="form-close">Close</button></div>
    <div class="sheet-body" id="form-body"></div>
    <div class="sheet-foot">
      <button class="btn danger" type="button" id="form-delete" hidden style="margin-right:auto">Delete</button>
      <button class="btn quiet" type="button" id="form-cancel">Cancel</button>
      <button class="btn primary" type="button" id="form-save">Save</button>
    </div>
  </div>
</div>

<div class="overlay" id="doc-overlay" hidden>
  <div class="sheet" id="doc-sheet">
    <div class="sheet-head doc-head">
      <h3 id="doc-title">Document</h3>
      <button class="btn quiet sm" type="button" id="doc-close">Close</button>
      <div class="doc-tools">
        <div class="segmented" id="doc-style">
          <button type="button" data-t="brand" aria-pressed="true">Full</button>
          <button type="button" data-t="plain">Plain</button>
        </div>
        <select id="doc-ship" hidden aria-label="Which shipment" style="width:auto; height:32px; padding:4px 8px; font-size:13px"></select>
        <span class="grow"></span>
        <button class="btn quiet sm" type="button" id="doc-full" title="See the document on the whole screen (Esc to return)">Full screen</button>
        <button class="btn quiet sm" type="button" id="doc-local" hidden title="Keep the PDFs in folders on this computer too">Folder on this computer…</button>
        <button class="btn sm" type="button" id="doc-print">Print</button>
        <button class="btn sm primary" type="button" id="doc-pdf">Download PDF</button>
      </div>
    </div>
    <div class="sheet-body"><div id="doc"></div></div>
  </div>
</div>

<div class="overlay" id="palette" hidden>
  <div class="sheet">
    <input id="p-input" type="text" placeholder="Jump to a client, reference, product or order…" autocomplete="off">
    <div class="p-results" id="p-results"></div>
  </div>
</div>

<div id="tip" hidden></div>
<div id="toast" hidden></div>

<script src="{{ asset('assets/js/app.js') }}?v={{ filemtime(public_path('assets/js/app.js')) }}"></script>
</body>
</html>
