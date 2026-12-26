// LocalBiz - branch stock screen.
// Load this after the main script in admin.html.
(function () {
    const productArea = document.getElementById("productSection");

    const section = document.createElement("section");
    section.className = "management-section";
    section.id = "stockSection";
    section.hidden = true;
    section.innerHTML = `
        <h2>Branch Stock</h2>
        <div class="form-grid">
            <div>
                <label for="stockBranch">Branch</label>
                <select id="stockBranch"></select>
            </div>
            <div>
                <label for="stockSearch">Find product</label>
                <input type="text" id="stockSearch" placeholder="Name or SKU">
            </div>
        </div>
        <p><button type="button" class="primary-button" id="stockRefresh">Refresh list</button></p>
        <div id="stockMessage" class="message" role="status"></div>
        <div id="stockList"></div>`;
    productArea.after(section);

    const branchSelect = section.querySelector("#stockBranch");
    const search = section.querySelector("#stockSearch");
    const list = section.querySelector("#stockList");
    const message = section.querySelector("#stockMessage");

    function say(text, type) {
        showMessage(message, text, type);
    }

    async function loadBranchList() {
        const { data, error } = await localBizClient
            .from("business_branches")
            .select("id, branch_name")
            .eq("business_id", currentBusinessId)
            .eq("is_active", true)
            .order("branch_name");
        if (error) throw error;

        const previous = branchSelect.value;
        branchSelect.replaceChildren(
            ...data.map(b => new Option(b.branch_name, b.id))
        );
        if (data.some(b => b.id === previous)) branchSelect.value = previous;
    }

    let latestRequest = 0;

    async function loadStock() {
        const request = ++latestRequest;
        say("", "");
        list.textContent = "Loading stock...";

        try {
            await loadBranchList();
            const branchId = branchSelect.value;
            if (!branchId) {
                list.textContent = "Add an active branch first.";
                return;
            }

            const [products, stock] = await Promise.all([
                localBizClient.from("products")
                    .select("id, product_name, sku")
                    .eq("business_id", currentBusinessId)
                    .order("product_name"),
                localBizClient.from("branch_inventory")
                    .select("product_id, quantity, reserved_quantity")
                    .eq("business_id", currentBusinessId)
                    .eq("branch_id", branchId)
            ]);
            if (products.error) throw products.error;
            if (stock.error) throw stock.error;
            if (request !== latestRequest) return;

            const byProduct = new Map(stock.data.map(r => [r.product_id, r]));
            list.replaceChildren(
                ...products.data.map(p => row(p, byProduct.get(p.id), branchId))
            );
            if (!products.data.length) list.textContent = "Add a product first.";
            filterRows();
        } catch (error) {
            list.textContent = "";
            say("Unable to load stock: " + error.message, "error");
        }
    }

    function row(product, record, branchId) {
        const card = document.createElement("div");
        card.className = "item-card";
        card.dataset.search =
            (product.product_name + " " + (product.sku || "")).toLowerCase();

        const title = document.createElement("h3");
        title.textContent = product.product_name;

        const info = document.createElement("p");
        const reserved = record ? record.reserved_quantity : 0;
        info.textContent =
            "SKU: " + (product.sku || "Not set") +
            " | Reserved for orders: " + reserved;

        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.value = record ? record.quantity : 0;
        input.setAttribute("aria-label", "Quantity of " + product.product_name);

        const button = document.createElement("button");
        button.type = "button";
        button.className = "primary-button";
        button.textContent = "Save";

        button.addEventListener("click", async () => {
            const quantity = Number(input.value);
            if (input.value.trim() === "" || !Number.isInteger(quantity) || quantity < 0) {
                say("Enter a whole number, 0 or more.", "error");
                return;
            }

            button.disabled = true;
            const { error } = await localBizClient.rpc("set_branch_stock", {
                p_business_id: currentBusinessId,
                p_branch_id: branchId,
                p_product_id: product.id,
                p_quantity: quantity
            });
            button.disabled = false;

            if (error) {
                say(product.product_name + ": " + error.message, "error");
            } else {
                say(product.product_name + " saved: " + quantity + " in stock.", "success");
            }
        });

        card.append(title, info, input, " ", button);
        return card;
    }

    function filterRows() {
        const text = search.value.trim().toLowerCase();
        list.querySelectorAll(".item-card").forEach(card => {
            card.hidden = !card.dataset.search.includes(text);
        });
    }

    branchSelect.addEventListener("change", loadStock);
    search.addEventListener("input", filterRows);
    section.querySelector("#stockRefresh").addEventListener("click", loadStock);

    // Show the screen once the dashboard has confirmed access.
    function showWhenReady() {
        if (productArea.hidden || !section.hidden) return;
        if (currentBusinessRole && ["platform_admin", "owner", "admin"].includes(currentBusinessRole)) {
            section.hidden = false;
            loadStock();
        }
    }

    new MutationObserver(showWhenReady)
        .observe(productArea, { attributes: true, attributeFilter: ["hidden"] });
    showWhenReady();
})();
