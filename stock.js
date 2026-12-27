// LocalBiz - branch stock, Excel imports and the sticky section buttons.
(function () {
    const productArea = document.getElementById("productSection");
    const branchArea = document.getElementById("branchSection");
    const allowed = () => ["platform_admin", "owner", "admin"].includes(currentBusinessRole);

    const section = document.createElement("section");
    section.className = "management-section";
    section.id = "stockSection";
    section.hidden = true;
    section.innerHTML = `
        <h2>Branch Stock</h2>
        <h3>Stock in all branches</h3>
        <p>Each cell shows available stock. Total in shop and reserved are in brackets.</p>
        <div style="overflow-x:auto"><table id="stockOverview" style="border-collapse:collapse;width:100%"></table></div>
        <h3>Add stock</h3>
        <div class="form-grid">
            <div><label for="stockBranch">Branch</label><select id="stockBranch"></select></div>
            <div><label for="stockSearch">Find product</label>
                <input type="text" id="stockSearch" placeholder="Name or SKU"></div>
        </div>
        <p><button type="button" class="primary-button" id="stockRefresh">Refresh</button></p>
        <div id="stockMessage" class="message" role="status"></div>
        <div id="stockList"></div>
        <h3>Import stock from Excel</h3>
        <p><button type="button" id="stockTemplate">Download stock template</button></p>
        <div class="form-grid">
            <div><label for="stockMode">The quantities in the file</label>
                <select id="stockMode">
                    <option value="add">Are new stock (add to existing)</option>
                    <option value="set">Are the full count (replace existing)</option>
                </select></div>
            <div><label for="stockFile">Excel file</label>
                <input type="file" id="stockFile" accept=".xlsx,.xls,.csv"></div>
        </div>
        <ul id="stockImportResult"></ul>`;
    productArea.after(section);

    const find = id => section.querySelector("#" + id);
    const branchSelect = find("stockBranch");
    const message = find("stockMessage");
    let branches = [], products = [], stock = [];
    let latest = 0;
    const drafts = new Map(); // typed quantities survive a refresh

    const record = (branchId, productId) =>
        stock.find(r => r.branch_id === branchId && r.product_id === productId) ||
        { quantity: 0, reserved_quantity: 0 };

    async function loadStock() {
        const request = ++latest;
        const [b, p, s] = await Promise.all([
            localBizClient.from("business_branches").select("id, branch_name")
                .eq("business_id", currentBusinessId).eq("is_active", true).order("branch_name"),
            localBizClient.from("products").select("id, product_name, sku")
                .eq("business_id", currentBusinessId).order("product_name"),
            localBizClient.from("branch_inventory")
                .select("branch_id, product_id, quantity, reserved_quantity")
                .eq("business_id", currentBusinessId)
        ]);
        if (request !== latest) return;
        const failed = b.error || p.error || s.error;
        if (failed) {
            showMessage(message, "Unable to load stock: " + failed.message, "error");
            return;
        }
        branches = b.data; products = p.data; stock = s.data;

        const previous = branchSelect.value;
        branchSelect.replaceChildren(...branches.map(x => new Option(x.branch_name, x.id)));
        if (branches.some(x => x.id === previous)) branchSelect.value = previous;
        renderOverview();
        renderList();
    }

    function cell(row, text, tag = "td") {
        const el = document.createElement(tag);
        el.textContent = text;
        el.style.cssText = "border:1px solid #e5e7eb;padding:8px;text-align:left";
        row.appendChild(el);
    }

    function renderOverview() {
        const table = find("stockOverview");
        table.replaceChildren();
        const head = table.insertRow();
        ["Product", ...branches.map(b => b.branch_name), "All branches"]
            .forEach(t => cell(head, t, "th"));
        products.forEach(product => {
            const row = table.insertRow();
            cell(row, product.product_name);
            let all = 0;
            branches.forEach(branch => {
                const r = record(branch.id, product.id);
                const available = r.quantity - r.reserved_quantity;
                all += available;
                cell(row, available + " (" + r.quantity + " / " + r.reserved_quantity + " reserved)");
            });
            cell(row, all);
        });
    }

    function renderList() {
        const list = find("stockList");
        const branchId = branchSelect.value;
        const text = find("stockSearch").value.trim().toLowerCase();
        const typingIn = document.activeElement?.dataset?.key;
        list.replaceChildren();
        if (!branchId) { list.textContent = "Add an active branch first."; return; }

        products.filter(p => (p.product_name + " " + (p.sku || "")).toLowerCase().includes(text))
            .forEach(product => {
                const r = record(branchId, product.id);
                const card = document.createElement("div");
                card.className = "item-card";
                const title = document.createElement("h3");
                title.textContent = product.product_name;
                const info = document.createElement("p");
                info.textContent = "SKU: " + (product.sku || "Not set") + " | In shop: " + r.quantity +
                    " | Reserved: " + r.reserved_quantity +
                    " | Available: " + (r.quantity - r.reserved_quantity);
                const input = document.createElement("input");
                input.type = "number";
                input.min = "0";
                input.step = "1";
                input.placeholder = "Quantity";
                input.setAttribute("aria-label", "Quantity for " + product.product_name);
                const key = branchId + "|" + product.id;
                input.dataset.key = key;
                input.value = drafts.get(key) || "";
                input.addEventListener("input", () => drafts.set(key, input.value));
                card.append(title, info, input);

                [["Add stock", "add_branch_stock"], ["Correct total", "set_branch_stock"]]
                    .forEach(([label, fn]) => {
                        const button = document.createElement("button");
                        button.type = "button";
                        button.className = "primary-button";
                        button.textContent = label;
                        button.style.marginLeft = "8px";
                        button.addEventListener("click", async () => {
                            const quantity = Number(input.value);
                            const lowest = fn === "add_branch_stock" ? 1 : 0;
                            if (input.value.trim() === "" || !Number.isInteger(quantity) || quantity < lowest) {
                                showMessage(message, "Enter a whole number, " + lowest + " or more.", "error");
                                return;
                            }
                            button.disabled = true;
                            const { error } = await localBizClient.rpc(fn, {
                                p_business_id: currentBusinessId, p_branch_id: branchId,
                                p_product_id: product.id, p_quantity: quantity
                            });
                            button.disabled = false;
                            if (error) {
                                showMessage(message, product.product_name + ": " + error.message, "error");
                                return;
                            }
                            input.value = "";
                            drafts.delete(key);
                            const shown = list.querySelector('[data-key="' + key + '"]');
                            if (shown) shown.value = "";
                            showMessage(message, product.product_name + " updated.", "success");
                        });
                        card.appendChild(button);
                    });
                list.appendChild(card);
                if (typingIn === key) input.focus({ preventScroll: true });
            });
    }

    branchSelect.addEventListener("change", renderList);
    find("stockSearch").addEventListener("input", renderList);
    find("stockRefresh").addEventListener("click", loadStock);

    // Reload stock automatically after anything that changes it.
    const changesStock = ["add_branch_stock", "set_branch_stock", "fulfil_order_from_branch",
        "reject_customer_order", "cancel_customer_order", "create_counter_sale"];
    const originalRpc = localBizClient.rpc.bind(localBizClient);
    localBizClient.rpc = async (name, args) => {
        const result = await originalRpc(name, args);
        if (!result.error && changesStock.includes(name)) loadStock();
        return result;
    };
    // Customer orders arrive from outside, so also reload when scrolled into view.
    new IntersectionObserver(entries => {
        if (entries[0].isIntersecting && !section.hidden) loadStock();
    }).observe(section);

    function readRows(file) {
        return file.arrayBuffer().then(data => {
            const book = XLSX.read(data);
            return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: "" });
        });
    }

    function template(name, rows) {
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Import");
        XLSX.writeFile(book, name);
    }

    function note(list, text) {
        const li = document.createElement("li");
        li.textContent = text;
        list.appendChild(li);
    }

    const clean = v => String(v ?? "").trim();

    find("stockTemplate").addEventListener("click", () => {
        const rows = [];
        branches.forEach(b => products.forEach(p => rows.push(
            { "Branch Name": b.branch_name, "SKU": p.sku || "", "Product Name": p.product_name, "Quantity": "" })));
        template("LocalBiz_Stock_Template.xlsx", rows);
    });

    find("stockFile").addEventListener("change", async event => {
        const input = event.target;
        const result = find("stockImportResult");
        const file = input.files[0];
        if (!file) return;
        result.replaceChildren();
        input.disabled = true;
        try {
            await loadStock();
            const adding = find("stockMode").value === "add";
            const work = [];
            (await readRows(file)).forEach((row, i) => {
                if (clean(row["Quantity"]) === "") return; // blank rows are left unchanged
                const branch = branches.find(b =>
                    b.branch_name.toLowerCase() === clean(row["Branch Name"]).toLowerCase());
                const sku = clean(row["SKU"]).toLowerCase();
                const name = clean(row["Product Name"]).toLowerCase();
                const matches = products.filter(p => sku
                    ? clean(p.sku).toLowerCase() === sku
                    : p.product_name.toLowerCase() === name);
                const quantity = Number(row["Quantity"]);
                if (!branch || matches.length !== 1 || !Number.isInteger(quantity) ||
                    quantity < (adding ? 1 : 0)) {
                    note(result, "Row " + (i + 2) + ": check branch, SKU and quantity.");
                } else {
                    work.push({ row: i + 2, branch, product: matches[0], quantity });
                }
            });
            if (!work.length) { note(result, "Nothing to import."); return; }
            if (!confirm((adding ? "ADD stock" : "REPLACE stock") + " for " + work.length + " rows?")) return;

            let done = 0;
            for (const item of work) {
                const { error } = await localBizClient.rpc(adding ? "add_branch_stock" : "set_branch_stock", {
                    p_business_id: currentBusinessId, p_branch_id: item.branch.id,
                    p_product_id: item.product.id, p_quantity: item.quantity
                });
                if (error) note(result, "Row " + item.row + ": " + error.message);
                else done++;
            }
            note(result, done + " of " + work.length + " rows imported.");
        } catch (error) {
            note(result, "Import failed: " + error.message);
        } finally {
            input.value = "";
            input.disabled = false;
        }
    });

    // Branch import, placed inside the Branches section.
    const importer = document.createElement("div");
    importer.innerHTML = `
        <h3>Import branches from Excel</h3>
        <p><button type="button" id="branchTemplate">Download branch template</button></p>
        <input type="file" id="branchFile" accept=".xlsx,.xls,.csv" aria-label="Branch Excel file">
        <ul id="branchImportResult"></ul>`;
    branchArea.appendChild(importer);

    const columns = { "Branch Name": "branch_name", "Branch Code": "branch_code",
        "Contact Number": "contact_number", "Email": "email", "Address": "address",
        "City": "city", "State": "state" };

    importer.querySelector("#branchTemplate").addEventListener("click", () =>
        template("LocalBiz_Branch_Template.xlsx",
            [Object.fromEntries(Object.keys(columns).map(k => [k, ""]))]));

    importer.querySelector("#branchFile").addEventListener("change", async event => {
        const input = event.target;
        const result = importer.querySelector("#branchImportResult");
        const file = input.files[0];
        if (!file) return;
        result.replaceChildren();
        input.disabled = true;
        try {
            const existing = await localBizClient.from("business_branches")
                .select("branch_name").eq("business_id", currentBusinessId);
            if (existing.error) throw existing.error;
            const names = new Set(existing.data.map(b => b.branch_name.toLowerCase()));
            let done = 0;
            for (const [i, row] of (await readRows(file)).entries()) {
                const payload = { business_id: currentBusinessId };
                Object.entries(columns).forEach(([title, column]) =>
                    payload[column] = clean(row[title]) || null);
                if (payload.branch_code) payload.branch_code = payload.branch_code.toUpperCase();
                const key = (payload.branch_name || "").toLowerCase();
                if (!key || names.has(key)) {
                    note(result, "Row " + (i + 2) + ": name is blank or already exists, skipped.");
                    continue;
                }
                const { error } = await localBizClient.from("business_branches").insert(payload);
                if (error) note(result, "Row " + (i + 2) + ": " + error.message);
                else { names.add(key); done++; }
            }
            note(result, done + " branches added.");
            await loadBranches();
            await loadStock();
        } catch (error) {
            note(result, "Import failed: " + error.message);
        } finally {
            input.value = "";
            input.disabled = false;
        }
    });

    function showWhenReady() {
        if (productArea.hidden || !section.hidden || !allowed()) return;
        section.hidden = false;
        loadStock();
    }
    new MutationObserver(showWhenReady)
        .observe(productArea, { attributes: true, attributeFilter: ["hidden"] });
    showWhenReady();

    // Sticky buttons for every section, built after all scripts have added theirs.
    document.addEventListener("DOMContentLoaded", () => {
        const nav = document.querySelector(".admin-quick-nav");
        if (!nav) return;
        const style = document.createElement("style");
        style.textContent = `
            .admin-quick-nav { flex-wrap: nowrap; overflow-x: auto; }
            .admin-quick-nav a { white-space: nowrap; }
            .management-section { scroll-margin-top: 80px; }`;
        document.head.appendChild(style);

        nav.replaceChildren();
        document.querySelectorAll(".management-section").forEach((area, i) => {
            const heading = area.querySelector("h2");
            if (!heading) return;
            if (!area.id) area.id = "section" + i;
            const link = document.createElement("a");
            link.href = "#" + area.id;
            link.textContent = heading.textContent.replace(" Management", "");
            link.hidden = area.hidden;
            new MutationObserver(() => link.hidden = area.hidden)
                .observe(area, { attributes: true, attributeFilter: ["hidden"] });
            nav.appendChild(link);
        });
    });
})();
