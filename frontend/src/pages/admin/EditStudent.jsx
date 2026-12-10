
import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";

function EditStudent() {
    const navigate = useNavigate();
    const { id: studentId } = useParams();

    const [formData, setFormData] = useState({
        full_name: "",
        email: "",
        department: ""
    });

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    useEffect(() => {
        const fetchStudent = async () => {
            try {
                const response = await fetch(
                    "http://localhost:5000/api/admin/students",
                    {
                        headers: {
                            Authorization: `Bearer ${localStorage.getItem("token")}`
                        }
                    }
                );

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.message || "Unable to load students.");
                }

                const student = data.students.find(
                    (s) => String(s.student_id) === studentId
                );

                if (!student) {
                    throw new Error("Student not found.");
                }

                setFormData({
                    full_name: student.full_name,
                    email: student.email,
                    department: student.department
                });
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        fetchStudent();
    }, [studentId]);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        setMessage("");

        try {
            const response = await fetch(
                `http://localhost:5000/api/admin/students/${studentId}`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${localStorage.getItem("token")}`
                    },
                    body: JSON.stringify(formData)
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to update student.");
            }

            setMessage("Student updated successfully!");
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="dashboard"><p>Loading student...</p></div>;
    }

    return (
        <div className="dashboard">
            <h1>Edit Student</h1>
            <p>Update the student's information below.</p>

            <button onClick={() => navigate("/students")}>
                Back to Manage Students
            </button>

            <div style={{
                background: "white",
                padding: "30px",
                borderRadius: "12px",
                maxWidth: "600px",
                marginTop: "20px"
            }}>
                <form
                    onSubmit={handleSubmit}
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px"
                    }}
                >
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

                    <button type="submit" disabled={saving}>
                        {saving ? "Saving..." : "Save Changes"}
                    </button>
                </form>

                {message && <p style={{ color: "green" }}>{message}</p>}
                {error && <p style={{ color: "red" }}>{error}</p>}
            </div>
        </div>
    );
}

export default EditStudent;
