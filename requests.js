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
            status.addEventListener("change", async () => {
                const result = await client.from("service_requests")
                    .update({ status: status.value }).eq("id", r.id);
                if (result.error) alert(result.error.message);
            });
            item.append(text, status);
            list.appendChild(item);
        });
    }
    section.querySelector("button").addEventListener("click", load);
    new MutationObserver(() => { if (!panel.hidden) load(); })
        .observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    if (!panel.hidden) load();
})();
