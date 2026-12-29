// LocalBiz - customer checkout.
// Load this after the main script in storefront.html.
(function () {
    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.id = "checkoutButton";
    openButton.textContent = "Place Order";
    openButton.hidden = true;
    continueShoppingButton.before(openButton);

    const style = document.createElement("style");
    style.textContent = `
        #checkoutButton, #checkoutForm button {
            width: 100%; padding: 12px; margin-bottom: 8px; border: 0;
            border-radius: 8px; background: #2563eb; color: #fff;
            font: inherit; font-weight: 600; cursor: pointer;
        }
        #checkoutButton[hidden] { display: none; }
        #checkoutForm button:disabled { opacity: .6; }
        #checkoutForm button.secondary { background: #e2e8f0; color: #0f172a; }
        #checkoutDialog {
            width: min(440px, 92vw); max-height: 90vh; overflow-y: auto;
            border: 0; border-radius: 12px; padding: 20px;
        }
        #checkoutForm input, #checkoutForm textarea {
            display: block; width: 100%; box-sizing: border-box;
            margin: 4px 0 12px; padding: 10px; font: inherit; font-size: 16px;
            border: 1px solid #cbd5e1; border-radius: 8px;
        }
        #checkoutMessage { color: #dc2626; }`;
    document.head.appendChild(style);

    const dialog = document.createElement("dialog");
    dialog.id = "checkoutDialog";
    dialog.innerHTML = `
        <form id="checkoutForm">
            <h2>Your details</h2>
            <p>Payment: cash on delivery</p>
            <p id="checkoutDelivery"></p>
            <label>Name<input name="name" required maxlength="100" autocomplete="name"></label>
            <label>Phone<input name="phone" type="tel" required maxlength="20"
                pattern="[0-9+ ()\\-]{7,20}" autocomplete="tel"></label>
            <label>Delivery address<textarea name="address" required maxlength="500"
                rows="3" autocomplete="street-address"></textarea></label>
            <label>Email (optional)<input name="email" type="email" maxlength="254" autocomplete="email"></label>
            <label>Notes (optional)<textarea name="notes" maxlength="500" rows="2"></textarea></label>
            <p id="checkoutMessage" role="alert"></p>
            <button type="submit">Confirm Order</button>
            <button type="button" class="secondary">Back</button>
        </form>`;
    document.body.appendChild(dialog);

    const form = dialog.querySelector("form");
    const submit = form.querySelector("[type=submit]");
    const message = form.querySelector("#checkoutMessage");

    // Once something is added: a side cart on computers, a bottom bar on phones.
    const overlay = document.getElementById("cartOverlay");
    const bar = document.createElement("button");
    bar.type = "button";
    bar.id = "cartBar";
    bar.hidden = true;
    document.body.appendChild(bar);
    bar.addEventListener("click", openCart);

    style.textContent += `
        #cartBar { display: none; }
        @media (max-width: 999px) {
            #cartBar:not([hidden]) {
                display: block; position: fixed; left: 12px; right: 12px; bottom: 12px;
                z-index: 900; padding: 15px; border: 0; border-radius: 12px;
                background: var(--primary); color: #fff; font: inherit; font-weight: 700;
                box-shadow: 0 6px 20px rgba(0,0,0,.25); cursor: pointer;
            }
            body.has-cart { padding-bottom: 80px; }
        }
        @media (min-width: 1000px) {
            body.has-cart { padding-right: 340px; }
            body.has-cart .cart-overlay {
                display: flex; left: auto; width: 340px; background: none;
                box-shadow: -4px 0 16px rgba(0,0,0,.12); color: #1f2937;
            }
            body.has-cart #closeCartButton, body.has-cart #continueShoppingButton,
            body.has-cart #openCartButton { display: none; }
            body.has-cart .product-grid { grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); }
        }`;

    function refreshCartDisplay() {
        const count = Object.values(cart).reduce((sum, n) => sum + n, 0);
        document.body.classList.toggle("has-cart", count > 0);
        bar.hidden = count === 0;
        const total = document.getElementById("cartSubtotal").textContent;
        bar.textContent = count + (count === 1 ? " item" : " items") +
            (showPrices ? " · " + total : "") + " · View cart and order";
    }
    new MutationObserver(refreshCartDisplay)
        .observe(cartItems, { childList: true, subtree: true });
    refreshCartDisplay();

    // Show the button only when the cart has items.
    function refreshButton() {
        openButton.hidden = !cartItems.querySelector(".cart-item");
    }
    new MutationObserver(refreshButton).observe(cartItems, { childList: true });
    refreshButton();

    openButton.addEventListener("click", async () => {
        message.textContent = "";
        closeCart();
        dialog.showModal();

        const { data } = await localBizClient
            .from("site_settings")
            .select("enable_orders, delivery_information")
            .eq("business_id", currentBusiness.id)
            .maybeSingle();

        dialog.querySelector("#checkoutDelivery").textContent =
            data?.delivery_information || "";
        submit.disabled = data?.enable_orders === false;
        if (submit.disabled) {
            message.textContent = "Online ordering is currently unavailable.";
        }
    });

    form.querySelector(".secondary").addEventListener("click", () => dialog.close());

    form.addEventListener("submit", async event => {
        event.preventDefault();
        submit.disabled = true;
        submit.textContent = "Placing order...";
        message.textContent = "";

        const fields = new FormData(form);
        const items = Object.entries(cart).map(
            ([product_id, quantity]) => ({ product_id, quantity })
        );

        try {
            const { data, error } = await localBizClient.rpc("place_customer_order", {
                p_business_slug: currentBusiness.slug,
                p_customer_name: fields.get("name"),
                p_customer_phone: fields.get("phone"),
                p_delivery_address: fields.get("address"),
                p_items: items,
                p_customer_email: fields.get("email") || null,
                p_customer_notes: fields.get("notes") || null
            });
            if (error) throw error;

            cart = {};
            saveCart();
            renderCart();
            loadProducts().catch(console.error); // show new stock
            form.reset();
            dialog.close();

            alert(
                "Order placed!\n" +
                "Order reference: " + String(data.order_id).slice(0, 8) +
                (showPrices ? "\nTotal: " + formatCurrency(data.subtotal) : "") +
                "\nNote this reference to track your order at the bottom of the page."
            );
        } catch (error) {
            // P0001 is a readable message raised by our database function.
            message.textContent = error.code === "P0001"
                ? error.message
                : "We could not confirm your order. Please contact the shop before trying again.";
            console.error("Checkout error:", error);
        } finally {
            submit.disabled = false;
            submit.textContent = "Confirm Order";
        }
    });
})();

