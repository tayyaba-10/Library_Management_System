
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";

function ManageFaculty() {
    const navigate = useNavigate();

    const [faculty, setFaculty] = useState([]);
    const [search, setSearch] = useState("");
    const [editingId, setEditingId] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const emptyForm = {
        university_id: "",
        full_name: "",
        email: "",
        password: "",
        department: ""
    };

    const [formData, setFormData] = useState(emptyForm);

    const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("token")}`
    };

    const fetchFaculty = async () => {
        setLoading(true);
        setError("");

        try {
            const response = await fetch(
                "http://localhost:5000/api/admin/faculty",
                { headers }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to load faculty.");
            }

            setFaculty(data.faculty);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchFaculty();
    }, []);

    const filteredFaculty = faculty.filter((person) =>
        `${person.full_name} ${person.university_id} ${person.email} ${person.department}`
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
        setEditingId(person.faculty_id);
        setFormData({
            university_id: person.university_id,
            full_name: person.full_name,
            email: person.email,
            password: "",
            department: person.department
        });
        setShowForm(true);
        setMessage("");
        setError("");
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setMessage("");

        if (!editingId && !/^[0-9]+$/.test(formData.university_id)) {
            setError("University ID must contain numbers only.");
            return;
        }

        try {
            const url = editingId
                ? `http://localhost:5000/api/admin/faculty/${editingId}`
                : "http://localhost:5000/api/admin/faculty";

            const response = await fetch(url, {
                method: editingId ? "PUT" : "POST",
                headers,
                body: JSON.stringify(
                    editingId
                        ? {
                            full_name: formData.full_name,
                            email: formData.email,
                            department: formData.department
                        }
                        : formData
                )
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Operation failed.");
            }

            setMessage(data.message);
            setShowForm(false);
            setFormData(emptyForm);
            setEditingId(null);

            await fetchFaculty();
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div className="dashboard">
            <h1>Manage Faculty</h1>
            <p>View, add, search and update faculty records.</p>

            <button onClick={() => navigate("/dashboard")}>
                Back to Dashboard
            </button>

            <button onClick={startAdd} style={{ marginLeft: "12px" }}>
                + Add Faculty
            </button>

            <input
                type="text"
                placeholder="Search faculty..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                    display: "block",
                    width: "100%",
                    maxWidth: "500px",
                    padding: "12px",
                    margin: "25px 0"
                }}
            />

            {message && <p style={{ color: "green" }}>{message}</p>}
            {error && <p style={{ color: "red" }}>{error}</p>}

            {showForm && (
                <div style={{
                    background: "white",
                    padding: "25px",
                    maxWidth: "600px",
                    borderRadius: "12px",
                    marginBottom: "25px"
                }}>
                    <h2>{editingId ? "Edit Faculty" : "Add Faculty"}</h2>

                    <form
                        onSubmit={handleSubmit}
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px"
                        }}
                    >
                        {!editingId && (
                            <>
                                <label>University ID</label>
                                <input
                                    name="university_id"
                                    value={formData.university_id}
                                    onChange={handleChange}
                                    required
                                />

                                <label>Password</label>
                                <input
                                    name="password"
                                    type="password"
                                    minLength="8"
                                    value={formData.password}
                                    onChange={handleChange}
                                    required
                                />
                            </>
                        )}

                        <label>Full Name</label>
                        <input
                            name="full_name"
                            value={formData.full_name}
                            onChange={handleChange}
                            required
                        />

                        <label>Email</label>
                        <input
                            name="email"
                            type="email"
                            value={formData.email}
                            onChange={handleChange}
                            required
                        />

                        <label>Department</label>
                        <input
                            name="department"
                            value={formData.department}
                            onChange={handleChange}
                            required
                        />

                        <button type="submit">
                            {editingId ? "Save Changes" : "Add Faculty"}
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setShowForm(false);
                                setEditingId(null);
                            }}
                        >
                            Cancel
                        </button>
                    </form>
                </div>
            )}

            {loading ? (
                <p>Loading faculty...</p>
            ) : (
                <div style={{ overflowX: "auto" }}>
                    <table style={{
                        width: "100%",
                        background: "white",
                        borderCollapse: "collapse"
                    }}>
                        <thead>
                            <tr style={{
                                background: "#17324d",
                                color: "white"
                            }}>
                                {[
                                    "Faculty ID",
                                    "University ID",
                                    "Name",
                                    "Email",
                                    "Department",
                                    "Date Added",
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
                            {filteredFaculty.map((person) => (
                                <tr key={person.faculty_id}>
                                    <td style={cellStyle}>{person.faculty_id}</td>
                                    <td style={cellStyle}>{person.university_id}</td>
                                    <td style={cellStyle}>{person.full_name}</td>
                                    <td style={cellStyle}>{person.email}</td>
                                    <td style={cellStyle}>{person.department}</td>
                                    <td style={cellStyle}>
                                        {person.date_added
                                            ? new Date(person.date_added).toLocaleDateString()
                                            : "-"}
                                    </td>
                                    <td style={cellStyle}>
                                        <button onClick={() => startEdit(person)}>
                                            Edit
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    {!loading && filteredFaculty.length === 0 && (
                        <p>No faculty found.</p>
                    )}
                </div>
            )}
        </div>
    );
}

const cellStyle = {
    padding: "14px",
    borderBottom: "1px solid #eee"
};

export default ManageFaculty;
