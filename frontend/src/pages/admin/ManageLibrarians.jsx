
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";

function ManageLibrarians() {
    const navigate = useNavigate();

    const [librarians, setLibrarians] = useState([]);
    const [search, setSearch] = useState("");
    const [editingId, setEditingId] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const emptyForm = {
        staff_id: "",
        full_name: "",
        email: "",
        password: ""
    };

    const [formData, setFormData] = useState(emptyForm);

    const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("token")}`
    };

    const fetchLibrarians = async () => {
        setLoading(true);
        setError("");

        try {
            const response = await fetch(
                "http://localhost:5000/api/admin/librarians",
                { headers }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to load librarians.");
            }

            setLibrarians(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchLibrarians();
    }, []);

    const filteredLibrarians = librarians.filter((person) =>
        `${person.full_name} ${person.staff_id} ${person.email}`
            .toLowerCase()
            .includes(search.toLowerCase())
    );

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const startAdd = () => {
        setEditingId(null);
        setFormData(emptyForm);
        setShowForm(true);
        setMessage("");
        setError("");
    };

    const startEdit = (person) => {
        setEditingId(person.librarian_id);

        setFormData({
            staff_id: person.staff_id,
            full_name: person.full_name,
            email: person.email,
            password: ""
        });

        setShowForm(true);
        setMessage("");
        setError("");
    };

    const cancelForm = () => {
        setShowForm(false);
        setEditingId(null);
        setFormData(emptyForm);
        setError("");
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setMessage("");

        try {
            const url = editingId
                ? `http://localhost:5000/api/admin/librarians/${editingId}`
                : "http://localhost:5000/api/admin/librarians";

            const response = await fetch(url, {
                method: editingId ? "PUT" : "POST",
                headers,
                body: JSON.stringify(
                    editingId
                        ? {
                            staff_id: Number(formData.staff_id),
                            full_name: formData.full_name,
                            email: formData.email
                        }
                        : {
                            staff_id: Number(formData.staff_id),
                            full_name: formData.full_name,
                            email: formData.email,
                            password: formData.password
                        }
                )
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Operation failed.");
            }

            setMessage(data.message);
            setShowForm(false);
            setEditingId(null);
            setFormData(emptyForm);

            await fetchLibrarians();
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div className="dashboard">
            <h1>Manage Librarians</h1>
            <p>View, add, search and update librarian records.</p>

            <div style={{
                display: "flex",
                gap: "15px",
                flexWrap: "wrap",
                marginBottom: "25px"
            }}>
                <button onClick={() => navigate("/dashboard")}>
                    Back to Dashboard
                </button>

                <button onClick={startAdd}>
                    + Add Librarian
                </button>
            </div>

            <input
                type="text"
                placeholder="Search by staff ID, name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                    display: "block",
                    width: "100%",
                    maxWidth: "500px",
                    padding: "13px",
                    marginBottom: "25px",
                    border: "1px solid #ddd",
                    borderRadius: "8px"
                }}
            />

            {message && (
                <p style={{ color: "green" }}>{message}</p>
            )}

            {error && (
                <p style={{ color: "red" }}>{error}</p>
            )}

            {showForm && (
                <div style={{
                    background: "white",
                    padding: "30px",
                    borderRadius: "12px",
                    maxWidth: "600px",
                    border: "1px solid #e5e5e5",
                    marginBottom: "25px"
                }}>
                    <h2>{editingId ? "Edit Librarian" : "Add New Librarian"}</h2>

                    <form
                        onSubmit={handleSubmit}
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px"
                        }}
                    >
                        <label>Staff ID</label>
                        <input
                            type="number"
                            name="staff_id"
                            placeholder="Enter staff ID"
                            value={formData.staff_id}
                            onChange={handleChange}
                            required
                        />

                        <label>Full Name</label>
                        <input
                            type="text"
                            name="full_name"
                            placeholder="Enter full name"
                            value={formData.full_name}
                            onChange={handleChange}
                            required
                        />

                        <label>Email</label>
                        <input
                            type="email"
                            name="email"
                            placeholder="Enter email address"
                            value={formData.email}
                            onChange={handleChange}
                            required
                        />

                        {!editingId && (
                            <>
                                <label>Password</label>
                                <input
                                    type="password"
                                    name="password"
                                    minLength="8"
                                    placeholder="Enter password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    required
                                />
                            </>
                        )}

                        <button type="submit">
                            {editingId ? "Save Changes" : "Add Librarian"}
                        </button>

                        <button type="button" onClick={cancelForm}>
                            Cancel
                        </button>
                    </form>
                </div>
            )}

            {loading ? (
                <p>Loading librarians...</p>
            ) : (
                <>
                    <p>Total librarians: {filteredLibrarians.length}</p>

                    <div style={{ overflowX: "auto" }}>
                        <table style={{
                            width: "100%",
                            borderCollapse: "collapse",
                            background: "white"
                        }}>
                            <thead>
                                <tr style={{
                                    background: "#17324d",
                                    color: "white"
                                }}>
                                    {[
                                        "Librarian ID",
                                        "Staff ID",
                                        "Full Name",
                                        "Email",
                                        "Action"
                                    ].map((heading) => (
                                        <th key={heading} style={{
                                            padding: "14px",
                                            textAlign: "left"
                                        }}>
                                            {heading}
                                        </th>
                                    ))}
                                </tr>
                            </thead>

                            <tbody>
                                {filteredLibrarians.map((person) => (
                                    <tr key={person.librarian_id}>
                                        <td style={cellStyle}>{person.librarian_id}</td>
                                        <td style={cellStyle}>{person.staff_id}</td>
                                        <td style={cellStyle}>{person.full_name}</td>
                                        <td style={cellStyle}>{person.email}</td>
                                        <td style={cellStyle}>
                                            <button onClick={() => startEdit(person)}>
                                                Edit
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {filteredLibrarians.length === 0 && (
                        <p>No librarians found.</p>
                    )}
                </>
            )}
        </div>
    );
}

const cellStyle = {
    padding: "14px",
    borderBottom: "1px solid #eee"
};

export default ManageLibrarians;