// Shop details, policies and order tracking at the bottom of the storefront.
(function () {
    const footer = document.querySelector("footer");
    const timer = setInterval(async () => {
        if (!currentBusiness) return;
        clearInterval(timer);

        const [shop, settings] = await Promise.all([
            localBizClient.from("businesses")
                .select("*")
                .eq("id", currentBusiness.id).maybeSingle(),
            localBizClient.from("site_settings")
                .select("policies").eq("business_id", currentBusiness.id).maybeSingle()
        ]);
        const b = shop.data || {};
        const p = settings.data?.policies || {};
        const add = (label, value) => {
            if (!value) return;
            const el = document.createElement("p");
            el.textContent = label + ": " + value;
            footer.appendChild(el);
        };

        const track = document.createElement("a");
        track.href = "./track.html?store=" + encodeURIComponent(currentBusiness.slug);
        track.textContent = "Track your order";
        track.style.display = "block";
        footer.prepend(track);

        add("Sold by", p.legalName || b.business_name);
        add("Address", [b.address, b.city].filter(Boolean).join(", "));
        add("Phone", b.contact_number || b.phone || b.whatsapp_number);
        add("Email", b.email);
        add("GSTIN", p.gstin);
        add("Returns and refunds", p.returns);
        add("Complaints", [p.grievanceName, p.grievanceContact].filter(Boolean).join(", "));
        add("Privacy", "Your name, phone and address are used by this shop to handle your order. " +
            "LocalBiz provides the software.");
    }, 500);
})();
