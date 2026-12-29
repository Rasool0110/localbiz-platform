// LocalBiz - marketing requests, shown to the Platform Admin.
(function () {
    const panel = document.getElementById("dashboard");
    const section = document.createElement("section");
    section.className = "panel";
    section.innerHTML = `<h2>Marketing Requests</h2>
        <p><button type="button">Refresh requests</button></p><div></div>`;
    panel.appendChild(section);
    const list = section.querySelector("div");

    async function load() {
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
            const start = url => () => { open(url); setStatus("in_progress"); };
            if (r.platforms.some(p => p === "Instagram" || p === "Facebook")) {
                action("3. Open Meta Ads Manager", start("https://adsmanager.facebook.com/"));
            }
            if (r.platforms.includes("Google Business Profile")) {
                action("3. Open Google Business Profile", start("https://business.google.com/"));
            }
            if (r.platforms.includes("WhatsApp")) {
                action("3. Open Meta Business Suite", start("https://business.facebook.com/"));
            }
            action("4. Mark done", () => setStatus("done"));
            item.append(text, status, actions);
            list.appendChild(item);
        });
    }
    section.querySelector("button").addEventListener("click", load);
    new MutationObserver(() => { if (!panel.hidden) load(); })
        .observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    if (!panel.hidden) load();
})();
