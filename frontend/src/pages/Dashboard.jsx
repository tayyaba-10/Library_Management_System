import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../api";

const modulesByRole = {
    admin: [
        { name: "Catalogue preview", path: "/books", description: "See the same public collection view as library members.", icon: "00", accent: "violet" },
        { name: "Manage Students", path: "/students", description: "Add, find, and update student accounts.", icon: "01", accent: "blue" },
        { name: "Manage Faculty", path: "/faculty", description: "Maintain faculty profiles and departments.", icon: "02", accent: "violet" },
        { name: "Manage Librarians", path: "/librarians", description: "Manage library staff accounts.", icon: "03", accent: "gold" }
    ],
    librarian: [
        { name: "Manage Books", path: "/books", description: "Browse the collection and update permitted catalogue details.", icon: "01", accent: "blue" },
        { name: "Issue Books", path: "/issue-book", description: "Check out a copy to a student or faculty member.", icon: "02", accent: "teal" },
        { name: "Return Books", path: "/return-book", description: "Check books in and record their condition.", icon: "03", accent: "gold" },
        { name: "Reissue Books", path: "/reissue-book", description: "Renew eligible loans and create the next loan record.", icon: "04", accent: "violet" },
        { name: "Manage Loans", path: "/manage-loans", description: "Review active, overdue, and returned loans.", icon: "05", accent: "teal" },
        { name: "Reservations", path: "/reservations", description: "Review queues, availability, and collection windows.", icon: "06", accent: "gold" },
        { name: "Fines & Damage", path: "/fines", description: "Review damage reports, disputes, and calculated late fees.", icon: "07", accent: "violet" },
        { name: "Email notices", path: "/email-notifications", description: "Send overdue, damage, and reservation-ready emails.", icon: "08", accent: "blue" },
        { name: "Profile requests", path: "/profile-requests", description: "Review account-detail changes requested by members.", icon: "09", accent: "teal" }
    ],
    student: [
        { name: "Browse Books", path: "/books", description: "Search the collection, explore book details, and reserve titles.", icon: "01", accent: "blue" },
        { name: "My Loans", path: "/my-loans", description: "Check due dates, returns, and late fees.", icon: "02", accent: "teal" },
        { name: "My Reservations", path: "/my-reservations", description: "Follow your reservation queue and collection windows.", icon: "03", accent: "gold" },
        { name: "Saved Books", path: "/favourites", description: "Return to titles you have saved for later.", icon: "04", accent: "violet" }
    ],
    faculty: [
        { name: "Browse Books", path: "/books", description: "Search the collection, explore book details, and reserve titles.", icon: "01", accent: "blue" },
        { name: "My Loans", path: "/my-loans", description: "Check due dates, returns, and late fees.", icon: "02", accent: "teal" },
        { name: "My Reservations", path: "/my-reservations", description: "Follow your reservation queue and collection windows.", icon: "03", accent: "gold" },
        { name: "Saved Books", path: "/favourites", description: "Return to titles you have saved for later.", icon: "04", accent: "violet" }
    ]
};

function readUser() {
    try {
        return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
        return null;
    }
}

