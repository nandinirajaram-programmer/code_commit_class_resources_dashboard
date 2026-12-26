
const API_URL = "http://127.0.0.1:8000";

async function loadResources() {
    const table = document.getElementById("teacherResourceTable");

    try {
        const response = await fetch(`${API_URL}/resources`);
        if (!response.ok) {
            throw new Error("Could not load resources");
        }

        const resources = await response.json();
        table.innerHTML = "";

        if (!resources.length) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 4;
            cell.textContent = "No uploaded resources.";
            row.appendChild(cell);
            table.appendChild(row);
            return;
        }

        resources.forEach(resource => {
            const row = document.createElement("tr");

            const nameCell = document.createElement("td");
            nameCell.textContent = resource.title || resource.filename;

            const categoryCell = document.createElement("td");
            categoryCell.textContent = resource.category || "-";

            const dateCell = document.createElement("td");
            dateCell.textContent = resource.uploaded_date || "-";

            const actionCell = document.createElement("td");
            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.textContent = "Delete";
            deleteButton.addEventListener("click", () => deleteResource(resource.key));
            actionCell.appendChild(deleteButton);

            row.append(nameCell, categoryCell, dateCell, actionCell);
            table.appendChild(row);
        });
    } catch (error) {
        table.innerHTML = "";
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 4;
        cell.textContent = "Unable to load uploaded resources.";
        row.appendChild(cell);
        table.appendChild(row);
    }
}

async function deleteResource(key) {
    if (!key) {
        alert("This resource cannot be deleted.");
        return;
    }

    if (!confirm("Delete this uploaded resource?")) {
        return;
    }

    try {
        const response = await fetch(
            `${API_URL}/resources/${encodeURIComponent(key)}`,
            { method: "DELETE" }
        );

        if (!response.ok) {
            throw new Error("Could not delete resource");
        }

        document.getElementById("message").innerText =
            "Resource deleted successfully.";
        await loadResources();
    } catch (error) {
        document.getElementById("message").innerText =
            "Unable to delete the resource.";
    }
}

document.getElementById("uploadForm").addEventListener(
    "submit",
    async function(event) {
        event.preventDefault();

        const title = document.getElementById("title").value.trim();
        const category = document.getElementById("category").value;
        const file = document.getElementById("file").files[0];
        const message = document.getElementById("message");

        if (!file) {
            message.innerText = "Please select a file.";
            return;
        }

        const formData = new FormData();
        formData.append("title", title);
        formData.append("category", category);
        formData.append("file", file);

        try {
            const response = await fetch(`${API_URL}/upload`, {
                method: "POST",
                body: formData
            });

            if (!response.ok) {
                throw new Error("Could not upload resource");
            }

            message.innerText = "Resource uploaded successfully.";
            event.target.reset();
            await loadResources();
        } catch (error) {
            message.innerText = "Unable to upload the resource.";
        }
    }
);

loadResources();
