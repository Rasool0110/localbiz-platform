// LocalBiz - storefront design options, marketing requests and payment setup.
(function () {
    const productArea = document.getElementById("productSection");
    const appearance = document.getElementById("appearanceSection");

    function make(tag, html, id) {
        const el = document.createElement(tag);
        if (id) el.id = id;
        el.innerHTML = html;
        return el;
    }
    const colour = (id, label, value) =>
        `<div><label for="${id}">${label}</label><input type="color" id="${id}" value="${value}"></div>`;
    const choice = (id, label, list) =>
        `<div><label for="${id}">${label}</label><select id="${id}">` +
        list.map(([v, t]) => `<option value="${v}">${t}</option>`).join("") + `</select></div>`;
    const tick = (id, label) =>
        `<div><label><input type="checkbox" id="${id}" checked> ${label}</label></div>`;

    const design = make("div", `
        <h3>Design your storefront</h3>
        <form class="form-grid">
            ${colour("background", "Page background", "#f8fafc")}
            ${colour("text", "Text colour", "#1f2937")}
            ${colour("header", "Header background", "#ffffff")}
            ${colour("card", "Product card background", "#ffffff")}
            ${choice("font", "Font", [["Arial", "Arial"], ["Georgia", "Georgia"], ["Verdana", "Verdana"],
                ["Trebuchet MS", "Trebuchet"], ["Courier New", "Courier"]])}
            ${choice("radius", "Corners", [["13", "Rounded"], ["0", "Square"], ["24", "Very rounded"]])}
            ${choice("columns", "Products per row (computer)", [["4", "4"], ["3", "3"], ["2", "2"], ["5", "5"]])}
            ${choice("mobileColumns", "Products per row (phone)", [["2", "2"], ["1", "1"]])}
            ${choice("banner", "Banner height", [["300", "Medium"], ["180", "Small"], ["450", "Large"]])}
            ${choice("align", "Heading position", [["left", "Left"], ["center", "Centre"]])}
            ${tick("showCategories", "Show categories")}
            ${tick("showVideos", "Show videos")}
            ${tick("showSearch", "Show product search")}
            <div class="full-width"><button type="submit" class="primary-button">Save Design</button></div>
        </form>
        <div class="message" role="status"></div>`);
    appearance.appendChild(design);

    const policy = make("div", `
        <h3>Shop details and policies</h3>
        <p>These are shown at the bottom of your storefront.</p>
        <form class="form-grid">
            <div><label>Legal business name<input name="legalName" maxlength="150"></label></div>
            <div><label>GSTIN (if registered)<input name="gstin" maxlength="15"></label></div>
            <div><label>Complaints contact name<input name="grievanceName" maxlength="100"></label></div>
            <div><label>Complaints phone or email<input name="grievanceContact" maxlength="100"></label></div>
            <div class="full-width"><label>Return and refund policy<textarea name="returns" rows="3" maxlength="1000"></textarea></label></div>
            <div class="full-width"><button type="submit" class="primary-button">Save Shop Details</button></div>
        </form>
        <div class="message" role="status"></div>`);
    appearance.appendChild(policy);
    const policyForm = policy.querySelector("form");
    const policyFields = ["legalName", "gstin", "grievanceName", "grievanceContact", "returns"];

    async function loadPolicies() {
        const { data, error } = await localBizClient.from("site_settings")
            .select("policies").eq("business_id", currentBusinessId).maybeSingle();
        if (error) return showMessage(msg(policy), error.message, "error");
        policyFields.forEach(f => policyForm.elements[f].value = data?.policies?.[f] || "");
    }
    policyForm.addEventListener("submit", async event => {
        event.preventDefault();
        const value = {};
        policyFields.forEach(f => value[f] = policyForm.elements[f].value.trim());
        const { error } = await localBizClient.from("site_settings").upsert(
            { business_id: currentBusinessId, policies: value }, { onConflict: "business_id" });
        showMessage(msg(policy), error ? error.message : "Shop details saved.", error ? "error" : "success");
    });

    const marketing = make("section", `
        <h2>Marketing</h2>
        <p>Tell us what you want to promote. We will contact you with a price before any ad runs.</p>
        <form class="form-grid">
            <div class="full-width"><strong>Where to advertise</strong>
                ${["Instagram", "Facebook", "WhatsApp", "Google Business Profile"].map(p =>
                    `<label><input type="checkbox" name="platforms" value="${p}"> ${p}</label>`).join(" ")}</div>
            <div><label>Target location<input name="location" required maxlength="200" placeholder="Area or city, and distance"></label></div>
            <div><label>Ad budget (₹)<input name="budget" type="number" min="0"></label></div>
            <div><label>Start date<input name="start_date" type="date"></label></div>
            <div><label>Number of days<input name="duration_days" type="number" min="1" step="1"></label></div>
            <div><label>Contact number<input name="contact_phone" type="tel" required maxlength="20"></label></div>
            <div class="full-width"><label>What to promote<textarea name="details" rows="3" maxlength="1000"></textarea></label></div>
            <div class="full-width"><button type="submit" class="primary-button">Submit Request</button></div>
        </form>
        <div class="message" role="status"></div>
        <h3>Your requests</h3><ul></ul>`, "marketingSection");

    const payment = make("section", `
        <h2>Payment Setup</h2>
        <p>Where customers should pay you. Never enter card numbers, bank passwords, PINs or OTPs.</p>
        <form class="form-grid">
            <div><label>Name on the UPI account<input name="payee_name" required maxlength="100"></label></div>
            <div><label>UPI ID<input name="upi_id" required maxlength="100" placeholder="shopname@bank"
                pattern="[A-Za-z0-9._\\-]+@[A-Za-z0-9.\\-]+"></label></div>
            <div><label>Contact number<input name="contact_phone" type="tel" maxlength="20"></label></div>
            <div class="full-width"><label><input type="checkbox" name="wants_online_payments">
                I am interested in online payment on my storefront</label></div>
            <div class="full-width"><button type="submit" class="primary-button">Save Payment Details</button></div>
        </form>
        <div class="message" role="status"></div>`, "paymentSection");

    [marketing, payment].forEach(s => { s.className = "management-section"; s.hidden = true; });
    productArea.after(marketing, payment);

    const q = (root, id) => root.querySelector("#" + id);
    const msg = root => root.querySelector(".message");
    const fields = ["background", "text", "header", "card", "font", "radius",
        "columns", "mobileColumns", "banner", "align"];
    const toggles = ["showCategories", "showVideos", "showSearch"];

    async function loadDesign() {
        const { data, error } = await localBizClient.from("site_settings")
            .select("appearance").eq("business_id", currentBusinessId).maybeSingle();
        if (error) return showMessage(msg(design), "Unable to load design: " + error.message, "error");
        const saved = data?.appearance || {};
        fields.forEach(f => { if (saved[f]) q(design, f).value = saved[f]; });
        toggles.forEach(f => q(design, f).checked = saved[f] !== false);
    }

    design.querySelector("form").addEventListener("submit", async event => {
        event.preventDefault();
        const value = {};
        fields.forEach(f => value[f] = q(design, f).value);
        toggles.forEach(f => value[f] = q(design, f).checked);
        const { error } = await localBizClient.from("site_settings").upsert(
            { business_id: currentBusinessId, appearance: value }, { onConflict: "business_id" });
        showMessage(msg(design), error ? error.message : "Design saved. Refresh your storefront.",
            error ? "error" : "success");
    });

    async function loadRequests() {
        const { data, error } = await localBizClient.from("service_requests")
            .select("platforms, location, status, created_at")
            .eq("business_id", currentBusinessId).order("created_at", { ascending: false });
        if (error) return showMessage(msg(marketing), error.message, "error");
        marketing.querySelector("ul").replaceChildren(...(data || []).map(r => {
            const li = document.createElement("li");
            li.textContent = new Date(r.created_at).toLocaleDateString("en-IN") + " - " +
                r.platforms.join(", ") + " - " + r.location + " - " + r.status.replace("_", " ");
            return li;
        }));
    }

    const marketingForm = marketing.querySelector("form");
    marketingForm.addEventListener("submit", async event => {
        event.preventDefault();
        const data = new FormData(marketingForm);
        const platforms = data.getAll("platforms");
        if (!platforms.length) return showMessage(msg(marketing), "Choose at least one place to advertise.", "error");
        const button = marketingForm.querySelector("[type=submit]");
        button.disabled = true;
        const { error } = await localBizClient.from("service_requests").insert({
            business_id: currentBusinessId, platforms,
            location: data.get("location"),
            budget: data.get("budget") || null,
            start_date: data.get("start_date") || null,
            duration_days: data.get("duration_days") || null,
            contact_phone: data.get("contact_phone"),
            details: data.get("details") || null
        });
        button.disabled = false;
        if (error) return showMessage(msg(marketing), error.message, "error");
        marketingForm.reset();
        showMessage(msg(marketing), "Request sent.", "success");
        loadRequests();
    });

    const paymentForm = payment.querySelector("form");
    async function loadPayment() {
        const { data, error } = await localBizClient.from("payment_details")
            .select("payee_name, upi_id, contact_phone, wants_online_payments")
            .eq("business_id", currentBusinessId).maybeSingle();
        if (error) return showMessage(msg(payment), error.message, "error");
        if (!data) return;
        ["payee_name", "upi_id", "contact_phone"].forEach(n => paymentForm.elements[n].value = data[n] || "");
        paymentForm.elements.wants_online_payments.checked = data.wants_online_payments;
    }
    paymentForm.addEventListener("submit", async event => {
        event.preventDefault();
        const data = new FormData(paymentForm);
        const { error } = await localBizClient.from("payment_details").upsert({
            business_id: currentBusinessId,
            payee_name: data.get("payee_name"),
            upi_id: data.get("upi_id").trim(),
            contact_phone: data.get("contact_phone") || null,
            wants_online_payments: data.has("wants_online_payments"),
            updated_at: new Date().toISOString()
        }, { onConflict: "business_id" });
        showMessage(msg(payment), error ? error.message : "Payment details saved.", error ? "error" : "success");
    });

    function showWhenReady() {
        if (productArea.hidden || !marketing.hidden) return;
        if (!["platform_admin", "owner", "admin"].includes(currentBusinessRole)) return;
        marketing.hidden = payment.hidden = false;
        loadDesign();
        loadPolicies();
        loadRequests();
        loadPayment();
    }
    new MutationObserver(showWhenReady)
        .observe(productArea, { attributes: true, attributeFilter: ["hidden"] });
    showWhenReady();
})();
