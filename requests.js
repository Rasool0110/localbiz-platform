// LocalBiz - marketing requests, shown to the Platform Admin.
(function () {
    const panel = document.getElementById("dashboard");
    const section = document.createElement("section");
    section.className = "panel";
    section.innerHTML = `<h2>Marketing Requests</h2>
        <p><button type="button">Refresh requests</button></p><div></div>`;
    panel.appendChild(section);
    const list = section.querySelector("div");

    // Each shop's ad account IDs, visible to the Platform Admin only.
    const accounts = new Map();
    const setup = document.createElement("section");
    setup.className = "panel";
    setup.innerHTML = `<h2>Shop Ad Accounts</h2>
        <p>Save IDs only. Never save passwords, OTPs or card details.</p>
        <form class="form-grid">
            <div class="form-field"><label>Shop<select name="business_id" required></select></label></div>
            <div class="form-field"><label>Meta Business ID<input name="meta_business_id" inputmode="numeric"></label></div>
            <div class="form-field"><label>Meta Ad Account ID<input name="meta_ad_account_id"></label></div>
            <div class="form-field"><label>Google Business Profile link<input name="google_profile_url" type="url"
                placeholder="https://business.google.com/..."></label></div>
            <div class="form-field full"><label><input type="checkbox" name="access_confirmed">
                The owner has given us partner or manager access</label></div>
            <div class="form-field full"><button type="submit">Save accounts</button></div>
        </form>
        <p role="status"></p>`;
    panel.appendChild(setup);
    const form = setup.querySelector("form");
    const note = setup.querySelector("[role=status]");
    const shopSelect = form.elements.business_id;
    const textFields = ["meta_business_id", "meta_ad_account_id", "google_profile_url"];

    function showSaved() {
        const saved = accounts.get(shopSelect.value) || {};
        textFields.forEach(f => form.elements[f].value = saved[f] || "");
        form.elements.access_confirmed.checked = !!saved.access_confirmed;
        note.textContent = "";
    }
    shopSelect.addEventListener("change", showSaved);

    async function loadAccounts() {
        const [shops, saved] = await Promise.all([
            client.from("businesses").select("id, business_name").order("business_name"),
            client.from("marketing_accounts").select("*")
        ]);
        const failed = shops.error || saved.error;
        if (failed) { note.textContent = "Unable to load accounts: " + failed.message; return; }
        accounts.clear();
        saved.data.forEach(a => accounts.set(a.business_id, a));
        const chosen = shopSelect.value;
        shopSelect.replaceChildren(...shops.data.map(b => new Option(b.business_name, b.id)));
        if (shops.data.some(b => b.id === chosen)) shopSelect.value = chosen;
        showSaved();
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();
        const value = name => form.elements[name].value.trim();
        const row = {
            business_id: shopSelect.value,
            meta_business_id: value("meta_business_id") || null,
            meta_ad_account_id: value("meta_ad_account_id").replace(/^act_/i, "") || null,
            google_profile_url: value("google_profile_url") || null,
            access_confirmed: form.elements.access_confirmed.checked,
            updated_at: new Date().toISOString()
        };
        if ([row.meta_business_id, row.meta_ad_account_id].some(v => v && !/^[0-9]{5,25}$/.test(v))) {
            note.textContent = "Meta IDs must be numbers only.";
            return;
        }
        if (row.google_profile_url && !row.google_profile_url.startsWith("https://business.google.com/")) {
            note.textContent = "The Google link must start with https://business.google.com/";
            return;
        }
        const { error } = await client.from("marketing_accounts")
            .upsert(row, { onConflict: "business_id" });
        if (error) { note.textContent = error.message; return; }
        await load();
        note.textContent = "Saved.";
    });

    // Builds a link to the shop's own account when its IDs are saved.
    function link(base, params) {
        const url = new URL(base);
        Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
        return url.href;
    }

    async function load() {
        await loadAccounts();
        const { data, error } = await client.from("service_requests")
            .select("*, businesses(business_name)").order("created_at", { ascending: false });
        list.replaceChildren();
        if (error) { list.textContent = "Unable to load requests: " + error.message; return; }
        if (!data.length) { list.textContent = "No requests yet."; return; }
        data.forEach(r => {
            const item = document.createElement("div");
            item.style.cssText = "border-top:1px solid #e5e7eb;padding:10px 0";
            const text = document.createElement("p");
            text.textContent = [r.businesses?.business_name, r.platforms.join(", "), r.location,
                r.budget ? "₹" + r.budget : "", r.start_date || "",
                r.duration_days ? r.duration_days + " days" : "", r.contact_phone, r.details || ""]
                .filter(Boolean).join(" | ");
            const status = document.createElement("select");
            ["new", "contacted", "in_progress", "done", "cancelled"].forEach(s =>
                status.add(new Option(s.replace("_", " "), s)));
            status.value = r.status;
            status.addEventListener("change", () => setStatus(status.value));
            const setStatus = async value => {
                const result = await client.from("service_requests")
                    .update({ status: value }).eq("id", r.id);
                if (result.error) alert(result.error.message);
                else status.value = value;
            };
            const actions = document.createElement("div");
            const action = (label, run) => {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.style.cssText = "margin:6px 6px 0 0;padding:8px 12px;cursor:pointer";
                button.addEventListener("click", run);
                actions.appendChild(button);
            };
            const open = url => window.open(url, "_blank", "noopener");
            const account = accounts.get(r.business_id) || {};
            const ready = document.createElement("p");
            ready.textContent = account.access_confirmed
                ? "Access confirmed" + (account.meta_ad_account_id ? " | Ad account " + account.meta_ad_account_id : "")
                : "Access not confirmed. Save this shop under Shop Ad Accounts below.";
            const shop = r.businesses?.business_name || "your shop";

            action("1. WhatsApp the owner", () => {
                let phone = r.contact_phone.replace(/\D/g, "").replace(/^0+/, "");
                if (phone.length === 10) phone = "91" + phone;
                const message = "Hello, this is LocalBiz about the advertising request for " + shop +
                    " (" + r.platforms.join(", ") + ", " + r.location + "). Our service fee is Rs ____. " +
                    "You pay the ad budget" + (r.budget ? " of Rs " + r.budget : "") +
                    " directly to the ad platform. Shall we go ahead?";
                open("https://wa.me/" + phone + "?text=" + encodeURIComponent(message));
                if (status.value === "new") setStatus("contacted");
            });
            action("2. Copy ad brief", async () => {
                const brief = ["Shop: " + shop, "Platforms: " + r.platforms.join(", "),
                    "Target location: " + r.location, "Budget: " + (r.budget ? "Rs " + r.budget : "to agree"),
                    "Start: " + (r.start_date || "to agree"),
                    "Days: " + (r.duration_days || "to agree"),
                    "Promote: " + (r.details || "to agree")].join("\n");
                try {
                    await navigator.clipboard.writeText(brief);
                    alert("Ad brief copied.");
                } catch {
                    prompt("Copy the ad brief:", brief);
                }
            });
            // Opens the shop's account. Stops if it has not been saved.
            const start = (url, ok, missing) => () => {
                if (!account.access_confirmed || !ok) {
                    alert("Save " + missing + " and confirm access under Shop Ad Accounts first.");
                    return;
                }
                open(url);
                setStatus("in_progress");
            };
            const business = account.meta_business_id;
            if (r.platforms.some(p => p === "Instagram" || p === "Facebook")) {
                const id = account.meta_ad_account_id;
                action("3. Open Meta Ads Manager", start(
                    id && link("https://adsmanager.facebook.com/adsmanager/manage/campaigns",
                        business ? { act: id, business_id: business } : { act: id }),
                    id, "the Meta Ad Account ID"));
            }
            if (r.platforms.includes("Google Business Profile")) {
                const url = account.google_profile_url;
                action("3. Open Google Business Profile",
                    start(url, url, "the Google Business Profile link"));
            }
            if (r.platforms.includes("WhatsApp")) {
                action("3. Open Meta Business Suite", start(
                    business && link("https://business.facebook.com/latest/home", { business_id: business }),
                    business, "the Meta Business ID"));
            }
            action("4. Mark done", () => setStatus("done"));
            item.append(text, ready, status, actions);
            list.appendChild(item);
        });
    }
    section.querySelector("button").addEventListener("click", load);
    new MutationObserver(() => { if (!panel.hidden) load(); })
        .observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    if (!panel.hidden) load();
})();
