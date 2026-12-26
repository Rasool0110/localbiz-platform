// LocalBiz - bulk photo upload for products and categories.
// Load this after the main script in admin.html.
(function () {
    const productArea = document.getElementById("productSection");

    const section = document.createElement("section");
    section.className = "management-section";
    section.hidden = true;
    section.innerHTML = `
        <h2>Bulk Photo Upload</h2>
        <p>Name each photo after the product SKU or product name
           (categories: the category name). Example: CHG-001.jpg</p>
        <div class="form-grid">
            <div><label for="photoType">Photos are for</label>
                <select id="photoType"><option value="products">Products</option>
                    <option value="categories">Categories</option></select></div>
            <div><label for="photoFiles">Choose photos</label>
                <input type="file" id="photoFiles" accept="image/jpeg,image/png,image/webp" multiple></div>
            <div class="full-width"><label><input type="checkbox" id="photoReplace">
                Replace photos that already exist</label></div>
        </div>
        <p><button type="button" class="primary-button" id="photoUpload" disabled>Upload matched photos</button></p>
        <div id="photoMessage" class="message" role="status"></div>
        <ul id="photoList"></ul>`;
    productArea.after(section);

    const $ = id => section.querySelector("#" + id);
    const typeSelect = $("photoType");
    const input = $("photoFiles");
    const button = $("photoUpload");
    let matches = [];

    const settings = {
        products: { table: "products", column: "product_image_url", folder: "products",
            rows: () => allProducts, name: r => r.product_name, reload: () => loadProducts() },
        categories: { table: "categories", column: "image_url", folder: "categories",
            rows: () => allCategories, name: r => r.category_name, reload: () => loadCategories() }
    };

    function note(text) {
        const item = document.createElement("li");
        item.textContent = text;
        $("photoList").appendChild(item);
    }

    function findRow(fileName, config) {
        const base = fileName.replace(/\.[^.]+$/, "").trim();
        const bySku = config.rows().filter(
            r => r.sku && r.sku.trim().toLowerCase() === base.toLowerCase());
        if (bySku.length) return bySku.length === 1 ? bySku[0] : null;
        const slug = generateSlug(base);
        const byName = config.rows().filter(r => slug && generateSlug(config.name(r)) === slug);
        return byName.length === 1 ? byName[0] : null;
    }

    function preview() {
        const config = settings[typeSelect.value];
        const used = new Set();
        matches = [];
        $("photoList").replaceChildren();

        for (const file of input.files) {
            const row = findRow(file.name, config);
            if (!row) note(file.name + ": no matching item");
            else if (used.has(row.id)) note(file.name + ": second photo for " + config.name(row) + ", skipped");
            else if (row[config.column] && !$("photoReplace").checked) {
                note(file.name + ": " + config.name(row) + " already has a photo, skipped");
            } else {
                used.add(row.id);
                matches.push({ file, row });
                note(file.name + " → " + config.name(row));
            }
        }
        button.disabled = !matches.length;
        showMessage($("photoMessage"),
            input.files.length ? matches.length + " of " + input.files.length + " photos ready." : "", "");
    }

    // Shrinks large phone photos so pages load fast and storage lasts.
    async function shrink(file) {
        const image = await createImageBitmap(file);
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(done => canvas.toBlob(done, "image/jpeg", 0.85));
        return new File([blob], "photo.jpg", { type: "image/jpeg" });
    }

    button.addEventListener("click", async () => {
        const config = settings[typeSelect.value];
        const work = matches;
        const failed = [];
        let done = 0;
        button.disabled = typeSelect.disabled = input.disabled = true;

        for (const [index, { file, row }] of work.entries()) {
            showMessage($("photoMessage"), "Uploading " + (index + 1) + " of " + work.length + "...", "");
            try {
                const url = await uploadBusinessImage(await shrink(file), config.folder);
                const { data, error } = await localBizClient.from(config.table)
                    .update({ [config.column]: url })
                    .eq("id", row.id)
                    .eq("business_id", currentBusinessId)
                    .select("id");
                if (error) throw error;
                if (!data?.length) throw new Error("Item was not updated.");
                done++;
            } catch (error) {
                failed.push(file.name + ": " + error.message);
            }
        }

        await config.reload();
        typeSelect.disabled = input.disabled = false;
        input.value = "";
        matches = [];
        $("photoList").replaceChildren();
        failed.forEach(note);
        showMessage($("photoMessage"),
            done + " uploaded, " + failed.length + " failed.", failed.length ? "error" : "success");
    });

    input.addEventListener("change", preview);
    typeSelect.addEventListener("change", preview);
    $("photoReplace").addEventListener("change", preview);

    function showWhenReady() {
        if (!productArea.hidden) section.hidden = false;
    }
    new MutationObserver(showWhenReady)
        .observe(productArea, { attributes: true, attributeFilter: ["hidden"] });
    showWhenReady();
})();
