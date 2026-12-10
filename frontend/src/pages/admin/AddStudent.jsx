
import { useState } from "react";
import { useNavigate } from "react-router-dom";

function AddStudent() {
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        university_id: "",
        full_name: "",
        email: "",
        password: "",
        department: ""
    });

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setMessage("");
        setError("");

        if (!/^[0-9]+$/.test(formData.university_id)) {
            setError("University ID must contain numbers only.");
            return;
        }

        setLoading(true);

        try {
            const response = await fetch(
                "http://localhost:5000/api/admin/students",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${localStorage.getItem("token")}`
                    },
                    body: JSON.stringify(formData)
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to add student.");
            }

            setMessage(
                `Student added successfully! Student ID: ${data.student_id}`
            );

            setFormData({
                university_id: "",
                full_name: "",
                email: "",
                password: "",
                department: ""
            });

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="dashboard">
            <h1>Add New Student</h1>
            <p>Enter the student's information below.</p>

            <button onClick={() => navigate("/students")}>
                Back to Manage Students
            </button>

            <div style={{
                background: "white",
                padding: "30px",
                borderRadius: "12px",
                maxWidth: "600px",
                border: "1px solid #e5e5e5"
            }}>
                <form
                    onSubmit={handleSubmit}
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px"
                    }}
                >
                    <label>University ID</label>
                    <input
                        name="university_id"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]+"
                        placeholder="Enter numeric university ID"
                        value={formData.university_id}
                        onChange={handleChange}
                        required
                    />

                    <label>Full Name</label>
                    <input
                        name="full_name"
                        type="text"
                        placeholder="Enter full name"
                        value={formData.full_name}
                        onChange={handleChange}
                        required
                    />

                    <label>Email</label>
                    <input
                        name="email"
                        type="email"
                        placeholder="Enter email address"
                        value={formData.email}
                        onChange={handleChange}
                        required
                    />

                    <label>Password</label>
                    <input
                        name="password"
                        type="password"
                        minLength="8"
                        placeholder="At least 8 characters"
                        value={formData.password}
                        onChange={handleChange}
                        required
                    />

                    <label>Department</label>
                    <input
                        name="department"
                        type="text"
                        placeholder="Enter department"
                        value={formData.department}
                        onChange={handleChange}
                        required
                    />

                    <button type="submit" disabled={loading}>
                        {loading ? "Adding Student..." : "Add Student"}
                    </button>
                </form>

                {message && (
                    <p style={{ color: "green", marginTop: "20px" }}>
                        {message}
                    </p>
                )}

                {error && (
                    <p style={{ color: "red", marginTop: "20px" }}>
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
}

export default AddStudent;
