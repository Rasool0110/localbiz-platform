// LocalBiz - counter sale and daily sales report.
// Load this after the main script in admin.html.
(function () {
    const productArea = document.getElementById("productSection");

    const sale = document.createElement("section");
    sale.className = "management-section";
    sale.hidden = true;
    sale.innerHTML = `
        <h2>Counter Sale</h2>
        <div class="form-grid">
            <div><label for="billBranch">Branch</label><select id="billBranch"></select></div>
            <div><label for="billProduct">Product</label><select id="billProduct"></select></div>
            <div><label for="billQty">Quantity</label><input type="number" id="billQty" min="1" step="1" value="1"></div>
            <div><label for="billPayment">Payment received by</label>
                <select id="billPayment"><option value="cash">Cash</option><option value="upi">UPI</option></select></div>
            <div><label for="billName">Customer name (optional)</label><input type="text" id="billName" maxlength="100"></div>
            <div><label for="billPhone">Phone (optional)</label><input type="tel" id="billPhone" maxlength="20"></div>
        </div>
        <p><button type="button" class="primary-button" id="billAdd">Add to Bill</button>
           <button type="button" id="billReload">Reload products</button></p>
        <div id="billLines"></div>
        <h3 id="billTotal"></h3>
        <div class="form-grid"><div>
            <label for="billCollected">Amount collected (₹)</label>
            <input type="number" id="billCollected" min="0.01" step="0.01">
        </div></div>
        <p id="billDiscount"></p>
        <p><button type="button" class="primary-button" id="billSave">Payment Received - Save Sale</button>
           <button type="button" id="billPrint" hidden>Print last receipt</button></p>
        <div id="billMessage" class="message" role="status"></div>`;

    const report = document.createElement("section");
    report.className = "management-section";
    report.hidden = true;
    report.innerHTML = `
        <h2>Daily Sales</h2>
        <div class="form-grid"><div><label for="reportDay">Date</label><input type="date" id="reportDay"></div></div>
        <p><button type="button" class="primary-button" id="reportShow">Show sales</button></p>
        <div id="reportMessage" class="message" role="status"></div>
        <div id="reportResult"></div>`;

    productArea.after(sale, report);

    const $ = id => document.getElementById(id);
    const money = n => "₹" + Number(n).toFixed(2);
    let products = [];
    let bill = new Map();
    let saleId = crypto.randomUUID();
    let receipt = null;
    let saving = false;

    function line(parent, text, tag = "p") {
        const el = document.createElement(tag);
        el.textContent = text;
        parent.appendChild(el);
        return el;
    }

    async function loadChoices() {
        const [branches, items] = await Promise.all([
            localBizClient.from("business_branches").select("id, branch_name")
                .eq("business_id", currentBusinessId).eq("is_active", true).order("branch_name"),
            localBizClient.from("products").select("id, product_name, selling_price, discount_percent")
                .eq("business_id", currentBusinessId).order("product_name")
        ]);
        if (branches.error || items.error) {
            showMessage($("billMessage"), (branches.error || items.error).message, "error");
            return;
        }
        products = items.data.filter(p => p.selling_price !== null).map(p => ({
            ...p,
            price: Math.round(p.selling_price * (100 - (p.discount_percent || 0))) / 100
        }));
        $("billBranch").replaceChildren(...branches.data.map(b => new Option(b.branch_name, b.id)));
        $("billProduct").replaceChildren(...products.map(p =>
            new Option(p.product_name + " - " + money(p.price), p.id)));
    }

    function total() {
        return [...bill.values()].reduce((sum, i) => sum + i.price * i.quantity, 0);
    }

    function renderBill() {
        $("billLines").replaceChildren();
        bill.forEach((item, id) => {
            const row = line($("billLines"),
                item.name + " x " + item.quantity + " = " + money(item.price * item.quantity) + " ");
            const remove = line(row, "Remove", "button");
            remove.type = "button";
            remove.addEventListener("click", () => {
                if (saving) return;
                bill.delete(id);
                renderBill();
            });
        });
        $("billTotal").textContent = bill.size ? "Total: " + money(total()) : "";
        // A changed bill starts again at full price.
        $("billCollected").value = bill.size ? total().toFixed(2) : "";
        showDiscount();
    }

    function showDiscount() {
        const paid = Number($("billCollected").value);
        const discount = total() - paid;
        $("billDiscount").textContent =
            bill.size && paid > 0 && discount >= 0.005
                ? "Discount given: " + money(discount) : "";
    }
    $("billCollected").addEventListener("input", showDiscount);

    $("billAdd").addEventListener("click", () => {
        if (saving) return;
        const product = products.find(p => p.id === $("billProduct").value);
        const quantity = Number($("billQty").value);
        if (!product || !Number.isInteger(quantity) || quantity < 1) {
            showMessage($("billMessage"), "Choose a product and a whole quantity.", "error");
            return;
        }
        const existing = bill.get(product.id);
        bill.set(product.id, {
            name: product.product_name,
            price: product.price,
            quantity: quantity + (existing ? existing.quantity : 0)
        });
        $("billQty").value = 1;
        showMessage($("billMessage"), "", "");
        renderBill();
    });

    $("billSave").addEventListener("click", async () => {
        if (saving) return;
        if (!bill.size) {
            showMessage($("billMessage"), "Add at least one product.", "error");
            return;
        }
        const collected = Number($("billCollected").value);
        if (!(collected > 0) || collected > total() + 0.005) {
            showMessage($("billMessage"),
                "Enter the amount collected, up to " + money(total()) + ".", "error");
            return;
        }
        saving = true;
        $("billSave").disabled = true;

        const { data, error } = await localBizClient.rpc("create_counter_sale", {
            p_sale_id: saleId,
            p_business_id: currentBusinessId,
            p_branch_id: $("billBranch").value,
            p_items: [...bill].map(([product_id, i]) => ({ product_id, quantity: i.quantity })),
            p_payment_method: $("billPayment").value,
            p_customer_name: $("billName").value || null,
            p_customer_phone: $("billPhone").value || null,
            p_amount_collected: collected
        });

        saving = false;
        $("billSave").disabled = false;

        if (error) {
            showMessage($("billMessage"), error.message, "error");
            return;
        }

        receipt = {
            number: data.order_id.slice(0, 8),
            lines: [...bill.values()],
            total: data.total,
            discount: data.discount,
            method: $("billPayment").value.toUpperCase(),
            date: new Date().toLocaleString("en-IN")
        };
        bill = new Map();
        saleId = crypto.randomUUID();
        $("billName").value = $("billPhone").value = "";
        $("billPrint").hidden = false;
        renderBill();
        showMessage($("billMessage"), "Sale saved: " + money(data.total), "success");
    });

    $("billPrint").addEventListener("click", () => {
        const page = window.open("", "_blank", "width=380,height=600");
        if (!page) return;
        const body = page.document.body;
        line(body, $("businessName").textContent, "h2");
        line(body, "Sales receipt (not a tax invoice)");
        line(body, "Ref " + receipt.number + " | " + receipt.date);
        receipt.lines.forEach(i =>
            line(body, i.name + " - " + i.quantity + " x " + money(i.price)));
        if (Number(receipt.discount) > 0) {
            line(body, "Discount: " + money(receipt.discount));
        }
        line(body, "Paid: " + money(receipt.total) + " (" + receipt.method + ")", "h3");
        page.print();
    });

    $("reportShow").addEventListener("click", async () => {
        const result = $("reportResult");
        result.replaceChildren();
        showMessage($("reportMessage"), "", "");

        const { data, error } = await localBizClient.rpc("get_daily_sales", {
            p_business_id: currentBusinessId,
            p_day: $("reportDay").value
        });
        if (error) {
            showMessage($("reportMessage"), error.message, "error");
            return;
        }

        const sum = data.payments.reduce((s, r) => s + Number(r.amount), 0);
        line(result, "Money collected: " + money(sum), "h3");
        data.payments.forEach(r => line(result,
            r.channel + " / " + r.method.toUpperCase() + ": " + money(r.amount) +
            " (" + r.bills + " bills)"));
        line(result, "Counter discounts given: " + money(data.discount));
        line(result, "Units sold", "h3");
        if (!data.items.length) line(result, "No units sold.");
        data.items.forEach(r => line(result, r.product + ": " + r.units));
    });

    $("billReload").addEventListener("click", loadChoices);
    $("reportDay").value =
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

    function showWhenReady() {
        if (productArea.hidden || !sale.hidden) return;
        if (["platform_admin", "owner", "admin"].includes(currentBusinessRole)) {
            sale.hidden = report.hidden = false;
            loadChoices();
        }
    }
    new MutationObserver(showWhenReady)
        .observe(productArea, { attributes: true, attributeFilter: ["hidden"] });
    showWhenReady();
})();
