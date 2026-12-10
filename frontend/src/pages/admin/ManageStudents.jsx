
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";

function ManageStudents() {
    const navigate = useNavigate();

    const [students, setStudents] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchStudents = async () => {
        setLoading(true);
        setError("");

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

            setStudents(data.students);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStudents();
    }, []);

    const filteredStudents = students.filter((student) =>
        `${student.full_name} ${student.university_id} ${student.email} ${student.department}`
            .toLowerCase()
            .includes(search.toLowerCase())
    );

    return (
        <div className="dashboard">
            <h1>Manage Students</h1>
            <p>View and manage registered university students.</p>

            <div style={{
                display: "flex",
                gap: "15px",
                flexWrap: "wrap",
                marginBottom: "25px"
            }}>
                <button onClick={() => navigate("/dashboard")}>
                    Back to Dashboard
                </button>

                <button onClick={() => navigate("/students/add")}>
                    + Add Student
                </button>
            </div>

            <input
                type="text"
                placeholder="Search by name, university ID, email or department..."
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

            {loading && <p>Loading students...</p>}
            {error && <p>{error}</p>}

            {!loading && !error && (
                <>
                    <p>Total students: {filteredStudents.length}</p>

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
                                        "Student ID",
                                        "University ID",
                                        "Full Name",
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
                                {filteredStudents.map((student) => (
                                    <tr key={student.student_id}>
                                        <td style={cellStyle}>{student.student_id}</td>
                                        <td style={cellStyle}>{student.university_id}</td>
                                        <td style={cellStyle}>{student.full_name}</td>
                                        <td style={cellStyle}>{student.email}</td>
                                        <td style={cellStyle}>{student.department}</td>
                                        <td style={cellStyle}>
                                            {student.date_added
                                                ? new Date(student.date_added).toLocaleDateString()
                                                : "-"}
                                        </td>
                                        <td style={cellStyle}>
                                            <button
                                                onClick={() => navigate(`/students/edit/${student.student_id}`)}
                                            >
                                                Edit
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {filteredStudents.length === 0 && (
                        <p>No students found.</p>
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

export default ManageStudents;
