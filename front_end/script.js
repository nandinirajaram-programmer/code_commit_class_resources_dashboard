
function searchResources() {

    let input = document.getElementById("search").value.toLowerCase();

    let rows = document.getElementById("resourceTable").getElementsByTagName("tr");

    for (let i = 0; i < rows.length; i++) {

        let text = rows[i].innerText.toLowerCase();

        if (text.includes(input)) {
            rows[i].style.display = "";
        }
        else {
            rows[i].style.display = "none";
        }
    }
}

async function loadResources() {

    const response = await fetch(
        "http://127.0.0.1:8000/resources"
    );

    const resources = await response.json();

    const table = document.getElementById("resourceTable");

    table.innerHTML = "";

    resources.forEach(resource => {

        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${resource.filename}</td>
            <td>${resource.category}</td>
            <td>${resource.uploaded_date}</td>
            <td>
                <button onclick="downloadResource('${encodeURIComponent(resource.key)}')">
                    Download
                </button>
            </td>
        `;

        table.appendChild(row);

    });
}

loadResources();