function Dashboard() {
    const navigate = useNavigate();
    const user = readUser();
    const role = user?.role?.toLowerCase();
    const [stats, setStats] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        const loadOverview = async () => {
            try {
                if (role === "admin") {
                    const data = await apiRequest("/admin/overview");
                    if (active) {
                        const values = data.statistics;
                        setStats([
                            ["Students", values.total_students],
                            ["Faculty", values.total_faculty],
                            ["Librarians", values.total_librarians],
                            ["Book titles", values.total_titles],
                            ["Copies available", values.available_copies],
                            ["Active loans", values.active_loans],
                            ["Overdue loans", values.overdue_loans],
                            ["Active reservations", values.active_reservations]
                        ]);
                    }
                } else if (role === "librarian") {
                    const [loans, reservations, books] = await Promise.all([
                        apiRequest("/librarian/loans"),
                        apiRequest("/librarian/reservations"),
                        apiRequest("/librarian/books")
                    ]);
                    if (active) {
                        setStats([
                            ["Book titles", books.length],
                            ["Active loans", loans.filter((loan) => loan.loan_status === "Active").length],
                            ["Overdue loans", loans.filter((loan) => loan.loan_status === "Overdue").length],
                            ["Active reservations", reservations.filter((item) => item.reservation_status === "ACTIVE").length],
                            ["Damage cases", loans.filter((loan) => ["PENDING", "DISPUTED", "CONFIRMED"].includes(loan.damage_status)).length]
                        ]);
                    }
                } else if (role === "student" || role === "faculty") {
                    const [loans, reservations, saved] = await Promise.all([
                        apiRequest("/borrower/me/loans"),
                        apiRequest("/borrower/me/reservations"),
                        apiRequest("/borrower/me/favourites")
                    ]);
                    if (active) {
                        setStats([
                            ["Active loans", loans.filter((loan) => !loan.returned_at).length],
                            ["Overdue", loans.filter((loan) => !loan.returned_at && new Date(`${loan.due_date}T00:00:00`) < new Date(new Date().toDateString())).length],
                            ["Reservations", reservations.filter((item) => item.reservation_status === "ACTIVE").length],
                            ["Saved books", saved.length]
                        ]);
                    }
                }
            } catch (requestError) {
                if (active) setError(requestError.message);
            } finally {
                if (active) setLoading(false);
            }
        };

        loadOverview();
        return () => {
            active = false;
        };
    }, [role]);

    const roleLabel = role === "admin"
        ? "Administration"
        : role === "librarian"
            ? "Library operations"
            : "Your library";
    const modules = modulesByRole[role] || [];

    return (
        <main className="dashboard-page">
            <section className={`dashboard-hero dashboard-hero-${role || "guest"}`}>
                <div className="dashboard-hero-copy">
                    <span className="eyebrow">{roleLabel}</span>
                    <h1>Welcome back, {user?.name || "Library member"}</h1>
                    <p>
                        {role === "admin"
                            ? "A clear view of your university library and its people."
                            : role === "librarian"
                                ? "Your library desk is ready. Choose an operation to get started."
                                : "Discover something worth reading today."}
                    </p>
                </div>
                <div className="dashboard-hero-mark" aria-hidden="true">
                    <span>LIBRARY</span>
                    <strong>Knowledge<br />in motion</strong>
                </div>
            </section>

            {error && <div className="app-alert error" role="alert">{error}</div>}

            <section className="dashboard-overview">
                <div className="section-heading">
                    <div>
                        <span className="eyebrow">OVERVIEW</span>
                        <h2>{role === "student" || role === "faculty" ? "Your activity" : "At a glance"}</h2>
                    </div>
                    {loading && <span className="overview-loading">Updating…</span>}
                </div>
                <div className="overview-stat-grid">
                    {stats.map(([label, value], index) => (
                        <article className={`overview-stat stat-${index % 4}`} key={label}>
                            <span>{label}</span>
                            <strong>{value ?? 0}</strong>
                            <i aria-hidden="true" />
                        </article>
                    ))}
                    {!loading && stats.length === 0 && !error && (
                        <div className="overview-empty">No overview data is available yet.</div>
                    )}
                </div>
            </section>

            <section className="dashboard-modules">
                <div className="section-heading">
                    <div>
                        <span className="eyebrow">QUICK ACCESS</span>
                        <h2>{role === "admin" ? "People & access" : role === "librarian" ? "Library desk" : "Explore your services"}</h2>
                    </div>
                    <span className="module-count">{modules.length} services</span>
                </div>
                <div className="module-grid">
                    {modules.map((module) => (
                        <button
                            className={`module-card module-${module.accent}`}
                            key={module.path}
                            onClick={() => navigate(module.path)}
                        >
                            <span className="module-card-number">{module.icon}</span>
                            <span className="module-card-arrow" aria-hidden="true">↗</span>
                            <span className="module-card-title">{module.name}</span>
                            <span className="module-card-description">{module.description}</span>
                        </button>
                    ))}
                </div>
            </section>

            <footer className="dashboard-footer">
                Need to update your account? <button onClick={() => navigate("/profile")}>Visit your profile</button>
            </footer>
        </main>
    );
}

export default Dashboard;
